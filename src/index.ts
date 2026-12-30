export { exportTableExcel, type ExportTableExcelOptions } from "./excel";
// 注意：installTableExcelButton 不在主入口导出 —— 它依赖 compelem-ui 的图标子路径
// （compelem-ui/icons/ExportFile，会加载 compelem 运行时），只从 `compelem-ui-table-ext/excel/auto`
// 导出，保证主导出（含 excel 纯导出 API）在 Node / 无 DOM 环境也能安全 import。
export {
  buildChartOption,
  defaultChartFields,
  defaultExpandColumns,
  distinctColumnValues,
  disposeEChart,
  getChartData,
  getSelectionChartData,
  mountChartSidebar,
  renderChart,
  renderEChart,
  resizeEChart,
  resolveChartField,
  type AggregateType,
  type ChartCardConfig,
  type ChartCardData,
  type ChartData,
  type ChartMode,
  type ChartOptions,
  type ChartRowFilter,
  type ChartSidebarController,
  type ChartSidebarOptions,
  type ChartType,
  type EChartInstance
} from "./charts";
export type {
  ColumnStatsInfo,
  EmitEventsLike,
  SelectionRangeInfo,
  SpanInfo,
  TableColumnLike,
  TableLike,
  TableViewDataInfo
} from "./table-api";
