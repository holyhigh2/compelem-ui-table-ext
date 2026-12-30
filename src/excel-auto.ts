/**
 * 副作用入口：`import "compelem-ui-table-ext/excel/auto"`。
 *
 * 只要在应用入口 import 一次，所有 `ce-table-bar`（包含之后路由/弹窗里
 * 动态渲染出来的）都会自动带上「导出 Excel」按钮，页面代码不用逐个加。
 */
import { installTableExcelButton } from "./excel-button";

export {
  EXCEL_BUTTON_CLASS,
  EXCEL_BUTTON_OPT_OUT_ATTR,
  EXCEL_FILE_NAME_ATTR,
  installTableExcelButton,
  type ExcelButtonContext,
  type ExcelButtonController,
  type ExcelButtonOptions
} from "./excel-button";
export { exportTableExcel, type ExportTableExcelOptions } from "./excel";

installTableExcelButton();
