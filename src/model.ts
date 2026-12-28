import type { SpanInfo, TableLike, TableColumnLike } from "./table-api";

/**
 * `ce-table` → excel 中间模型。
 *
 * 纯数据：值 + 语义 + 像素几何，坐标 0 基、闭区间、相对左上角。
 * 取数**只走** `TableLike`（表格的公开查询 API），组件内部字段一个都不碰；
 * 也不依赖 `myfx` 之类的工具库 —— 本包除了 exceljs 没有运行时依赖。
 */
export interface ExcelFormula {
  /** 聚合语义（average / countblank / range / filled / sum …），表达式由渲染层生成 */
  aggregate: string;
  /** 目标列（0 基） */
  col: number;
  /** 数据行区间（0 基，闭区间） */
  fromRow: number;
  toRow: number;
}

export interface ExcelCell {
  value: string | number | null;
  /** 归属列的 prop（合并格 = 主格列），供逐格样式钩子定位 */
  prop?: string;
  formula?: ExcelFormula;
  /** 列级格式提示（`Column.pattern`） */
  pattern?: string;
  /** 底边需要分隔线（表头分组结束） */
  dividerBottom?: boolean;
}

export interface ExcelColumn {
  prop: string;
  label: string;
  widthPx: number;
  align?: string;
  headerAlign?: string;
  dataType?: string;
  pattern?: string;
}

export type ExcelRowKind = "header" | "data" | "statLabel" | "statValue" | "blank";

export interface ExcelRow {
  kind: ExcelRowKind;
  /** 行高（px）；`null` = 用渲染层的默认值 */
  heightPx: number | null;
  cells: ExcelCell[];
}

export interface ExcelMerge {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export interface ExcelNote {
  row: number;
  col: number;
  text: string;
}

export interface ExcelModel {
  title: string;
  columns: ExcelColumn[];
  rows: ExcelRow[];
  headerRowCount: number;
  dataRowCount: number;
  colWidthsPx: number[];
  merges: ExcelMerge[];
  notes: ExcelNote[];
}

/** 构建模型只关心这几项；样式钩子与落盘方式属于渲染层 */
export interface ModelOptions {
  fileName?: string;
  columns?: string[];
  omitColumns?: string[];
  header?: boolean;
  tailBlank?: boolean;
}

/** 按 `.` 路径取值（`a.b.c`），取不到返回默认值。 */
function getPath(source: Record<string, any>, path: string, fallback: any = ""): any {
  if (!path || !path.includes(".")) return source?.[path] ?? fallback;
  let cur: any = source;
  for (const key of path.split(".")) {
    if (cur == null) return fallback;
    cur = cur[key];
  }
  return cur === undefined ? fallback : cur;
}

/** 统计指标名归一化到聚合语义 */
function normalizeAggregate(metric: string): string {
  if (metric === "mean") return "average";
  if (metric === "notfilled") return "countblank";
  return String(metric).toLowerCase();
}

/** 选列：显式 `columns`（顺序即列顺序）优先，其次 `omitColumns`，否则渲染列 */
function resolveColumns(table: TableLike, options: ModelOptions): TableColumnLike[] {
  if (options.columns) {
    return options.columns
      .map((prop) => table.getColumn(prop))
      .filter((col): col is TableColumnLike => !!col);
  }
  const cols = table.getRenderColumns();
  const omit = options.omitColumns;
  return omit ? cols.filter((col) => !omit.includes(col.prop)) : cols;
}

export function buildExcelModel(table: TableLike, options: ModelOptions = {}): ExcelModel {
  const cols = resolveColumns(table, options);
  const useHeader = options.header !== false;
  const tailBlank = options.tailBlank !== false;

  // ── 表头层级：每列沿分组路径自内向外铺，缺层补空串
  //    （等价于 0.2.x 里那份 spaceBeforeMerge 占位，但没有模块级共享状态）──
  const header: string[][] = [];
  cols.forEach((col, cIndex) => {
    const path = table.getColumnPath(col.prop);
    const labels: Array<{ label?: string }> = path.length ? path : [{ label: col.label }];
    labels.forEach((node, level) => {
      const row = header[level] ?? (header[level] = []);
      while (row.length < cIndex) row.push("");
      row[cIndex] = node.label ?? "";
    });
  });
  header.reverse();

  // ── 表头合并：纵向（叶子列只有一层）与横向（同层相邻同名标签）──
  const headerMerges: ExcelMerge[] = [];
  const rowSpan: Record<string, Record<string, number>> = {};
  cols.forEach((col, cIndex) => {
    let colValueSize = 0;
    header.forEach((ary, rIndex) => {
      if (!ary[cIndex]) {
        ary[cIndex] = "";
      } else {
        const sp = rowSpan[rIndex] ?? (rowSpan[rIndex] = {});
        const label = ary[cIndex];
        if (sp[label] && label === ary[cIndex - 1]) {
          sp[label]++;
        } else {
          sp[label] = 1;
        }
        colValueSize++;
      }
    });
    if (colValueSize < 2) {
      header[0][cIndex] = header[header.length - 1][cIndex];
      headerMerges.push({ r1: 0, c1: cIndex, r2: header.length - 1, c2: cIndex });
    }
  });
  Object.entries(rowSpan).forEach(([rIndex, spans]) => {
    Object.entries(spans).forEach(([label, colSize]) => {
      if (colSize <= 1) return;
      const row = parseInt(rIndex);
      const cIndex = header[row].findIndex((t) => t === label);
      headerMerges.push({ r1: row, c1: cIndex, r2: row, c2: cIndex + colSize - 1 });
    });
  });

  const headerRows = useHeader ? header.length : 0;
  const data = table.getData();
  const stats = cols.map((col) => table.getColumnStats(col.prop));
  const hasFooter = !!(table.showFooter && stats.some(Boolean));

  // ── 行装配 ──
  const rows: ExcelRow[] = [];

  if (useHeader) {
    header.forEach((ary, rIndex) => {
      const isLast = rIndex === headerRows - 1;
      rows.push({
        kind: "header",
        heightPx: table.headerHeight,
        cells: ary.map((text, cIndex) => ({
          value: text,
          prop: cols[cIndex]?.prop,
          dividerBottom: isLast || (rowSpan[rIndex]?.[text] ?? 0) > 1
        }))
      });
    });
  }

  data.forEach((item, i) => {
    rows.push({
      kind: "data",
      heightPx: table.vRowHeight > 0 ? table.vRowHeight : table.rowHeight,
      cells: cols.map((col): ExcelCell => {
        let v = getPath(item, col.prop, "");
        if (Array.isArray(v)) v = v.join(",");
        // 序号/选择列没有数据字段，取行号
        if (col.prop === "__index" || col.prop === "__selection") v = i + 1;
        return { value: v as string | number | null, prop: col.prop, pattern: col.pattern };
      })
    });
  });

  if (tailBlank) {
    rows.push({ kind: "blank", heightPx: null, cells: [{ value: "" }] });
  }
  if (table.showFooter) {
    // 表尾留三行给统计区（沿用 0.2.x 的版式，别改行数）
    for (let i = 0; i < 3; i++) {
      rows.push({
        kind: "blank",
        heightPx: null,
        cells: hasFooter ? cols.map(() => ({ value: "" })) : [{ value: "" }]
      });
    }
  }

  // ── 统计区（写进表尾第 1、2 行）──
  if (hasFooter) {
    const labelRow = data.length + headerRows + (tailBlank ? 1 : 0);
    const valueRow = labelRow + 1;
    cols.forEach((col, cIndex) => {
      const info = stats[cIndex];
      if (!info) return;
      const labelCell: ExcelCell = { value: "", prop: col.prop, pattern: col.pattern };
      if (info.fn) {
        labelCell.formula = {
          aggregate: normalizeAggregate(info.metric),
          col: cIndex,
          fromRow: headerRows,
          toRow: headerRows + data.length - 1
        };
      } else {
        // 没有统计函数：直接用列脚的缓存值（自定义统计）
        labelCell.value = (info.value as string | number | null) ?? "-";
      }
      rows[labelRow].cells[cIndex] = labelCell;
      rows[valueRow].cells[cIndex] = { value: info.label, prop: col.prop };
    });
    rows[labelRow].kind = "statLabel";
    rows[valueRow].kind = "statValue";
  }

  // ── 数据区合并（列级 rowSpan / colSpan）──
  const merges: ExcelMerge[] = useHeader ? [...headerMerges] : [];
  // compelem-ui 新版 Table#getSpanData 在没有合并区时返回 null，这里按空表处理
  Object.entries(table.getSpanData() ?? {}).forEach(([prop, list]) => {
    const startCol = cols.findIndex((col) => col.prop === prop);
    if (startCol < 0) return;
    (list ?? []).forEach(({ rowIndex, rowSpan: rs, colSpan }) => {
      const r1 = rowIndex + headerRows;
      merges.push({
        r1,
        c1: startCol,
        r2: rs && rs > 1 ? r1 + rs - 1 : r1,
        c2: colSpan && colSpan > 1 ? startCol + colSpan - 1 : startCol
      });
    });
  });

  // ── 批注 ──
  const notes: ExcelNote[] = [];
  const noteGroup: Record<string, Array<[string | number, string, string]>> = {};
  for (const note of table.getNotes() ?? []) {
    (noteGroup[note[1]] ??= []).push(note);
  }
  cols.forEach((col, cIndex) => {
    const list = noteGroup[col.prop];
    if (!list) return;
    for (const [rowIndex, , text] of list) {
      notes.push({ row: parseInt(String(rowIndex)) + headerRows, col: cIndex, text });
    }
  });

  return {
    title: options.fileName ?? "cui-table-export",
    columns: cols.map((col) => ({
      prop: col.prop,
      label: col.label ?? "",
      widthPx: col.width ?? 40,
      align: col.align,
      headerAlign: col.headerAlign,
      dataType: col.dataType,
      pattern: col.pattern
    })),
    rows,
    headerRowCount: headerRows,
    dataRowCount: data.length,
    colWidthsPx: cols.map((col) => col.width ?? 40),
    // 1×1 的「合并」没有意义（单层表头时每列都会生成一条）
    merges: merges.filter((m) => m.r1 !== m.r2 || m.c1 !== m.c2),
    notes
  };
}
