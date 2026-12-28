import { loadECharts, type EChartInstance } from "./echarts-loader";
import type { ColumnStatsInfo, SelectionRangeInfo, TableColumnLike, TableLike } from "./table-api";

export type { EChartInstance } from "./echarts-loader";

export type {
  ColumnStatsInfo,
  EmitEventsLike,
  SelectionRangeInfo,
  SpanInfo,
  TableColumnLike,
  TableLike,
  TableViewDataInfo
} from "./table-api";

/** 图表入口消费的数据视图：当前可见行、可见列（含 prop 与 label）、表尾统计。 */
export interface ChartCardData {
  rows: Array<Record<string, any>>;
  columns: TableColumnLike[];
  stats: Record<string, ColumnStatsInfo>;
}

export type ChartData = ChartCardData;

export type ChartType = "bar" | "line" | "pie";

/** group：行按维度分组、列作指标；transpose：列展开为分类、行按条件定位并各成一条 series。 */
export type ChartMode = "group" | "transpose";

/** 转置模式的行定位条件：某一列等于指定值。 */
export interface ChartRowFilter {
  field: string;
  value: string;
}

/** 同名维度下的指标聚合方式，默认 sum。 */
export type AggregateType = "sum" | "avg" | "max" | "min" | "count";

/** 一张图表卡片的可序列化配置。 */
export interface ChartCardConfig {
  id: string;
  title: string;
  type: ChartType;
  /** 数据形态，缺省 group（兼容旧卡片） */
  mode?: ChartMode;
  /** 整表当前视图，或表格框选区 */
  source: "view" | "selection";
  /** 分类字段列表（复合键分组，不限个数），列 prop（也支持列名解析）；旧配置兼容字段 xField */
  xFields: string[];
  /** 旧版单维度配置，读取时并入 xFields */
  xField?: string;
  /** 数值字段列表（最多 2 个），列 prop（也支持列名解析）；旧配置兼容字段 yField */
  yFields: string[];
  /** 旧版单指标配置，读取时并入 yFields */
  yField?: string;
  /** 同名维度的指标聚合方式（group 模式） */
  aggregate?: AggregateType;
  /** 转置模式：展开为 X 分类的列 prop 列表（如 96 个时间点列） */
  expandColumns?: string[];
  /** 转置模式：行定位条件 */
  rowFilters?: ChartRowFilter[];
  /** 转置模式：series 命名所用列 prop，缺省时用定位条件值拼接 */
  seriesLabelField?: string;
  /** 创建时的数据快照，供重开与序列化恢复；缺省时按 source 重新取数 */
  data?: ChartCardData;
}

export interface ChartOptions {
  /** 图表类型，默认 bar */
  type?: ChartType;
  /** 数据形态，默认 group */
  mode?: ChartMode;
  /** 转置模式：展开为 X 分类的列 prop 列表 */
  expandColumns?: string[];
  /** 转置模式：行定位条件 */
  rowFilters?: ChartRowFilter[];
  /** 转置模式：series 命名所用列 prop */
  seriesLabelField?: string;
  /** 分类字段：列 prop 或列名（单维度兼容写法） */
  xField?: string;
  /** 分类字段列表（复合键分组，不限个数），列 prop 或列名 */
  xFields?: string[];
  /** 数值字段：列 prop 或列名（单指标兼容写法） */
  yField?: string;
  /** 数值字段列表：列 prop 或列名，最多 2 个指标 */
  yFields?: string[];
  /** 同名维度的指标聚合方式，默认 sum */
  aggregate?: AggregateType;
  /** 图表标题 */
  title?: string;
  /** 宽度（px），仅用于容器样式，默认 480 */
  width?: number;
  /** 高度（px），仅用于容器样式，默认 300 */
  height?: number;
}

const instances = new WeakMap<HTMLElement, EChartInstance>();

/**
 * 读取 `ce-table` 当前数据视图，供图表渲染消费。
 *
 * 优先使用 `Table#getViewData()`（筛选 / 排序 / 分组展平后的所见数据）；
 * 旧版 compelem-ui 没有该方法时，回退用公开查询 API 组装（行数据为全量 `getData()`）。
 */
export function getChartData(table: TableLike): ChartData {
  if (typeof table.getViewData === "function") return table.getViewData();
  const columns = table.getRenderColumns();
  const stats: Record<string, ColumnStatsInfo> = {};
  for (const col of columns) {
    const s = table.getColumnStats(col.prop);
    if (s) stats[col.prop] = s;
  }
  return { rows: table.getData(), columns, stats };
}

/** 从框选区切片出图表数据，保留列 `prop` 与 `label` 的对应关系。 */
export function getSelectionChartData(table: TableLike, range?: SelectionRangeInfo): ChartData | null {
  const r = range ?? table.getSelectionRange?.();
  if (!r || r.topLeft.rowIndex < 0 || r.topLeft.colIndex < 0) return null;
  const view = getChartData(table);
  const r1 = Math.min(r.topLeft.rowIndex, r.bottomRight.rowIndex);
  const r2 = Math.max(r.topLeft.rowIndex, r.bottomRight.rowIndex);
  const c1 = Math.min(r.topLeft.colIndex, r.bottomRight.colIndex);
  const c2 = Math.max(r.topLeft.colIndex, r.bottomRight.colIndex);
  const columns = view.columns.slice(c1, c2 + 1);
  if (!columns.length) return null;
  const rows = view.rows.slice(r1, r2 + 1).map(row => {
    const picked: Record<string, any> = {};
    for (const col of columns) picked[col.prop] = row[col.prop];
    return picked;
  });
  return { rows, columns, stats: {} };
}

/** 按 `prop` 优先、`label` 兜底解析列，保证维度/指标与列名关联。 */
export function resolveChartField(field: string, columns: TableColumnLike[]): TableColumnLike | undefined {
  return columns.find(c => c.prop === field) ?? columns.find(c => c.label === field);
}

/** 选默认维度/指标：优先「首个文本列 + 首个数值列」，否则退化为前两列。 */
export function defaultChartFields(columns: TableColumnLike[]): { xField: string; yField: string } {
  const numeric = columns.find(c => c.dataType === "number" || c.dataType === "currency");
  const x = columns.find(c => c !== numeric) ?? columns[0];
  const y = numeric ?? columns.find(c => c !== x) ?? columns[0];
  return { xField: x?.prop ?? "", yField: y?.prop ?? "" };
}

/** 判断列是否适合作为转置模式的数值展开列。 */
function isNumericColumn(data: ChartData, col: TableColumnLike): boolean {
  if (col.dataType === "number" || col.dataType === "currency") return true;
  if (col.dataType && col.dataType !== "text") return false;
  const samples = data.rows.map(r => r[col.prop]).filter(v => v !== undefined && v !== null && v !== "");
  // 容忍个别空占位（如 "-"）：有数值样本即视为数值列，避免整列因一条脏数据被排除
  return samples.some(v => Number.isFinite(Number(v)));
}

/** 转置模式默认展开列：全部数值列（含未声明 dataType 但值为数字的列，如 96 点时间列）。 */
export function defaultExpandColumns(data: ChartData): string[] {
  return data.columns.filter(c => isNumericColumn(data, c)).map(c => c.prop);
}

/** 取某列在数据集中的去重值，供行定位条件选择。 */
export function distinctColumnValues(data: ChartData, field: string): string[] {
  const col = resolveChartField(field, data.columns);
  if (!col) return [];
  return [...new Set(data.rows.map(r => String(r[col.prop] ?? "")))];
}

/** 按任意个维度值组合分组，保持分组首次出现顺序；多个指标共用同一份分组。 */
function groupByDimension(
  data: ChartData,
  xs: TableColumnLike[]
): { categories: string[]; buckets: Array<Array<Record<string, any>>> } {
  const groups = new Map<string, Array<Record<string, any>>>();
  for (const row of data.rows) {
    const key = xs.map(x => String(row[x.prop] ?? "")).join(" / ");
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = [];
      groups.set(key, bucket);
    }
    bucket.push(row);
  }
  return { categories: [...groups.keys()], buckets: [...groups.values()] };
}

/** 按 aggregate 聚合单个维度分组内的指标值。 */
function aggregateBucket(rows: Array<Record<string, any>>, y: TableColumnLike, mode: AggregateType): number {
  let sum = 0;
  let max = -Infinity;
  let min = Infinity;
  for (const row of rows) {
    const raw = Number(row[y.prop]);
    const num = Number.isFinite(raw) ? raw : 0;
    sum += num;
    if (num > max) max = num;
    if (num < min) min = num;
  }
  switch (mode) {
    case "avg": return sum / rows.length;
    case "max": return max;
    case "min": return min;
    case "count": return rows.length;
    default: return sum;
  }
}

/** group 模式：按维度分组、指标列聚合，每个指标一条 series。 */
function buildGroupOption(data: ChartData, options: ChartOptions): Record<string, any> {
  const xFields = options.xFields?.length ? options.xFields : (options.xField ? [options.xField] : []);
  const xs = xFields.map(f => resolveChartField(f, data.columns)).filter((c): c is TableColumnLike => !!c);
  const fields = (options.yFields?.length ? options.yFields : (options.yField ? [options.yField] : [])).slice(0, 2);
  const ys = fields.map(f => resolveChartField(f, data.columns)).filter((c): c is TableColumnLike => !!c);
  if (!xs.length || !ys.length) return { title: { text: "请选择有效的字段", left: "center" } };
  const xLabel = xs.map(x => x.label || x.prop).join(" / ");

  const type = options.type ?? "bar";
  const mode = options.aggregate ?? "sum";
  const { categories, buckets } = groupByDimension(data, xs);
  const seriesDefs = ys.map(y => ({
    name: y.label || y.prop,
    values: buckets.map(rows => aggregateBucket(rows, y, mode))
  }));

  const option: Record<string, any> = {
    tooltip: { trigger: type === "pie" ? "item" : "axis" },
    ...(options.title ? { title: { text: options.title, left: "center", textStyle: { fontSize: 13 } } } : {})
  };

  if (type === "pie") {
    // 饼图仅表达单一指标；多选配置保留，渲染时只取第一个指标
    const first = seriesDefs[0];
    option.legend = { bottom: 0 };
    option.series = [{
      name: first.name,
      type: "pie",
      radius: "58%",
      data: categories.map((name, i) => ({ name, value: first.values[i] }))
    }];
  } else {
    option.grid = { left: 48, right: 16, top: seriesDefs.length > 1 ? 44 : 28, bottom: 36 };
    option.xAxis = { type: "category", name: xLabel, data: categories };
    option.yAxis = { type: "value", name: seriesDefs.length === 1 ? seriesDefs[0].name : undefined };
    if (seriesDefs.length > 1) option.legend = { top: 0 };
    option.series = seriesDefs.map(s => ({ name: s.name, type, data: s.values }));
  }
  return option;
}

/** transpose 模式：展开列作 X 分类，行定位后每条记录一条 series（如单行 96 点价格曲线）。 */
function buildTransposeOption(data: ChartData, options: ChartOptions): Record<string, any> {
  const expandCols = (options.expandColumns ?? [])
    .map(f => resolveChartField(f, data.columns))
    .filter((c): c is TableColumnLike => !!c);
  const rawFilters = options.rowFilters ?? [];
  const filters = rawFilters
    .map(f => ({ col: resolveChartField(f.field, data.columns), value: String(f.value) }))
    .filter((f): f is { col: TableColumnLike; value: string } => !!f.col);
  if (!expandCols.length || filters.length !== rawFilters.length) {
    return { title: { text: "请选择有效的字段", left: "center" } };
  }
  const rows = data.rows.filter(row => filters.every(f => String(row[f.col.prop] ?? "") === f.value));
  const labelCol = options.seriesLabelField ? resolveChartField(options.seriesLabelField, data.columns) : undefined;
  const filterLabel = filters.map(f => f.value).join(" / ");
  const categories = expandCols.map(c => c.label || c.prop);
  const seriesDefs = rows.map((row, i) => ({
    name: labelCol ? String(row[labelCol.prop] ?? "") : (filterLabel || `行 ${i + 1}`),
    values: expandCols.map(col => {
      const raw = Number(row[col.prop]);
      return Number.isFinite(raw) ? raw : 0;
    })
  }));

  const type = options.type ?? "bar";
  const option: Record<string, any> = {
    tooltip: { trigger: type === "pie" ? "item" : "axis" },
    ...(options.title ? { title: { text: options.title, left: "center", textStyle: { fontSize: 13 } } } : {})
  };
  if (type === "pie") {
    const first = seriesDefs[0];
    option.legend = { bottom: 0 };
    option.series = [{
      name: first?.name ?? "",
      type: "pie",
      radius: "58%",
      data: categories.map((name, i) => ({ name, value: first?.values[i] ?? 0 }))
    }];
  } else {
    option.grid = { left: 48, right: 16, top: seriesDefs.length > 1 ? 44 : 28, bottom: 36 };
    option.xAxis = { type: "category", data: categories };
    option.yAxis = { type: "value" };
    if (seriesDefs.length > 1) option.legend = { top: 0 };
    option.series = seriesDefs.map(s => ({ name: s.name, type, data: s.values }));
  }
  return option;
}

/** 生成 ECharts option；字段可用列 prop 或列名传入，支持分组聚合与行展开两种形态。 */
export function buildChartOption(data: ChartData, options: ChartOptions): Record<string, any> {
  return options.mode === "transpose"
    ? buildTransposeOption(data, options)
    : buildGroupOption(data, options);
}

/** 动态加载 optional peer `echarts` 并渲染；同一容器复用实例。 */
export async function renderEChart(container: HTMLElement, option: Record<string, any>): Promise<EChartInstance> {
  const echarts = await loadECharts();
  let inst = instances.get(container);
  if (!inst || (inst.isDisposed && inst.isDisposed())) {
    inst = echarts.init(container);
    instances.set(container, inst);
  }
  inst.setOption(option, true);
  return inst;
}

/** 容器尺寸变化时同步刷新 ECharts 画布。 */
export function resizeEChart(container: HTMLElement): void {
  const inst = instances.get(container);
  if (inst && (!inst.isDisposed || !inst.isDisposed())) inst.resize();
}

/** 释放容器上的 ECharts 实例。 */
export function disposeEChart(container: HTMLElement): void {
  const inst = instances.get(container);
  if (inst) {
    if (!inst.isDisposed || !inst.isDisposed()) inst.dispose();
    instances.delete(container);
  }
}

/** 读取表格当前数据视图并渲染为 ECharts，写入容器。 */
export async function renderChart(container: HTMLElement, table: TableLike, options: ChartOptions): Promise<EChartInstance> {
  return renderEChart(container, buildChartOption(getChartData(table), options));
}
