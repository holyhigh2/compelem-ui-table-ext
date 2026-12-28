// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { mountChartSidebar, type ChartCardConfig } from "../src/chart-sidebar";
import type { TableViewDataInfo } from "../src/table-api";

const splittable = vi.hoisted(() => ({ destroy: vi.fn() }));
const newSplittableMock = vi.hoisted(() => vi.fn(() => splittable));
vi.mock("../src/splittable-loader", () => ({ loadNewSplittable: async () => newSplittableMock }));

vi.mock("../src/echarts-loader", () => ({
  loadECharts: async () => ({
    init: () => ({
      setOption() {},
      resize() {},
      dispose() {},
      isDisposed: () => false
    })
  })
}));

const view: TableViewDataInfo = {
  rows: [
    { name: "A", amount: 10, amount2: 1 },
    { name: "B", amount: 20, amount2: 2 }
  ],
  columns: [
    { prop: "name", label: "姓名" },
    { prop: "amount", label: "金额", dataType: "number" },
    { prop: "amount2", label: "金额2", dataType: "number" }
  ],
  stats: {}
};

function makeFixture() {
  document.body.innerHTML = `
    <div id="host">
      <ce-table-bar target="my-table"></ce-table-bar>
      <ce-table id="my-table"></ce-table>
    </div>
  `;
  const tableEl = document.querySelector("ce-table") as HTMLElement;
  const barEl = document.querySelector("ce-table-bar") as HTMLElement;
  const listeners = new Map<string, Set<(p: any) => void>>();
  let hasSelection = true;
  const api = {
    getRenderColumns: () => view.columns,
    getColumn: () => undefined,
    getColumnPath: () => [],
    getColumnStats: () => null,
    getData: () => view.rows,
    getViewData: () => view,
    getSpanData: () => ({}),
    getNotes: () => [],
    getSelectionRange: () => hasSelection
      ? { topLeft: { rowIndex: 0, colIndex: 0, prop: "name" }, bottomRight: { rowIndex: 1, colIndex: 1, prop: "amount" } }
      : { topLeft: { rowIndex: -1, colIndex: -1, prop: "" }, bottomRight: { rowIndex: -1, colIndex: -1, prop: "" } },
    showFooter: true,
    headerHeight: 32,
    vRowHeight: 32,
    rowHeight: 32,
    on(event: string, fn: (p: any) => void) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn);
    },
    off(event: string, fn?: (p: any) => void) {
      if (fn) listeners.get(event)?.delete(fn);
      else listeners.delete(event);
    }
  };
  Object.assign(tableEl, api);
  return {
    tableEl,
    barEl,
    emit(event: string, payload: any) {
      for (const fn of listeners.get(event) ?? []) fn(payload);
    },
    setSelection(v: boolean) { hasSelection = v; },
    listenerCount() { return Array.from(listeners.values()).reduce((n, s) => n + s.size, 0); }
  };
}

const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));

describe("mountChartSidebar", () => {
  it("按 target 找到 TableBar 并注入图标按钮，点击切换侧栏", async () => {
    const f = makeFixture();
    const ctrl = mountChartSidebar({ table: f.tableEl });
    await flush();
    const btn = f.barEl.querySelector(".ce-table-chart-toggle") as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(ctrl.isOpen()).toBe(false);
    btn.click();
    expect(ctrl.isOpen()).toBe(true);
    expect(ctrl.element.style.display).toBe("flex");
    const splitter = ctrl.element.previousElementSibling as HTMLElement;
    expect(splitter.className).toBe("splitter");
    expect(splitter.style.display).toBe("grid");
    expect(splitter.style.width).toBe("10px");
    expect(splitter.style.placeItems).toBe("center");
    const wrapper = splitter.parentElement!;
    expect(wrapper.style.flex).toBe("1 1 auto");
    expect(wrapper.style.minHeight).toBe("0");
    expect((wrapper.firstElementChild as HTMLElement).style.minHeight).toBe("0");
    expect(newSplittableMock).toHaveBeenCalledWith(
      splitter.parentElement,
      expect.objectContaining({ handle: ".splitter" })
    );
    const headerBtns = Array.from(ctrl.element.firstElementChild!.querySelectorAll("button"));
    expect(headerBtns.length).toBe(2);
    expect(headerBtns.every(b => b.querySelector("svg") && !b.textContent?.trim())).toBe(true);
    btn.click();
    expect(ctrl.isOpen()).toBe(false);
    expect(splitter.style.display).toBe("none");
    await flush();
    ctrl.destroy();
    expect(splittable.destroy).toHaveBeenCalled();
    expect(f.barEl.querySelector(".ce-table-chart-toggle")).toBeNull();
    expect(document.querySelector("ce-table")).toBe(f.tableEl);
  });

  it("TableBar 有 actions 插槽时图标进入右侧操作区，无则回退默认插槽", async () => {
    const f = makeFixture();
    const old = mountChartSidebar({ table: f.tableEl });
    expect(f.barEl.querySelector(".ce-table-chart-toggle")?.hasAttribute("slot")).toBe(false);
    old.destroy();

    const slot = document.createElement("slot");
    slot.setAttribute("name", "actions");
    Object.defineProperty(f.barEl, "shadowRoot", { value: { querySelector: (s: string) => s === 'slot[name="actions"]' ? slot : null } });
    const ctrl = mountChartSidebar({ table: f.tableEl });
    const btn = f.barEl.querySelector(".ce-table-chart-toggle") as HTMLElement;
    expect(btn.tagName.toLowerCase()).toBe("ce-button");
    expect(btn.getAttribute("appearance")).toBe("subtle");
    expect(btn.getAttribute("size")).toBe("md");
    expect(btn.getAttribute("color")).toBe("var(--ce-color-text-secondary)");
    expect(typeof (btn as any).icon).toBe("function");
    expect((btn as any).icon().strings[0]).toContain("<svg");
    expect(btn.getAttribute("slot")).toBe("actions");
    ctrl.destroy();
    expect(f.barEl.querySelector(".ce-table-chart-toggle")).toBeNull();
  });

  it("仅在有框选时向右键菜单注入创建图表项，选中后生成选区卡片", async () => {
    const f = makeFixture();
    const onChange = vi.fn();
    const ctrl = mountChartSidebar({ table: f.tableEl, onChange });
    const items: any[] = [{ id: "copyCells", text: "复制单元格" }];
    f.setSelection(false);
    f.emit("contextmenu", { items });
    expect(items.some(i => i.id === "createChart")).toBe(false);
    f.setSelection(true);
    f.emit("contextmenu", { items });
    const chartItem = items[items.length - 1];
    expect(chartItem).toMatchObject({ id: "createChart", text: "创建图表" });
    expect(typeof chartItem.iconSvg).toBe("function");
    expect(chartItem.iconSvg().strings[0]).toContain("<svg");

    f.emit("contextmenuselect", { item: chartItem });
    const cards = ctrl.getCards();
    expect(cards.length).toBe(1);
    expect(cards[0]).toMatchObject({ source: "selection", xFields: ["name"], yFields: ["amount"], type: "bar" });
    expect(cards[0].data?.columns.map(c => c.prop)).toEqual(["name", "amount"]);
    expect(cards[0].data?.rows).toEqual([{ name: "A", amount: 10 }, { name: "B", amount: 20 }]);
    expect(ctrl.isOpen()).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
    await flush();
    ctrl.destroy();
  });

  it("整表卡片增删、配置恢复与 chartcardschange 事件", async () => {
    const f = makeFixture();
    const ctrl = mountChartSidebar({ table: f.tableEl });
    const onCardsChange = vi.fn();
    ctrl.element.parentElement!.addEventListener("chartcardschange", onCardsChange);
    ctrl.open();

    const a = ctrl.addCard({ title: "总览" });
    const b = ctrl.addCard({ type: "line", source: "view" });
    expect(ctrl.getCards().map(c => c.id)).toEqual([a.id, b.id]);
    expect(ctrl.element.querySelectorAll(".ce-table-chart-card").length).toBe(2);
    expect(onCardsChange).toHaveBeenCalledTimes(2);

    ctrl.removeCard(a.id);
    expect(ctrl.getCards().map(c => c.id)).toEqual([b.id]);
    expect(ctrl.element.querySelectorAll(".ce-table-chart-card").length).toBe(1);

    const restored: ChartCardConfig[] = [{ ...a, data: view }];
    ctrl.setCards(restored);
    expect(ctrl.getCards().map(c => c.title)).toEqual(["总览"]);
    expect(onCardsChange).toHaveBeenCalledTimes(4);
    await flush();
    ctrl.destroy();
  });

  it("卡片只显示标题与齿轮，配置弹窗使用内置控件并可修改/删除", async () => {
    const f = makeFixture();
    const onChange = vi.fn();
    const ctrl = mountChartSidebar({ table: f.tableEl, onChange });
    ctrl.open();
    const card = ctrl.addCard({ title: "总览" });
    const cardEl = ctrl.element.querySelector(".ce-table-chart-card") as HTMLElement;
    expect(cardEl.querySelectorAll("input, select").length).toBe(0);
    const gear = cardEl.querySelector("ce-button") as HTMLElement & { click(): void };
    expect(gear.title).toBe("编辑图表");
    expect((gear as any).icon().strings[0]).toContain("M9.414 3.396");

    const dlg = document.querySelector("ce-dialog") as HTMLElement;
    expect(dlg.getAttribute("show-close")).toBe("true");
    expect(dlg.querySelectorAll("ce-input").length).toBe(1);
    expect(dlg.querySelectorAll("ce-select").length).toBe(6);
    expect(dlg.querySelectorAll("label").length).toBe(0);

    gear.click();
    expect((dlg as any).visible).toBe(true);
    const titleInput = dlg.querySelector("ce-input") as any;
    const typeSelect = dlg.querySelector(".ce-chart-type-select") as any;
    const modeSelect = dlg.querySelector(".ce-chart-mode-select") as any;
    const xSelect = dlg.querySelector(".ce-chart-x-select") as any;
    const ySelect = dlg.querySelector(".ce-chart-y-select") as any;
    const aggregateSelect = dlg.querySelector(".ce-chart-aggregate-select") as any;
    expect(modeSelect.value).toBe("group");
    expect((dlg.querySelector(".ce-chart-group-pane") as HTMLElement).style.display).toBe("flex");
    expect((dlg.querySelector(".ce-chart-transpose-pane") as HTMLElement).style.display).toBe("none");
    expect(titleInput.value).toBe("总览");
    expect(typeSelect.value).toBe("bar");
    expect(xSelect.getAttribute("multiple")).toBe("");
    expect(xSelect.getAttribute("limit")).toBeNull();
    expect(xSelect.value).toEqual(["name"]);
    expect(ySelect.getAttribute("multiple")).toBe("");
    expect(ySelect.getAttribute("limit")).toBe("2");
    expect(ySelect.value).toEqual(["amount"]);
    expect(aggregateSelect.value).toBe("sum");

    titleInput.dispatchEvent(new CustomEvent("change", { detail: { value: "新标题" } }));
    expect(ctrl.getCards()[0].title).toBe("新标题");
    expect(cardEl.querySelector("strong")?.textContent).toBe("新标题");
    xSelect.dispatchEvent(new CustomEvent("change", { detail: { value: ["name", "amount2"] } }));
    expect(ctrl.getCards()[0].xFields).toEqual(["name", "amount2"]);
    ySelect.dispatchEvent(new CustomEvent("change", { detail: { value: ["amount", "amount2"] } }));
    expect(ctrl.getCards()[0].yFields).toEqual(["amount", "amount2"]);
    ySelect.dispatchEvent(new CustomEvent("change", { detail: { value: ["amount", "amount2", "name"] } }));
    expect(ctrl.getCards()[0].yFields).toEqual(["amount", "amount2"]);
    typeSelect.dispatchEvent(new CustomEvent("change", { detail: { value: "pie" } }));
    const hint = dlg.querySelector(".ce-table-chart-pie-hint") as HTMLElement;
    expect(hint.textContent).toContain("饼图仅显示第一个指标");
    expect(hint.style.display).toBe("block");
    typeSelect.dispatchEvent(new CustomEvent("change", { detail: { value: "line" } }));
    expect(ctrl.getCards()[0].type).toBe("line");
    expect(hint.style.display).toBe("none");
    aggregateSelect.dispatchEvent(new CustomEvent("change", { detail: { value: "avg" } }));
    expect(ctrl.getCards()[0].aggregate).toBe("avg");
    expect(onChange).toHaveBeenCalledTimes(8);

    const delBtn = Array.from(dlg.querySelectorAll("ce-button")).find(b => b.textContent === "删除图表")!;
    (delBtn as HTMLElement).click();
    expect(ctrl.getCards().length).toBe(0);
    expect((dlg as any).visible).toBe(false);
    await flush();
    ctrl.destroy();
    expect(document.querySelector("ce-dialog")).toBeNull();
  });

  it("切换按行展开形态后自动填数值列与行定位条件，可改值/增删条件", async () => {
    const f = makeFixture();
    const ctrl = mountChartSidebar({ table: f.tableEl });
    ctrl.open();
    ctrl.addCard({ title: "单行" });
    const cardEl = ctrl.element.querySelector(".ce-table-chart-card") as HTMLElement;
    (cardEl.querySelector("ce-button") as HTMLElement).click();
    const dlg = document.querySelector("ce-dialog") as HTMLElement;
    (dlg.querySelector(".ce-chart-mode-select") as any)
      .dispatchEvent(new CustomEvent("change", { detail: { value: "transpose" } }));

    expect(ctrl.getCards()[0].mode).toBe("transpose");
    expect(ctrl.getCards()[0].expandColumns).toEqual(["amount", "amount2"]);
    expect(ctrl.getCards()[0].rowFilters).toEqual([{ field: "name", value: "A" }]);
    expect((dlg.querySelector(".ce-chart-group-pane") as HTMLElement).style.display).toBe("none");
    expect((dlg.querySelector(".ce-chart-transpose-pane") as HTMLElement).style.display).toBe("flex");

    (dlg.querySelector(".ce-chart-filter-value") as any)
      .dispatchEvent(new CustomEvent("change", { detail: { value: "B" } }));
    expect(ctrl.getCards()[0].rowFilters).toEqual([{ field: "name", value: "B" }]);

    const addBtn = Array.from(dlg.querySelectorAll("ce-button"))
      .find(b => b.textContent === "＋ 添加行定位条件") as HTMLElement;
    addBtn.click();
    expect(ctrl.getCards()[0].rowFilters?.length).toBe(2);
    expect(dlg.querySelectorAll(".ce-chart-filter-field").length).toBe(2);

    const delConditionBtn = dlg.querySelector(".ce-chart-filter-field")!.parentElement!.querySelector("ce-button") as HTMLElement;
    delConditionBtn.click();
    expect(ctrl.getCards()[0].rowFilters?.length).toBe(1);

    const selectAllBtn = Array.from(dlg.querySelectorAll("ce-button"))
      .find(b => b.textContent === "全选数值列") as HTMLElement;
    selectAllBtn.click();
    expect(ctrl.getCards()[0].expandColumns).toEqual(["amount", "amount2"]);
    await flush();
    ctrl.destroy();
  });

  it("分组模式下 X 选中多个数值列自动切到按行展开，X 不限个数", async () => {
    const f = makeFixture();
    const ctrl = mountChartSidebar({ table: f.tableEl });
    ctrl.open();
    ctrl.addCard({ title: "多列展开" });
    const cardEl = ctrl.element.querySelector(".ce-table-chart-card") as HTMLElement;
    (cardEl.querySelector("ce-button") as HTMLElement).click();
    const dlg = document.querySelector("ce-dialog") as HTMLElement;
    const xSelect = dlg.querySelector(".ce-chart-x-select") as any;
    const modeSelect = dlg.querySelector(".ce-chart-mode-select") as any;

    xSelect.dispatchEvent(new CustomEvent("change", { detail: { value: ["amount", "amount2"] } }));
    expect(ctrl.getCards()[0].mode).toBe("transpose");
    expect(ctrl.getCards()[0].expandColumns).toEqual(["amount", "amount2"]);
    expect(ctrl.getCards()[0].rowFilters).toEqual([{ field: "name", value: "A" }]);
    expect(modeSelect.value).toBe("transpose");
    expect((dlg.querySelector(".ce-chart-group-pane") as HTMLElement).style.display).toBe("none");
    expect((dlg.querySelector(".ce-chart-transpose-pane") as HTMLElement).style.display).toBe("flex");
    expect((dlg.querySelector(".ce-chart-expand-select") as any).value).toEqual(["amount", "amount2"]);
    await flush();
    ctrl.destroy();
  });

  it("layoutTarget 包裹外层容器而不移动 ce-table 出原容器", async () => {
    const f = makeFixture();
    const outer = document.querySelector("ce-table")!.parentElement!;
    const inner = document.createElement("div");
    inner.className = "vtable-root";
    outer.appendChild(inner);
    inner.appendChild(f.tableEl);

    const ctrl = mountChartSidebar({ table: f.tableEl, layoutTarget: inner, bar: f.barEl });
    expect(ctrl.element.parentElement?.contains(inner)).toBe(true);
    expect(f.tableEl.parentElement).toBe(inner);
    expect(inner.querySelector("ce-table")).toBe(f.tableEl);
    await flush();
    ctrl.destroy();
    expect(inner.parentElement).toBe(outer);
    expect(f.tableEl.parentElement).toBe(inner);
  });

  it("destroy 解除 compelem 事件订阅", async () => {
    const f = makeFixture();
    const ctrl = mountChartSidebar({ table: f.tableEl });
    expect(f.listenerCount()).toBe(2);
    await flush();
    ctrl.destroy();
    expect(f.listenerCount()).toBe(0);
  });
});
