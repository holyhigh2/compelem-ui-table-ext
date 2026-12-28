import { buildExcelModel, type ModelOptions } from "./model";
import { downloadBuffer, renderModelIntoSheet, workbookToBuffer } from "./render";
import type { TableLike } from "./table-api";

export type {
  ColumnStatsInfo,
  SpanInfo,
  TableColumnLike,
  TableLike
} from "./table-api";
export type {
  ExcelCell,
  ExcelColumn,
  ExcelFormula,
  ExcelMerge,
  ExcelModel,
  ExcelNote,
  ExcelRow
} from "./model";

export interface ExportTableExcelOptions extends ModelOptions {
  /** sheet 名，默认 `Sheet1` */
  sheetName?: string;
  /**
   * 逐格样式钩子：返回 exceljs 形状的 `{ font, fill, alignment, border }`。
   * `rowIndex` 是数据行下标（0 基，不含表头），`prop` 是列 prop。
   */
  cellStyleProvider?: (rowIndex: number, prop: string) => Record<string, unknown> | undefined;
  /**
   * 自定义落盘。不传则在浏览器里直接下载（`<a download>`）。
   * Node / 上传接口用：`save: (buf, name) => fs.writeFile(path, Buffer.from(buf))`
   */
  save?: (buffer: ArrayBuffer, fileName: string) => void | Promise<void>;
}

type ExcelJS = typeof import("exceljs");

/**
 * 动态加载 ExcelJS。ExcelJS 的 browser 入口是 UMD：
 * 经预打包 / Node 加载时从 default 取；被直接按模块加载时命名空间无导出，
 * 库挂在 globalThis.ExcelJS，需要回退到全局。
 */
async function loadExcelJS(): Promise<ExcelJS> {
  let mod: any;
  try {
    mod = await import("exceljs");
  } catch (err) {
    throw new Error(
      `[table-ext/excel] 无法加载 exceljs，请确认已安装 exceljs>=4.4.0：${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
  const direct = mod?.default ?? mod;
  if (direct?.Workbook) return direct;
  const globalLib = (globalThis as any).ExcelJS;
  if (globalLib?.Workbook) return globalLib;
  throw new Error("[table-ext/excel] exceljs 未导出 Workbook");
}

/**
 * 把一张 `ce-table` 导出成 xlsx —— Excel 入口的公开方法。
 *
 * ```ts
 * import 'compelem-ui/ce-table'
 * import { exportTableExcel } from 'compelem-ui-table-ext/excel'
 *
 * const table = document.querySelector('ce-table')!
 * await exportTableExcel(table, { fileName: '库存明细' })
 * ```
 *
 * 它不 import `compelem-ui`：`table` 只要满足 {@link TableLike}（真实 `ce-table`
 * 结构上就满足），取数全部走表格的公开查询 API，组件内部字段一个都不读。
 * `exceljs` 仅在调用本方法时动态加载，只用图表入口的用户不需要安装它。
 */
export async function exportTableExcel(
  table: TableLike,
  options: ExportTableExcelOptions = {}
): Promise<void> {
  const model = buildExcelModel(table, options);
  const ExcelJS = await loadExcelJS();
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(options.sheetName ?? "Sheet1");
  renderModelIntoSheet(worksheet, model, { cellStyleProvider: options.cellStyleProvider });

  const buffer = await workbookToBuffer(workbook);
  if (options.save) {
    await options.save(buffer, model.title);
    return;
  }
  if (typeof document === "undefined") {
    throw new Error(
      "[table-ext/excel] 当前环境没有 document，无法触发下载。请传 save 选项自行落盘。"
    );
  }
  downloadBuffer(buffer, model.title);
}
