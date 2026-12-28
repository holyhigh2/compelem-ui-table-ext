import { loadNewSplittable, type SplittableHandle } from "./splittable-loader";
import {
  buildChartOption,
  defaultChartFields,
  defaultExpandColumns,
  distinctColumnValues,
  disposeEChart,
  getChartData,
  getSelectionChartData,
  renderEChart,
  resizeEChart,
  type AggregateType,
  type ChartCardConfig,
  type ChartCardData,
  type ChartMode,
  type ChartRowFilter,
  type ChartType
} from "./chart-core";
import type { TableLike } from "./table-api";

export type { AggregateType, ChartCardConfig, ChartCardData, ChartMode, ChartRowFilter, ChartType } from "./chart-core";

const CONTEXT_MENU_ID = "createChart";
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M2 13.5h12"/><rect x="3" y="8" width="2.4" height="5" fill="currentColor" stroke="none"/><rect x="6.8" y="4.5" width="2.4" height="8.5" fill="currentColor" stroke="none"/><rect x="10.6" y="6.5" width="2.4" height="6.5" fill="currentColor" stroke="none"/></svg>`;
const PLUS_ICON = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>`;
const CLOSE_ICON = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>`;
const SPLIT_GRIP = `<svg xmlns="http://www.w3.org/2000/svg" width="6" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="8" cy="3" r="1.4"/><circle cx="8" cy="8" r="1.4"/><circle cx="8" cy="13" r="1.4"/></svg>`;
/** 与主库 src/icons/defs/Gear.ts 同源的齿轮图标 */
const GEAR_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="currentColor" d="M9.414 3.396A1.25 1.25 0 0 1 10.66 2.25h2.68c.65 0 1.192.498 1.246 1.146l.093 1.117c.91.325 1.743.812 2.464 1.424l1.015-.478a1.25 1.25 0 0 1 1.616.506l1.34 2.32a1.25 1.25 0 0 1-.37 1.652l-.921.64a8 8 0 0 1 0 2.846l.921.64a1.25 1.25 0 0 1 .37 1.652l-1.34 2.32a1.25 1.25 0 0 1-1.616.506l-1.015-.478a8 8 0 0 1-2.464 1.424l-.093 1.117a1.25 1.25 0 0 1-1.246 1.146h-2.68a1.25 1.25 0 0 1-1.246-1.146l-.093-1.117a8 8 0 0 1-2.464-1.424l-1.015.478a1.25 1.25 0 0 1-1.616-.506l-1.34-2.32a1.25 1.25 0 0 1 .37-1.652l.921-.64a8 8 0 0 1 0-2.846l-.92-.64a1.25 1.25 0 0 1-.37-1.652l1.34-2.32a1.25 1.25 0 0 1 1.615-.506l1.015.478a8 8 0 0 1 2.464-1.424zm1.476.354l-.158 1.903l-.5.142a6.44 6.44 0 0 0-2.72 1.573l-.373.36l-1.729-.814L4.3 8.836l1.57 1.089l-.126.503a6.5 6.5 0 0 0 0 3.144l.126.503l-1.57 1.089l1.11 1.922l1.73-.815l.372.361a6.44 6.44 0 0 0 2.72 1.573l.5.142l.158 1.903h2.22l.159-1.903l.499-.142a6.44 6.44 0 0 0 2.72-1.573l.373-.36l1.729.814l1.11-1.922l-1.569-1.089l.126-.503a6.46 6.46 0 0 0 0-3.145l-.126-.502L19.7 8.836l-1.11-1.922l-1.73.815l-.372-.361a6.44 6.44 0 0 0-2.72-1.573l-.5-.142l-.158-1.903zm3.059 7.125a2.25 2.25 0 1 0-3.898 2.25a2.25 2.25 0 0 0 3.898-2.25m-3.824-2.123a3.75 3.75 0 1 1 3.75 6.496a3.75 3.75 0 0 1-3.75-6.496"/></svg>`;

/** 与 ce-icon.svg 契约一致的图标工厂，无需引入 compelem 运行时 */
function iconFactory(svg: string) {
  return () => ({ strings: [svg] });
}

/** 沿用 ce-button subtle 样式的图标按钮 */
function ceIconButton(title: string, svg: string, onClick: () => void, size = "sm"): HTMLElement {
  const btn = document.createElement("ce-button");
  btn.setAttribute("appearance", "subtle");
  btn.setAttribute("size", size);
  btn.setAttribute("color", "var(--ce-color-text-secondary)");
  btn.title = title;
  customElements.upgrade?.(btn);
  (btn as any).icon = iconFactory(svg);
  btn.addEventListener("click", onClick);
  return btn;
}

/** 与详情页一致的图标按钮：透明底、无边框、hover 淡底。 */
function iconButton(title: string, svg: string, onClick: () => void): HTMLButtonElement {
  const btn = el("button", {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    border: "none",
    borderRadius: "4px",
    background: "transparent",
    color: "var(--ce-color-text-secondary, #606266)",
    cursor: "pointer",
    padding: "4px"
  });
  btn.type = "button";
  btn.title = title;
  btn.innerHTML = svg;
  btn.addEventListener("mouseenter", () => { btn.style.background = "var(--ce-color-fill-light, #f5f7fa)"; });
  btn.addEventListener("mouseleave", () => { btn.style.background = "transparent"; });
  btn.addEventListener("click", onClick);
  return btn;
}

export interface ChartSidebarOptions {
  /** `ce-table` 元素；必须实现公开查询 API 与 compelem 的 on/off */
  table: HTMLElement;
  /** 实际包裹并让出右侧空间的 DOM 容器；封装组件场景传 VTable 根节点，默认同 table */
  layoutTarget?: HTMLElement | null;
  /** `ce-table-bar` 元素；缺省时按 target 自动查找 */
  bar?: HTMLElement | null;
  /** 包裹容器与侧栏的挂载父节点，默认 layoutTarget.parentElement */
  host?: HTMLElement | null;
  /** 侧栏宽度（px），默认 360 */
  width?: number;
  /** 卡片变更回调，供宿主持久化 */
  onChange?: (cards: ChartCardConfig[]) => void;
}

export interface ChartSidebarController {
  readonly element: HTMLElement;
  open(): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  addCard(config?: Partial<ChartCardConfig>): ChartCardConfig;
  removeCard(id: string): void;
  getCards(): ChartCardConfig[];
  setCards(cards: ChartCardConfig[]): void;
  destroy(): void;
}

/** 按 `target` 关联查找 `ce-table-bar`，找不到时退回同父节点下的第一个。 */
function findTableBar(table: HTMLElement, scopeEl: HTMLElement): HTMLElement | null {
  const root = table.getRootNode?.() as Document | ShadowRoot | undefined;
  const scope = root && typeof root.querySelectorAll === "function" ? root : document;
  const bars = Array.from(scope.querySelectorAll("ce-table-bar")) as HTMLElement[];
  const id = table.id || table.getAttribute("name");
  if (id) {
    const hit = bars.find(b => b.getAttribute("target") === id || b.getAttribute("target") === `#${id}`);
    if (hit) return hit;
  }
  return (scopeEl.parentElement?.querySelector("ce-table-bar") as HTMLElement | null) ?? bars[0] ?? null;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  style?: Partial<CSSStyleDeclaration>,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (style) Object.assign(node.style, style);
  if (text !== undefined) node.textContent = text;
  return node;
}

function hasSelection(table: TableLike): boolean {
  const r = table.getSelectionRange?.();
  return !!r && r.topLeft.rowIndex >= 0 && r.topLeft.colIndex >= 0;
}

/** 在 `ce-table` 外层挂载右侧图表侧栏，并在工具栏/右键菜单注入入口。 */
export function mountChartSidebar(options: ChartSidebarOptions): ChartSidebarController {
  const { table } = options;
  const layoutTarget = options.layoutTarget ?? table;
  const t = table as unknown as TableLike;
  const parent = options.host ?? layoutTarget.parentElement ?? document.body;
  const width = options.width ?? 360;
  const cards: ChartCardConfig[] = [];
  const bodies = new Map<string, HTMLElement>();
  let seq = 0;
  let destroyed = false;
  let opened = false;

  // 外层包裹：不改 ce-table 自身布局，只在宿主 DOM 让其右侧让出分栏
  // flex:1 + minHeight:0 让 .bmp-vtable 等 flex:1 的内部容器保留原高度与横向滚动条
  const wrapper = el("div", { display: "flex", alignItems: "stretch", width: "100%", flex: "1 1 auto", minHeight: "0" });
  wrapper.className = "ce-table-chart-layout";
  const main = el("div", { flex: "1", minWidth: "0", display: "flex", flexDirection: "column", minHeight: "0" });
  // 与详情页一致的可拖动分隔条（uiik.newSplittable + 竖排三点），宽度收窄并垂直居中
  const splitter = el("div", {
    userSelect: "none",
    display: "none",
    width: "10px",
    flex: "none",
    placeItems: "center",
    cursor: "ew-resize",
    color: "var(--ce-color-text-placeholder, #c0c4cc)",
    background: "transparent"
  });
  splitter.className = "splitter";
  splitter.title = "拖动调整面板宽度";
  splitter.innerHTML = SPLIT_GRIP;
  splitter.addEventListener("mouseenter", () => { splitter.style.background = "var(--ce-color-fill-light, #f5f7fa)"; });
  splitter.addEventListener("mouseleave", () => { splitter.style.background = "transparent"; });
  const aside = el("div", {
    width: `${width}px`,
    flex: "none",
    boxSizing: "border-box",
    display: "none",
    flexDirection: "column",
    border: "1px solid var(--ce-color-border, #dcdfe6)",
    borderRadius: "6px",
    padding: "10px",
    overflowY: "auto",
    background: "var(--ce-color-bg, #fff)"
  });
  aside.className = "ce-table-chart-sidebar";

  const header = el("div", {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    marginBottom: "10px",
    flex: "none"
  });
  header.appendChild(el("strong", { marginRight: "auto", fontSize: "13px" }, "图表"));
  header.append(
    iconButton("新增整表图表", PLUS_ICON, () => addCard({ source: "view" })),
    iconButton("关闭图表面板", CLOSE_ICON, () => controller.close())
  );

  const list = el("div", { display: "flex", flexDirection: "column", gap: "10px", overflowY: "auto" });
  aside.append(header, list);
  parent.insertBefore(wrapper, layoutTarget);
  wrapper.append(main, splitter, aside);
  main.appendChild(layoutTarget);

  // 与详情页同源的分栏拖动，拖动时同步刷新图表尺寸
  let splittable: SplittableHandle | null = null;
  void loadNewSplittable().then(newSplittable => {
    if (destroyed) return;
    splittable = newSplittable(wrapper, {
      handle: ".splitter",
      minSize: window.innerWidth / 8,
      onSplit: () => { for (const body of bodies.values()) resizeEChart(body); }
    });
  });

  // TableBar 右侧 actions slot 注入 ce-button（与字段/冻结同款；旧主库无该插槽时回退默认 slot）
  const bar = options.bar ?? findTableBar(table, layoutTarget);
  const barBtn = ceIconButton("图表", ICON_SVG, () => controller.toggle(), bar?.getAttribute("size") || "md");
  barBtn.className = "ce-table-chart-toggle";
  const barRenderRoot = (bar as any)?.shadowRoot ?? (bar as any)?.renderRoot;
  if (barRenderRoot?.querySelector?.('slot[name="actions"]')) barBtn.setAttribute("slot", "actions");
  bar?.appendChild(barBtn);

  function notify(): void {
    const snapshot = cards.map(c => ({ ...c }));
    options.onChange?.(snapshot);
    wrapper.dispatchEvent(new CustomEvent("chartcardschange", { bubbles: true, composed: true, detail: { cards: snapshot } }));
  }

  async function drawCard(body: HTMLElement, card: ChartCardConfig): Promise<void> {
    disposeEChart(body);
    const data = card.data ?? (card.source === "selection" ? getSelectionChartData(t) : null) ?? getChartData(t);
    try {
      await renderEChart(body, buildChartOption(data, {
        type: card.type,
        mode: card.mode,
        xFields: card.xFields,
        xField: card.xField,
        yFields: card.yFields,
        yField: card.yField,
        aggregate: card.aggregate,
        expandColumns: card.expandColumns,
        rowFilters: card.rowFilters,
        seriesLabelField: card.seriesLabelField,
        title: card.title
      }));
      // 异步 import 期间卡片可能已被删除或侧栏已销毁，避免残留 ECharts 实例
      if (!body.isConnected || destroyed || !cards.includes(card)) disposeEChart(body);
    } catch (err) {
      body.textContent = `图表渲染失败：${err instanceof Error ? err.message : String(err)}`;
    }
  }

  // 编辑弹窗：列表页卡片只留标题与齿轮，配置控件全部收进 ce-dialog
  const CHART_TYPES = [
    { label: "柱状图", value: "bar" },
    { label: "折线图", value: "line" },
    { label: "饼图", value: "pie" }
  ];
  const AGGREGATES = [
    { label: "求和", value: "sum" },
    { label: "平均值", value: "avg" },
    { label: "最大值", value: "max" },
    { label: "最小值", value: "min" },
    { label: "计数", value: "count" }
  ];
  const CHART_MODES = [
    { label: "按维度分组", value: "group" },
    { label: "按行展开（单条记录多列）", value: "transpose" }
  ];
  const makeSelect = (multiple = false, limit?: number) => {
    const s = document.createElement("ce-select");
    s.setAttribute("emit-native", "");
    if (multiple) s.setAttribute("multiple", "");
    if (limit) s.setAttribute("limit", String(limit));
    customElements.upgrade?.(s);
    return s;
  };
  const titleEls = new Map<string, HTMLElement>();
  const dialog = document.createElement("ce-dialog");
  dialog.setAttribute("show-close", "true");
  dialog.setAttribute("width", "400px");
  const dlgBody = el("div", { display: "flex", flexDirection: "column", gap: "10px" });
  dlgBody.appendChild(el("strong", { fontSize: "14px" }, "图表设置"));
  const fieldRow = (label: string, control: HTMLElement) => {
    // 用 div 而非 label：宿主全局 label{font-weight:700;color:#000} 会穿透 shadow 继承进 ce-select
    const row = el("div", { display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px" });
    row.append(el("span", undefined, label), control);
    return row;
  };
  const titleInput = document.createElement("ce-input");
  titleInput.setAttribute("emit-native", "");
  customElements.upgrade?.(titleInput);
  const typeSelect = makeSelect();
  typeSelect.className = "ce-chart-type-select";
  const modeSelect = makeSelect();
  modeSelect.className = "ce-chart-mode-select";
  const xSelect = makeSelect(true);
  xSelect.className = "ce-chart-x-select";
  const ySelect = makeSelect(true, 2);
  ySelect.className = "ce-chart-y-select";
  const aggregateSelect = makeSelect();
  aggregateSelect.className = "ce-chart-aggregate-select";

  const groupPane = el("div", { display: "flex", flexDirection: "column", gap: "10px" });
  groupPane.className = "ce-chart-group-pane";
  const pieHint = el("span", {
    fontSize: "11px",
    color: "var(--ce-color-text-secondary, #909399)",
    display: "none"
  });
  pieHint.className = "ce-table-chart-pie-hint";
  groupPane.append(
    fieldRow("维度（X，可多选）", xSelect),
    fieldRow("指标（Y，最多 2 个）", ySelect),
    pieHint,
    fieldRow("聚合方式", aggregateSelect)
  );

  const transPane = el("div", { display: "flex", flexDirection: "column", gap: "10px" });
  transPane.className = "ce-chart-transpose-pane";
  const expandSelect = makeSelect(true);
  expandSelect.className = "ce-chart-expand-select";
  const selectNumericBtn = document.createElement("ce-button");
  selectNumericBtn.setAttribute("appearance", "subtle");
  selectNumericBtn.setAttribute("size", "sm");
  selectNumericBtn.textContent = "全选数值列";
  customElements.upgrade?.(selectNumericBtn);
  const expandRow = el("div", { display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px" });
  expandRow.append(el("span", undefined, "展开列（X）"), expandSelect, selectNumericBtn);
  const filterRows = el("div", { display: "flex", flexDirection: "column", gap: "6px" });
  const addFilterBtn = document.createElement("ce-button");
  addFilterBtn.setAttribute("appearance", "subtle");
  addFilterBtn.setAttribute("size", "sm");
  addFilterBtn.textContent = "＋ 添加行定位条件";
  customElements.upgrade?.(addFilterBtn);
  const filterBox = el("div", { display: "flex", flexDirection: "column", gap: "6px", fontSize: "12px" });
  filterBox.append(el("span", undefined, "行定位条件（列 = 值）"), filterRows, addFilterBtn);
  transPane.append(expandRow, filterBox);

  customElements.upgrade?.(dialog);
  dlgBody.append(
    fieldRow("标题", titleInput),
    fieldRow("图表类型", typeSelect),
    fieldRow("数据形态", modeSelect),
    groupPane,
    transPane
  );
  const deleteBtn = document.createElement("ce-button");
  deleteBtn.setAttribute("appearance", "pale");
  deleteBtn.setAttribute("color", "var(--ce-color-danger, #f56c6c)");
  deleteBtn.textContent = "删除图表";
  customElements.upgrade?.(deleteBtn);
  const dlgFooter = el("div", { display: "flex", justifyContent: "flex-end", marginTop: "4px" });
  dlgFooter.appendChild(deleteBtn);
  dlgBody.appendChild(dlgFooter);
  dialog.appendChild(dlgBody);
  parent.appendChild(dialog);

  let editingCard: ChartCardConfig | null = null;
  function cardXFields(card: ChartCardConfig): string[] {
    if (card.xFields?.length) return card.xFields;
    return card.xField ? [card.xField] : [];
  }
  function cardYFields(card: ChartCardConfig): string[] {
    if (card.yFields?.length) return card.yFields;
    return card.yField ? [card.yField] : [];
  }
  function cardData(card: ChartCardConfig) {
    return card.data ?? (card.source === "selection" ? getSelectionChartData(t) : null) ?? getChartData(t);
  }
  function columnOptions(card: ChartCardConfig) {
    return cardData(card).columns.map(c => ({ label: c.label ? `${c.label} (${c.prop})` : c.prop, value: c.prop }));
  }
  function syncModePanes(): void {
    const transpose = editingCard?.mode === "transpose";
    groupPane.style.display = transpose ? "none" : "flex";
    transPane.style.display = transpose ? "flex" : "none";
  }
  function syncExpandSelect(card: ChartCardConfig): void {
    (expandSelect as any).data = columnOptions(card);
    (expandSelect as any).value = [...(card.expandColumns ?? [])];
  }
  function defaultRowFilter(card: ChartCardConfig): ChartRowFilter | null {
    const data = cardData(card);
    const numeric = new Set(defaultExpandColumns(data));
    const dim = columnOptions(card).find(o => !numeric.has(o.value)) ?? columnOptions(card)[0];
    if (!dim) return null;
    return { field: dim.value, value: distinctColumnValues(data, dim.value)[0] ?? "" };
  }
  function syncFilters(card: ChartCardConfig): void {
    filterRows.replaceChildren();
    const data = cardData(card);
    const cols = columnOptions(card);
    (card.rowFilters ?? []).forEach((f, i) => {
      const line = el("div", { display: "flex", alignItems: "center", gap: "6px" });
      const fieldSel = makeSelect();
      fieldSel.className = "ce-chart-filter-field";
      (fieldSel as any).data = cols;
      (fieldSel as any).value = f.field;
      const valueSel = makeSelect();
      valueSel.className = "ce-chart-filter-value";
      (valueSel as any).data = distinctColumnValues(data, f.field).map(v => ({ label: v, value: v }));
      (valueSel as any).value = f.value;
      fieldSel.addEventListener("change", (e: any) => {
        const nextField = String(e.detail?.value ?? "");
        const nextValue = distinctColumnValues(data, nextField)[0] ?? "";
        const next = (card.rowFilters ?? []).map((x, j) => j === i ? { field: nextField, value: nextValue } : x);
        onEditChange({ rowFilters: next });
        syncFilters(card);
      });
      valueSel.addEventListener("change", (e: any) => {
        const next = (card.rowFilters ?? []).map((x, j) => j === i ? { ...x, value: String(e.detail?.value ?? "") } : x);
        onEditChange({ rowFilters: next });
      });
      const rmBtn = ceIconButton("移除行定位条件", CLOSE_ICON, () => {
        const next = (card.rowFilters ?? []).filter((_, j) => j !== i);
        onEditChange({ rowFilters: next });
        syncFilters(card);
      });
      line.append(fieldSel, valueSel, rmBtn);
      filterRows.appendChild(line);
    });
  }
  function updatePieHint(): void {
    const card = editingCard;
    const fields = card ? cardYFields(card) : [];
    if (card?.type === "pie" && card.mode !== "transpose" && fields.length > 1) {
      const first = columnOptions(card).find(o => o.value === fields[0]);
      pieHint.textContent = `饼图仅显示第一个指标：${first?.label ?? fields[0]}`;
      pieHint.style.display = "block";
    } else {
      pieHint.style.display = "none";
    }
  }
  function setDialogVisible(visible: boolean): void {
    const d = dialog as any;
    if (typeof d.updateProps === "function") d.updateProps({ visible });
    else if (!visible && typeof d.close === "function") d.close();
    else if (visible && typeof d.open === "function") d.open();
    else d.visible = visible;
  }
  function openEditor(card: ChartCardConfig): void {
    editingCard = card;
    // 必须先打开弹窗再写控件值：ce-dialog 会把内容搬进 overlay，隐藏态下子组件尚未连接，
    // 先赋值会导致 ce-select 初始渲染取不到 label（显示为空，交互后才补上）
    setDialogVisible(true);
    const cols = columnOptions(card);
    (titleInput as any).value = card.title;
    (typeSelect as any).data = CHART_TYPES;
    (typeSelect as any).value = card.type;
    (modeSelect as any).data = CHART_MODES;
    (modeSelect as any).value = card.mode ?? "group";
    (xSelect as any).data = cols;
    (xSelect as any).value = [...cardXFields(card)];
    (ySelect as any).data = cols;
    (ySelect as any).value = [...cardYFields(card)];
    (aggregateSelect as any).data = AGGREGATES;
    (aggregateSelect as any).value = card.aggregate ?? "sum";
    syncModePanes();
    syncExpandSelect(card);
    syncFilters(card);
    updatePieHint();
  }
  function closeEditor(): void {
    editingCard = null;
    setDialogVisible(false);
  }
  function onEditChange(patch: Partial<ChartCardConfig>): void {
    if (!editingCard) return;
    Object.assign(editingCard, patch);
    const titleEl = titleEls.get(editingCard.id);
    if (titleEl) titleEl.textContent = editingCard.title;
    const body = bodies.get(editingCard.id);
    if (body) void drawCard(body, editingCard);
    updatePieHint();
    notify();
  }
  titleInput.addEventListener("change", (e: any) => onEditChange({ title: String(e.detail?.value ?? "") }));
  typeSelect.addEventListener("change", (e: any) => { if (e.detail?.value) onEditChange({ type: e.detail.value as ChartType }); });
  modeSelect.addEventListener("change", (e: any) => {
    const mode = e.detail?.value as ChartMode | undefined;
    if (!mode || !editingCard) return;
    const patch: Partial<ChartCardConfig> = { mode };
    if (mode === "transpose") {
      const data = cardData(editingCard);
      if (!editingCard.expandColumns?.length) patch.expandColumns = defaultExpandColumns(data);
      if (!editingCard.rowFilters?.length) {
        const def = defaultRowFilter(editingCard);
        if (def) patch.rowFilters = [def];
      }
    }
    onEditChange(patch);
    syncModePanes();
    syncExpandSelect(editingCard);
    syncFilters(editingCard);
  });
  xSelect.addEventListener("change", (e: any) => {
    const v = e.detail?.value;
    const fields = (Array.isArray(v) ? v : (v ? [v] : [])).map(String);
    if (!editingCard) return;
    const card = editingCard;
    // 选中多个数值列（如一行 96 点价格的时间列）时，按行展开形态渲染为多个 X 分类
    if (card.mode !== "transpose" && fields.length >= 2) {
      const numeric = new Set(defaultExpandColumns(cardData(card)));
      if (fields.every(f => numeric.has(f))) {
        const patch: Partial<ChartCardConfig> = { mode: "transpose", xFields: fields, expandColumns: fields };
        if (!card.rowFilters?.length) {
          const def = defaultRowFilter(card);
          if (def) patch.rowFilters = [def];
        }
        onEditChange(patch);
        (modeSelect as any).value = "transpose";
        syncModePanes();
        syncExpandSelect(card);
        syncFilters(card);
        return;
      }
    }
    onEditChange({ xFields: fields });
  });
  ySelect.addEventListener("change", (e: any) => {
    const v = e.detail?.value;
    const fields = (Array.isArray(v) ? v : (v ? [v] : [])).map(String).slice(0, 2);
    onEditChange({ yFields: fields });
  });
  aggregateSelect.addEventListener("change", (e: any) => {
    if (e.detail?.value) onEditChange({ aggregate: e.detail.value as AggregateType });
  });
  expandSelect.addEventListener("change", (e: any) => {
    const v = e.detail?.value;
    onEditChange({ expandColumns: (Array.isArray(v) ? v : (v ? [v] : [])).map(String) });
  });
  selectNumericBtn.addEventListener("click", () => {
    if (!editingCard) return;
    const cols = defaultExpandColumns(cardData(editingCard));
    onEditChange({ expandColumns: cols });
    syncExpandSelect(editingCard);
  });
  addFilterBtn.addEventListener("click", () => {
    if (!editingCard) return;
    const def = defaultRowFilter(editingCard);
    if (!def) return;
    onEditChange({ rowFilters: [...(editingCard.rowFilters ?? []), def] });
    syncFilters(editingCard);
  });
  deleteBtn.addEventListener("click", () => {
    if (!editingCard) return;
    const id = editingCard.id;
    closeEditor();
    controller.removeCard(id);
  });

  function createCardEl(card: ChartCardConfig): HTMLElement {
    const root = el("div", {
      border: "1px solid var(--ce-color-border, #dcdfe6)",
      borderRadius: "6px",
      padding: "8px",
      display: "flex",
      flexDirection: "column",
      gap: "6px",
      flex: "none"
    });
    root.className = "ce-table-chart-card";
    root.setAttribute("data-card-id", card.id);

    const title = el("strong", {
      flex: "1", minWidth: "0", fontSize: "13px",
      overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap"
    }, card.title);
    titleEls.set(card.id, title);
    const head = el("div", { display: "flex", alignItems: "center", gap: "6px" });
    head.append(title, ceIconButton("编辑图表", GEAR_ICON, () => openEditor(card)));

    const body = el("div", { height: "220px", width: "100%" });
    bodies.set(card.id, body);
    root.append(head, body);
    void drawCard(body, card);
    return root;
  }

  function renderCards(): void {
    for (const body of bodies.values()) disposeEChart(body);
    bodies.clear();
    titleEls.clear();
    list.replaceChildren();
    for (const card of cards) list.appendChild(createCardEl(card));
  }

  function addCard(config: Partial<ChartCardConfig> = {}): ChartCardConfig {
    const source = config.source ?? "view";
    const data = config.data ?? (source === "selection" ? getSelectionChartData(t) : null) ?? getChartData(t);
    const defaults = defaultChartFields(data.columns);
    const mode = config.mode ?? "group";
    const card: ChartCardConfig = {
      id: config.id ?? `chart-${++seq}`,
      title: config.title ?? (source === "selection" ? "选区图表" : "整表图表"),
      type: config.type ?? "bar",
      source,
      mode,
      xFields: config.xFields ?? (config.xField ? [config.xField] : [defaults.xField]),
      yFields: (config.yFields ?? (config.yField ? [config.yField] : [defaults.yField])).slice(0, 2),
      aggregate: config.aggregate ?? "sum",
      expandColumns: config.expandColumns ?? (mode === "transpose" ? defaultExpandColumns(data) : undefined),
      rowFilters: config.rowFilters ?? (mode === "transpose" ? [] : undefined),
      seriesLabelField: config.seriesLabelField,
      data
    };
    cards.push(card);
    if (opened) list.appendChild(createCardEl(card));
    notify();
    return card;
  }

  const controller: ChartSidebarController = {
    element: aside,
    open() {
      opened = true;
      splitter.style.display = "grid";
      aside.style.display = "flex";
      renderCards();
    },
    close() {
      opened = false;
      closeEditor();
      splitter.style.display = "none";
      aside.style.display = "none";
      for (const body of bodies.values()) disposeEChart(body);
      bodies.clear();
      list.replaceChildren();
    },
    toggle() {
      if (opened) controller.close();
      else controller.open();
    },
    isOpen() {
      return opened;
    },
    addCard,
    removeCard(id: string) {
      const idx = cards.findIndex(c => c.id === id);
      if (idx < 0) return;
      const body = bodies.get(id);
      if (body) {
        disposeEChart(body);
        bodies.delete(id);
      }
      cards.splice(idx, 1);
      if (opened) renderCards();
      notify();
    },
    getCards() {
      return cards.map(c => ({ ...c }));
    },
    setCards(next: ChartCardConfig[]) {
      cards.splice(0, cards.length, ...next.map(c => ({ ...c })));
      if (opened) renderCards();
      notify();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      controller.close();
      splittable?.destroy?.();
      barBtn.remove();
      dialog.remove();
      t.off?.("contextmenu", onContextMenu);
      t.off?.("contextmenuselect", onContextMenuSelect);
      if (wrapper.parentElement) wrapper.parentElement.insertBefore(layoutTarget, wrapper);
      wrapper.remove();
    }
  };

  function onContextMenu(payload: { items?: any[] }): void {
    if (!payload?.items || !hasSelection(t)) return;
    payload.items.push({ id: CONTEXT_MENU_ID, text: "创建图表", iconSvg: iconFactory(ICON_SVG) });
  }

  function onContextMenuSelect(payload: { item?: { id?: string } }): void {
    if (payload?.item?.id !== CONTEXT_MENU_ID) return;
    const sel = getSelectionChartData(t);
    const expandColumns = sel ? defaultExpandColumns(sel) : [];
    if (sel && expandColumns.length >= 2) {
      // 框选多个数值列（如一行 96 点价格）直接按转置形态创建，X = 选区列名，每条选区行一条 series
      addCard({
        source: "selection",
        mode: "transpose",
        expandColumns,
        rowFilters: []
      });
    } else {
      addCard({ source: "selection" });
    }
    controller.open();
  }

  t.on?.("contextmenu", onContextMenu);
  t.on?.("contextmenuselect", onContextMenuSelect);

  return controller;
}
