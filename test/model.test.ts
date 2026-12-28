import { describe, expect, it } from "vitest";
import { buildExcelModel } from "../src/model";
import type { ColumnStatsInfo, SpanInfo, TableColumnLike, TableLike } from "../src/table-api";

/**
 * 模型层单测。stub 只实现 `TableLike` 里的公开 API —— 插件一旦偷偷读表格内部字段，
 * 这些用例立刻会炸（这正是「导出逻辑与表格分离」的护栏）。
 */

interface StubOptions {
  columns: TableColumnLike[];
  /** prop → 分组路径（叶子在前）；缺省视为单层列 */
  paths?: Record<string, TableColumnLike[]>;
  data?: Array<Record<string, any>>;
  stats?: Record<string, ColumnStatsInfo | null>;
  spanData?: Record<string, SpanInfo[]>;
  notes?: Array<[string | number, string, string]>;
  showFooter?: boolean;
}

function stubTable(options: StubOptions): TableLike {
  const byProp = new Map(options.columns.map((c) => [c.prop, c]));
  return {
    getRenderColumns: () => options.columns,
    getColumn: (prop) => byProp.get(prop),
    getColumnPath: (prop) => {
      if (options.paths?.[prop]) return options.paths[prop];
      const col = byProp.get(prop);
      return col ? [col] : [];
    },
    getColumnStats: (prop) => options.stats?.[prop] ?? null,
    getData: () => options.data ?? [],
    getSpanData: () => options.spanData ?? {},
    getNotes: () => options.notes ?? [],
    showFooter: options.showFooter ?? false,
    headerHeight: 40,
    vRowHeight: 30,
    rowHeight: 24
  };
}

const columns = (): TableColumnLike[] => [
  { prop: "a", label: "A", width: 100, align: "left", headerAlign: "center", dataType: "text" },
  { prop: "b", label: "B", width: 50, align: "right", headerAlign: "center", dataType: "number", pattern: "#,##0" }
];

describe("buildExcelModel 行结构", () => {
  it("表头 + 数据 + 尾部空行，行高取表格口径", () => {
    const model = buildExcelModel(stubTable({ columns: columns(), data: [{ a: "x", b: 1 }, { a: "y", b: 2 }] }));

    expect(model.headerRowCount).toBe(1);
    expect(model.dataRowCount).toBe(2);
    expect(model.rows.map((r) => r.kind)).toEqual(["header", "data", "data", "blank"]);
    expect(model.rows[0].cells.map((c) => c.value)).toEqual(["A", "B"]);
    expect(model.rows[0].heightPx).toBe(40);
    expect(model.rows[1].cells.map((c) => c.value)).toEqual(["x", 1]);
    expect(model.rows[1].heightPx).toBe(30); // vRowHeight 优先于 rowHeight
    expect(model.colWidthsPx).toEqual([100, 50]);
    expect(model.merges).toEqual([]); // 单层表头不产生合并
  });

  it("header:false 不输出表头，tailBlank:false 不追加空行", () => {
    const table = stubTable({ columns: columns(), data: [{ a: "x", b: 1 }] });
    const noHeader = buildExcelModel(table, { header: false, tailBlank: false });
    expect(noHeader.headerRowCount).toBe(0);
    expect(noHeader.rows.map((r) => r.kind)).toEqual(["data"]);
    expect(noHeader.rows[0].cells[0].value).toBe("x");
  });

  it("数组值按逗号摊平，序号列取行号，嵌套路径取到值", () => {
    const model = buildExcelModel(
      stubTable({
        columns: [
          { prop: "__index", label: "#", width: 40 },
          { prop: "tags", label: "标签", width: 80 },
          { prop: "meta.city", label: "城市", width: 80 }
        ],
        data: [{ tags: ["x", "y"], meta: { city: "上海" } }, { tags: ["z"], meta: { city: "北京" } }]
      })
    );
    expect(model.rows[1].cells.map((c) => c.value)).toEqual([1, "x,y", "上海"]);
    expect(model.rows[2].cells.map((c) => c.value)).toEqual([2, "z", "北京"]);
  });

  it("columns 与 omitColumns 控制选列与列顺序", () => {
    const table = stubTable({ columns: columns(), data: [{ a: "x", b: 1 }] });
    expect(buildExcelModel(table, { omitColumns: ["a"] }).columns.map((c) => c.prop)).toEqual(["b"]);
    expect(buildExcelModel(table, { columns: ["b", "a"] }).columns.map((c) => c.prop)).toEqual(["b", "a"]);
  });
});

describe("buildExcelModel 多级表头", () => {
  it("分组列产生横向合并，叶子列保留层级", () => {
    const jan: TableColumnLike = { prop: "jan", label: "一月", width: 80 };
    const feb: TableColumnLike = { prop: "feb", label: "二月", width: 80 };
    const name: TableColumnLike = { prop: "name", label: "名称", width: 80 };
    const model = buildExcelModel(
      stubTable({
        columns: [name, jan, feb],
        paths: {
          name: [name],
          jan: [jan, { prop: "g", label: "销售" } as TableColumnLike],
          feb: [feb, { prop: "g", label: "销售" } as TableColumnLike]
        },
        data: [{ name: "甲", jan: 1, feb: 2 }]
      })
    );

    expect(model.headerRowCount).toBe(2);
    // 单层列（名称）把标签上提到首行，与其他列纵向合并后仍显示在主格上
    expect(model.rows[0].cells.map((c) => c.value)).toEqual(["名称", "销售", "销售"]);
    expect(model.rows[1].cells.map((c) => c.value)).toEqual(["名称", "一月", "二月"]);
    // 「名称」只有一层 → 纵向合并；「销售」横跨两列 → 横向合并
    expect(model.merges).toContainEqual({ r1: 0, c1: 0, r2: 1, c2: 0 });
    expect(model.merges).toContainEqual({ r1: 0, c1: 1, r2: 0, c2: 2 });
  });
});

describe("buildExcelModel 统计 / 合并 / 批注", () => {
  it("统计写成聚合语义 + 行区间，不是 Excel 表达式", () => {
    const model = buildExcelModel(
      stubTable({
        columns: columns(),
        data: [{ a: "x", b: 1 }, { a: "y", b: 2 }],
        showFooter: true,
        stats: { b: { label: "合计", metric: "sum", fn: "sum", value: 3 } }
      })
    );

    const labelRow = model.rows.findIndex((r) => r.kind === "statLabel");
    const valueRow = model.rows.findIndex((r) => r.kind === "statValue");
    expect(valueRow).toBe(labelRow + 1);
    expect(model.rows[labelRow].cells[1].formula).toEqual({
      aggregate: "sum",
      col: 1,
      fromRow: 1,
      toRow: 2
    });
    expect(model.rows[valueRow].cells[1].value).toBe("合计");
  });

  it("无统计函数时用列脚缓存值", () => {
    const model = buildExcelModel(
      stubTable({
        columns: columns(),
        data: [{ a: "x", b: 1 }],
        showFooter: true,
        stats: { b: { label: "自定义", metric: "custom", fn: null, value: "N/A" } }
      })
    );
    const labelRow = model.rows.findIndex((r) => r.kind === "statLabel");
    expect(model.rows[labelRow].cells[1].value).toBe("N/A");
    expect(model.rows[labelRow].cells[1].formula).toBeUndefined();
  });

  it("数据区合并按表头行数平移", () => {
    const model = buildExcelModel(
      stubTable({
        columns: columns(),
        data: [{ a: "x", b: 1 }],
        spanData: { a: [{ rowIndex: 0, rowSpan: 2, colSpan: 2 }] }
      })
    );
    expect(model.merges).toContainEqual({ r1: 1, c1: 0, r2: 2, c2: 1 });
  });

  it("批注行号平移到模型坐标", () => {
    const model = buildExcelModel(
      stubTable({ columns: columns(), data: [{ a: "x", b: 1 }], notes: [[0, "b", "备注"]] })
    );
    expect(model.notes).toEqual([{ row: 1, col: 1, text: "备注" }]);
  });
});
