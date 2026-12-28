/** ECharts 实例句柄：只依赖用到的几个方法，避免把 echarts 类型暴露进 optional peer 的 d.ts。 */
export interface EChartInstance {
  setOption(option: Record<string, any>, notMerge?: boolean): void;
  resize(): void;
  dispose(): void;
  isDisposed?(): boolean;
}

export interface EChartsModuleLike {
  init(el: HTMLElement): EChartInstance;
}

/** 唯一的 optional peer 动态加载点；exceljs 同理放在 excel.ts 内。 */
export function loadECharts(): Promise<EChartsModuleLike> {
  return import("echarts") as Promise<any>;
}
