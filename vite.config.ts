import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'

/**
 * 多入口库构建：./excel 与 ./charts 各自独立，各自按需动态加载 exceljs / echarts。
 * `compelem-ui`、`echarts`、`exceljs`、`uiik` 一律外置 —— 由宿主共用同一份注册表与 peer 依赖。
 * 本包不含打包进来的运行时。
 */
export default defineConfig({
  build: {
    target: ['chrome99', 'edge99', 'firefox97', 'safari15.4'],
    lib: {
      entry: {
        index: 'src/index.ts',
        excel: 'src/excel.ts',
        'excel-auto': 'src/excel-auto.ts',
        charts: 'src/charts.ts',
        'table-api': 'src/table-api.ts'
      },
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.es.js`
    },
    rollupOptions: {
      // 含子路径（如 `compelem-ui/icons/ExportFile`）：图标由主库提供，不复制进本包产物
      external: [/^compelem-ui(\/.*)?$/, 'echarts', 'exceljs', 'uiik']
    },
    sourcemap: true
  },
  plugins: [
    dts({
      include: ['src'],
      entryRoot: 'src',
      insertTypesEntry: false
    })
  ]
})
