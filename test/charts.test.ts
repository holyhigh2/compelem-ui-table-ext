// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import {
  buildChartOption,
  defaultChartFields,
  defaultExpandColumns,
  getChartData,
  getSelectionChartData,
  renderChart,
  renderEChart,
  resolveChartField,
  type ChartData
} from "../src/charts";
import type { TableLike, TableViewDataInfo } from "../src/table-api";

const instances: any[] = [];
vi.mock("../src/echarts-loader", () => ({
  loadECharts: async () => ({
    init: () => {
      const inst = {
        options: [] as any[],
        disposed: false,
        setOption(o: any) { this.options.push(o); },
        resize() {},
        dispose() { this.disposed = true; },
        isDisposed() { return this.disposed; }
      };
      instances.push(inst);
      return inst;
    }
  })
}));

function makeTable(overrides: Partial<TableLike> = {}): TableLike {
  return {
    getRenderColumns: () => [
      { prop: "name", label: "姓名" },
      { prop: "amount", label: "金额", dataType: "number" }
    ],
    getColumn: () => undefined,
    getColumnPath: () => [],
    getColumnStats: (prop: string) =>
      prop === "amount"
        ? { label: "求和", metric: "sum", fn: "SUM", value: 20 }
        : null,
    getData: () => [
      { name: "A", amount: 10 },
      { name: "B", amount: 10 }
    ],
    getSpanData: () => ({}),
    getNotes: () => [],
    showFooter: true,
    headerHeight: 32,
    vRowHeight: 32,
    rowHeight: 32,
    ...overrides
  };
}

describe("getChartData", () => {
  it("优先使用 getViewData() 返回的当前视图行", () => {
    const view: TableViewDataInfo = {
      rows: [{ name: "筛选后", amount: 99 }],
      columns: [{ prop: "name", label: "姓名" }, { prop: "amount", label: "金额" }],
      stats: { amount: { label: "求和", metric: "sum", fn: "SUM", value: 99 } }
    };
    const table = makeTable({ getViewData: () => view });
    expect(getChartData(table)).toBe(view);
  });

  it("旧版主库无 getViewData 时回退到公开查询 API", () => {
    const data = getChartData(makeTable());
    expect(data.rows).toEqual([
      { name: "A", amount: 10 },
      { name: "B", amount: 10 }
    ]);
    expect(data.columns.map(c => c.prop)).toEqual(["name", "amount"]);
    expect(data.stats.amount?.value).toBe(20);
  });
});

describe("getSelectionChartData", () => {
  const view: TableViewDataInfo = {
    rows: [
      { name: "A", amount: 10, qty: 2 },
      { name: "B", amount: 20, qty: 3 },
      { name: "C", amount: 30, qty: 4 }
    ],
    columns: [
      { prop: "name", label: "姓名" },
      { prop: "amount", label: "金额" },
      { prop: "qty", label: "数量" }
    ],
    stats: {}
  };

  it("按框选行列切片并保留列名与 prop", () => {
    const table = makeTable({
      getViewData: () => view,
      getSelectionRange: () => ({
        topLeft: { rowIndex: 1, colIndex: 0, prop: "name" },
        bottomRight: { rowIndex: 2, colIndex: 1, prop: "amount" }
      })
    });
    const data = getSelectionChartData(table);
    expect(data?.rows).toEqual([
      { name: "B", amount: 20 },
      { name: "C", amount: 30 }
    ]);
    expect(data?.columns).toEqual(view.columns.slice(0, 2));
  });

  it("反向框选仍取矩形范围；无选区返回 null", () => {
    const table = makeTable({
      getViewData: () => view,
      getSelectionRange: () => ({
        topLeft: { rowIndex: 2, colIndex: 1, prop: "amount" },
        bottomRight: { rowIndex: 0, colIndex: 0, prop: "name" }
      })
    });
    expect(getSelectionChartData(table)?.rows.length).toBe(3);
    expect(getSelectionChartData(makeTable())).toBeNull();
  });
});

describe("buildChartOption", () => {
  const data: ChartData = {
    rows: [
      { name: "甲", amount: 5 },
      { name: "乙", amount: 8 }
    ],
    columns: [
      { prop: "name", label: "姓名" },
      { prop: "amount", label: "金额", dataType: "number" }
    ],
    stats: {}
  };

  it("柱状/折线以列 label 作为坐标名与系列名", () => {
    const opt = buildChartOption(data, { type: "line", xField: "姓名", yField: "amount", title: "销售额" });
    expect(opt.title.text).toBe("销售额");
    expect(opt.xAxis.name).toBe("姓名");
    expect(opt.yAxis.name).toBe("金额");
    expect(opt.series[0]).toMatchObject({ name: "金额", type: "line", data: [5, 8] });
    expect(opt.xAxis.data).toEqual(["甲", "乙"]);
  });

  it("饼图输出 name/value 数据项", () => {
    const opt = buildChartOption(data, { type: "pie", xField: "name", yField: "amount" });
    expect(opt.series[0].type).toBe("pie");
    expect(opt.series[0].data).toEqual([
      { name: "甲", value: 5 },
      { name: "乙", value: 8 }
    ]);
  });

  it("字段不存在时给出提示 option", () => {
    expect(buildChartOption(data, { xField: "missing", yField: "amount" }).title.text).toContain("请选择有效");
    expect(resolveChartField("金额", data.columns)?.prop).toBe("amount");
    expect(defaultChartFields(data.columns)).toEqual({ xField: "name", yField: "amount" });
  });

  describe("同名维度聚合", () => {
    const dup: ChartData = {
      rows: [
        { name: "甲", amount: 2 },
        { name: "乙", amount: 10 },
        { name: "甲", amount: 4 },
        { name: "乙", amount: "" }
      ],
      columns: data.columns,
      stats: {}
    };

    it("默认按维度求和且保留首次出现顺序", () => {
      const opt = buildChartOption(dup, { xField: "name", yField: "amount" });
      expect(opt.xAxis.data).toEqual(["甲", "乙"]);
      expect(opt.series[0].data).toEqual([6, 10]);
    });

    it("支持 avg / max / min / count 聚合", () => {
      expect(buildChartOption(dup, { xField: "name", yField: "amount", aggregate: "avg" }).series[0].data).toEqual([3, 5]);
      expect(buildChartOption(dup, { xField: "name", yField: "amount", aggregate: "max" }).series[0].data).toEqual([4, 10]);
      expect(buildChartOption(dup, { xField: "name", yField: "amount", aggregate: "min" }).series[0].data).toEqual([2, 0]);
      expect(buildChartOption(dup, { xField: "name", yField: "amount", aggregate: "count" }).series[0].data).toEqual([2, 2]);
    });

    it("饼图同样合并同名维度，不再出现重复标签与图例", () => {
      const opt = buildChartOption(dup, { type: "pie", xField: "name", yField: "amount", aggregate: "sum" });
      expect(opt.series[0].data).toEqual([
        { name: "甲", value: 6 },
        { name: "乙", value: 10 }
      ]);
    });

    const multi: ChartData = {
      rows: [
        { name: "甲", amount: 2, count: 3 },
        { name: "乙", amount: 10, count: 1 },
        { name: "甲", amount: 4, count: 2 }
      ],
      columns: [...data.columns, { prop: "count", label: "数量", dataType: "number" }],
      stats: {}
    };

    it("多指标生成多条 series，共用同一份维度分组", () => {
      const opt = buildChartOption(multi, { type: "bar", xField: "name", yFields: ["amount", "count"], aggregate: "sum" });
      expect(opt.xAxis.data).toEqual(["甲", "乙"]);
      expect(opt.yAxis.name).toBeUndefined();
      expect(opt.legend).toBeTruthy();
      expect(opt.series).toEqual([
        { name: "金额", type: "bar", data: [6, 10] },
        { name: "数量", type: "bar", data: [5, 1] }
      ]);
    });

    it("饼图多选指标仅渲染第一个，配置保留全部指标", () => {
      const opt = buildChartOption(multi, { type: "pie", xField: "name", yFields: ["amount", "count"], aggregate: "sum" });
      expect(opt.series.length).toBe(1);
      expect(opt.series[0]).toMatchObject({ name: "金额", type: "pie" });
      expect(opt.series[0].data).toEqual([
        { name: "甲", value: 6 },
        { name: "乙", value: 10 }
      ]);
    });

    const byTwo: ChartData = {
      rows: [
        { name: "甲", day: "D1", kind: "K1", amount: 2 },
        { name: "甲", day: "D2", kind: "K2", amount: 3 },
        { name: "甲", day: "D1", kind: "K1", amount: 4 },
        { name: "乙", day: "D1", kind: "K1", amount: 10 }
      ],
      columns: [...data.columns, { prop: "day", label: "日期" }, { prop: "kind", label: "类型" }],
      stats: {}
    };

    it("多个维度按复合键分组，不限维度个数", () => {
      const opt = buildChartOption(byTwo, { xFields: ["name", "day"], yField: "amount" });
      expect(opt.xAxis.name).toBe("姓名 / 日期");
      expect(opt.xAxis.data).toEqual(["甲 / D1", "甲 / D2", "乙 / D1"]);
      expect(opt.series[0].data).toEqual([6, 3, 10]);
      const opt3 = buildChartOption(byTwo, { xFields: ["name", "day", "kind"], yField: "amount" });
      expect(opt3.xAxis.name).toBe("姓名 / 日期 / 类型");
      expect(opt3.xAxis.data).toEqual(["甲 / D1 / K1", "甲 / D2 / K2", "乙 / D1 / K1"]);
      expect(opt3.series[0].data).toEqual([6, 3, 10]);
    });

    it("指标最多取 2 个", () => {
      const opt = buildChartOption(multi, {
        xField: "name",
        yFields: ["amount", "count", "name"],
        aggregate: "sum"
      });
      expect(opt.series.map((s: any) => s.name)).toEqual(["金额", "数量"]);
    });

    it("饼图双维度同样使用复合分类标签", () => {
      const opt = buildChartOption(byTwo, { type: "pie", xFields: ["name", "day"], yField: "amount" });
      expect(opt.series[0].data).toEqual([
        { name: "甲 / D1", value: 6 },
        { name: "甲 / D2", value: 3 },
        { name: "乙 / D1", value: 10 }
      ]);
    });
  });
});

describe("transpose 形态（单条记录横向展开）", () => {
  const wide: ChartData = {
    rows: [
      { node: "孙庄站", date: "12-25", "00:15": 310, "00:30": 320, "23:45": 299 },
      { node: "上河湾", date: "12-25", "00:15": 350, "00:30": 360, "23:45": 340 }
    ],
    columns: [
      { prop: "node", label: "节点名称" },
      { prop: "date", label: "披露日期" },
      { prop: "00:15", label: "00:15" },
      { prop: "00:30", label: "00:30" },
      { prop: "23:45", label: "23:45" }
    ],
    stats: {}
  };

  it("defaultExpandColumns 识别未声明 dataType 的数值列", () => {
    expect(defaultExpandColumns(wide)).toEqual(["00:15", "00:30", "23:45"]);
  });

  it("defaultExpandColumns 容忍个别非数值占位", () => {
    const dirty: ChartData = { ...wide, rows: [...wide.rows, { node: "空", date: "12-26", "00:15": "-", "00:30": 1, "23:45": null }] };
    expect(defaultExpandColumns(dirty)).toEqual(["00:15", "00:30", "23:45"]);
  });

  it("按行列条件定位单条记录并展开为一条 series", () => {
    const opt = buildChartOption(wide, {
      mode: "transpose",
      expandColumns: ["00:15", "00:30", "23:45"],
      rowFilters: [{ field: "node", value: "孙庄站" }, { field: "date", value: "12-25" }]
    });
    expect(opt.xAxis.data).toEqual(["00:15", "00:30", "23:45"]);
    expect(opt.series).toEqual([{ name: "孙庄站 / 12-25", type: "bar", data: [310, 320, 299] }]);
  });

  it("多条匹配行生成多条 series，可用 seriesLabelField 命名", () => {
    const opt = buildChartOption(wide, {
      mode: "transpose",
      type: "line",
      expandColumns: ["00:15", "00:30", "23:45"],
      rowFilters: [{ field: "date", value: "12-25" }],
      seriesLabelField: "node"
    });
    expect(opt.legend).toBeTruthy();
    expect(opt.series).toEqual([
      { name: "孙庄站", type: "line", data: [310, 320, 299] },
      { name: "上河湾", type: "line", data: [350, 360, 340] }
    ]);
  });

  it("饼图仅渲染第一条 series", () => {
    const opt = buildChartOption(wide, {
      mode: "transpose",
      type: "pie",
      expandColumns: ["00:15", "00:30"],
      rowFilters: [{ field: "node", value: "孙庄站" }]
    });
    expect(opt.series.length).toBe(1);
    expect(opt.series[0].data).toEqual([
      { name: "00:15", value: 310 },
      { name: "00:30", value: 320 }
    ]);
  });
});

describe("renderEChart / renderChart", () => {
  it("复用同一容器的 echarts 实例并刷新 option", async () => {
    const before = instances.length;
    const container = document.createElement("div");
    const first = await renderChart(container, makeTable(), { xField: "name", yField: "amount" });
    await renderEChart(container, { series: [{ data: [1] }] });
    expect(instances.length).toBe(before + 1);
    expect((first as any).options.length).toBe(2);
  });
});
