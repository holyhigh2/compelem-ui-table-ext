import type { ExcelCell, ExcelFormula, ExcelModel } from "./model";

/**
 * 模型 → Excel 的渲染层：**本包唯一**出现 exceljs 形状（worksheet / cell /
 * numFmt / argb / 磅值）的地方。它不认识 `ce-table`，只吃 {@link ExcelModel}。
 */

const HEADER_BG = "f4f4f4";
const BORDER = "333333";

/** 6-hex 颜色 → 8-hex argb；已带 `#` 先去 `#`。 */
function argb(rgb?: string): string {
  if (!rgb) return "FF000000";
  const h = rgb.replace(/^#/, "");
  if (h.length === 8) return h;
  if (h.length === 6) return "FF" + h;
  return "FF000000";
}

/**
 * 列序号（1-based）→ 列字母（A / Z / AA）。
 *
 * Excel 列名是**双射 26 进制**，没有 0 位（所以不能直接 `toString(26)`）。
 * 只在统计公式的区间里用到（`SUM(B2:B9)`），故就地保留一份、不引外部工具库。
 */
function colLetter(col: number): string {
  if (!(col >= 1)) return "";
  let n = col - 1;
  let s = "";
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

/**
 * px → 磅。Excel 行高单位是磅（1/72 英寸），px 依赖设备 DPI，
 * 所以先量一次 1in 的实际像素再换算（无排版环境按 96dpi）。
 */
function getDPI(): number {
  if (typeof document === "undefined") return 96;
  const div = document.createElement("div");
  div.style.cssText = "height: 1in; left: -100%; position: absolute; top: -100%; width: 1in;";
  document.body.appendChild(div);
  const dpi = div.offsetWidth * (window.devicePixelRatio || 1);
  div.remove();
  return dpi || 96;
}

function pxToPt(px: number): number {
  return (px * 72) / getDPI();
}

/**
 * 数字列格式串补齐：`#,##0.00` → `#,##0.00;-#,##0.00;0;`（正/负/零/文本四段）。
 * 只影响显示，不改写出的值。
 */
function numberFormat(pattern?: string): string | undefined {
  if (!pattern) return undefined;
  let pt = pattern;
  if (pt[0] === ",") pt = "#" + pt;
  return `${pt};-${pt};0;`;
}

/**
 * 该值能否安全地标成 Excel 数字类型。
 * 判据必须是**值本身**，而不是列的 `dataType`（列级 number 但格是表头文字 → NaN）。
 */
function isNumericCell(v: unknown): boolean {
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "string") {
    const t = v.trim();
    if (!t) return false;
    return Number.isFinite(Number(t.replace(/,/g, "")));
  }
  return false;
}

/** 统计公式描述 → Excel 表达式。 */
function buildFormula(f: ExcelFormula): string {
  const letter = colLetter(f.col + 1);
  const range = `${letter}${f.fromRow + 1}:${letter}${f.toRow + 1}`;
  switch (f.aggregate) {
    case "average":
      return `AVERAGE(${range})`;
    case "countblank":
      return `COUNTBLANK(${range})`;
    case "range":
      return `MAX(${range}) - MIN(${range})`;
    case "filled":
      return `SUMPRODUCT(N(LEN(${range})>0))`;
    default:
      return `${String(f.aggregate).toUpperCase()}(${range})`;
  }
}

/** 把归一化样式（exceljs 形状）merge 到 cell 上。 */
function applyStyle(cell: any, s: Record<string, unknown> | undefined): void {
  if (!s) return;
  if (s.font) cell.font = { ...(cell.font || {}), ...(s.font as object) };
  if (s.fill) cell.fill = { ...(cell.fill || {}), ...(s.fill as object) };
  if (s.alignment) cell.alignment = { ...(cell.alignment || {}), ...(s.alignment as object) };
  if (s.border) cell.border = { ...(cell.border || {}), ...(s.border as object) };
}

export interface RenderOptions {
  /**
   * 逐格样式钩子：返回 exceljs 形状的 `{ font, fill, alignment, border }`。
   * `rowIndex` 是数据行下标（0 基，不含表头），`prop` 是列 prop。
   */
  cellStyleProvider?: (rowIndex: number, prop: string) => Record<string, unknown> | undefined;
}

/**
 * 把模型写进 worksheet。
 *
 * 执行顺序不能改：
 *  1. 先写值（公式要用到行列号）；
 *  2. 再写列宽/行高；
 *  3. 再逐格刷样式；
 *  4. **最后**合并 —— exceljs 的合并区共享主格的 style 对象（同一引用），
 *     先合并再刷样式会让区内最后一列的样式覆盖整个合并区
 *     （实测：标题行横跨 19 列、末列右对齐 ⇒ 整条标题变右对齐）。
 */
export function renderModelIntoSheet(
  ws: any,
  model: ExcelModel,
  options: RenderOptions = {}
): void {
  const headerRows = model.headerRowCount;
  const dataRows = model.dataRowCount;

  // 1. 值 / 公式
  model.rows.forEach((row, r) => {
    row.cells.forEach((cell, c) => {
      const target = ws.getCell(r + 1, c + 1);
      target.value = cell.formula ? { formula: buildFormula(cell.formula), result: 0 } : cell.value;
    });
  });

  // 2. 列宽 / 行高
  model.colWidthsPx.forEach((px, i) => {
    const col = ws.getColumn(i + 1);
    if (!col.width) col.width = px / 7;
  });
  model.rows.forEach((row, r) => {
    if (row.heightPx == null) return;
    const target = ws.getRow(r + 1);
    if (!target.height) target.height = pxToPt(row.heightPx);
  });

  // 3. 逐格样式
  model.columns.forEach((column, cIdx) => {
    model.rows.forEach((row, r) => {
      const hint: ExcelCell | undefined = row.cells[cIdx];
      const cell = ws.getCell(r + 1, cIdx + 1);
      switch (row.kind) {
        case "header": {
          if (!cell.font) cell.font = {};
          cell.font.bold = true;
          // ⚠️ exceljs 的 vertical 合法域是 top/middle/bottom（写出时转成 xlsx 的 center）。
          // 写 "center" 会被判非法并**静默丢弃** ⇒ Excel 回落到 bottom（字体贴底）。
          cell.alignment = { horizontal: column.headerAlign, vertical: "middle" };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: argb(HEADER_BG) } };
          if (hint?.dividerBottom) {
            cell.border = { bottom: { style: "thin", color: { argb: argb(BORDER) } } };
          }
          break;
        }
        case "data": {
          const di = r - headerRows;
          if (cell.value === undefined || cell.value === null) {
            // 值为空：仅当调用方给了逐格样式钩子才补一个空格文本格（否则背景涂在空格上整格丢失）
            if (!options.cellStyleProvider || di >= dataRows) break;
            cell.value = "";
          }
          cell.alignment = { horizontal: column.align, vertical: "middle", wrapText: true };
          if (column.dataType === "number" && isNumericCell(cell.value)) {
            cell.value = Number(String(cell.value).replace(/,/g, ""));
            const pt = numberFormat(column.pattern);
            if (pt) cell.numFmt = pt;
          } else if (column.dataType === "date" || column.dataType === "datetime") {
            if (column.pattern) cell.numFmt = column.pattern;
          }
          if (options.cellStyleProvider && di < dataRows) {
            const provided = options.cellStyleProvider(di, column.prop);
            if (provided) applyStyle(cell, provided);
          }
          break;
        }
        case "statLabel":
        case "statValue": {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: argb(HEADER_BG) } };
          if (row.kind === "statValue") {
            cell.border = { top: { style: "thin", color: { argb: argb(BORDER) } } };
          }
          if (hint?.pattern) {
            const pt = column.dataType === "number" ? numberFormat(hint.pattern) : hint.pattern;
            if (pt) cell.numFmt = pt;
          }
          break;
        }
        default:
          break;
      }
    });
  });

  // 4. 合并区（必须在所有样式写完之后）
  for (const m of model.merges) {
    ws.mergeCells(m.r1 + 1, m.c1 + 1, m.r2 + 1, m.c2 + 1);
  }

  // 5. 批注
  for (const note of model.notes) {
    ws.getCell(note.row + 1, note.col + 1).note = note.text;
  }
}

/** workbook → ArrayBuffer。 */
export async function workbookToBuffer(wb: any): Promise<ArrayBuffer> {
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

/** 触发浏览器下载（只在有 `document` 时可用；Node 请传 `save`）。 */
export function downloadBuffer(buffer: ArrayBuffer, fileName: string): void {
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileName}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
