/**
 * 插件需要的**表格能力契约**（结构化类型，不 import `compelem-ui`）。
 *
 * 为什么要这样写：
 * 1. 插件包对 `compelem-ui` 零依赖 —— 构建期不需要它，运行时也不需要 import 它，
 *    宿主既有的那份 `ce-table` 直接传进来即可（不与宿主抢自定义元素注册表）。
 * 2. 契约本身就是文档：**导出与图表用到的每个数据都必须是表格的公开 API**。
 *    谁想在插件里偷读组件内部字段，这里就编不过（真实 `Table` 实例结构上兼容）。
 *
 * 对应的实现见 `compelem-ui` 的 `src/components/datadisplay/table/Table.ts`。
 */

/** 列组件（`ce-column`）在本插件眼里只需要这几个字段 */
export interface TableColumnLike {
  prop: string;
  label?: string;
  /** 列宽（px） */
  width?: number;
  align?: string;
  headerAlign?: string;
  /** `text` / `number` / `date` / `datetime` / `time` / ... */
  dataType?: string;
  /** 数字/日期格式模式 */
  pattern?: string;
}

/** 表尾统计信息（`Table#getColumnStats` 的返回） */
export interface ColumnStatsInfo {
  /** 表尾显示的文字 */
  label: string;
  /** 指标键：`sum` / `mean` / `notfilled` / `filled` / `range` … */
  metric: string;
  /** 配置里选定的统计函数；有值才可写成公式，否则只能用 `value` */
  fn: string | null;
  /** 列脚缓存值（自定义统计的结果） */
  value: string | number | null;
}

/** 数据区合并信息（`Table#getSpanData` 的每一项） */
export interface SpanInfo {
  rowIndex: number;
  rowSpan?: number;
  colSpan?: number;
}

/** 当前数据视图快照（`Table#getViewData` 的返回，compelem-ui 新增） */
export interface TableViewDataInfo {
  /** 筛选 / 排序 / 分组展平后的可见行 */
  rows: Array<Record<string, any>>;
  /** 可见列 */
  columns: TableColumnLike[];
  /** 按列 prop 汇总的表尾统计 */
  stats: Record<string, ColumnStatsInfo>;
}

/** 单元格框选区（`TableExtensionOperation#getSelectionRange` 的返回） */
export interface SelectionRangeInfo {
  topLeft: { rowIndex: number; colIndex: number; prop: string };
  bottomRight: { rowIndex: number; colIndex: number; prop: string };
}

/** compelem 组件自有的事件订阅（不是 DOM addEventListener） */
export interface EmitEventsLike {
  on?(event: string, handler: (payload: any) => void): unknown;
  off?(event: string, handler?: (payload: any) => void): unknown;
}

/**
 * `ce-table` 需要提供的公开能力。全部是查询方法或公开字段，
 * 没有任何 `_underscore` 成员。
 */
export interface TableLike extends EmitEventsLike {
  /** 可见列（已排除隐藏列与滚动占位列） */
  getRenderColumns(): TableColumnLike[];
  /** 任意已注册列（含隐藏列） */
  getColumn(prop: string): TableColumnLike | undefined;
  /** 列的分组路径：`[叶子, 父分组, 祖父…]`（多级表头用） */
  getColumnPath(prop: string): TableColumnLike[];
  /** 表尾统计 */
  getColumnStats(prop: string): ColumnStatsInfo | null;
  /** 当前数据行 */
  getData(): Array<Record<string, any>>;
  /** 合并区：`{ prop: [{ rowIndex, rowSpan, colSpan }] }`；无合并区时可能为 null */
  getSpanData(): Record<string, SpanInfo[]> | null;

  /** 批注：`[数据行下标, prop, 文本]`；可能为 null */
  getNotes(): Array<[string | number, string, string]> | null;
  /** 是否显示表尾（统计区） */
  showFooter: boolean;
  /** 表头行高（px） */
  headerHeight: number;
  /** 实际生效的行高（px，虚拟滚动算出来的值；0 表示未启用） */
  vRowHeight: number;
  /** 配置的行高（px） */
  rowHeight: number;
  /** 当前数据视图快照；旧版 compelem-ui 无此方法时由插件回退组装 */
  getViewData?(): TableViewDataInfo;
  /** 单元格框选区（行下标对应当前视图行，列下标对应可见列） */
  getSelectionRange?(): SelectionRangeInfo;
}
