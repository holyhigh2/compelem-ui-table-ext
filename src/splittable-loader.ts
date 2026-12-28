export interface SplittableHandle {
  destroy?(): void;
}

export type NewSplittableFn = (container: HTMLElement, opts: Record<string, any>) => SplittableHandle;

/** 与详情页同源的分栏拖动能力，按需加载，避免无 DOM 环境顶层求值。 */
export function loadNewSplittable(): Promise<NewSplittableFn> {
  return import("uiik").then(m => m.newSplittable as NewSplittableFn);
}
