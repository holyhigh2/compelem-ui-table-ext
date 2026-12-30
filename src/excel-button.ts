import { ExportFile } from "compelem-ui/icons/ExportFile";
import { exportTableExcel, type ExportTableExcelOptions } from "./excel";
import type { TableLike } from "./table-api";

/**
 * 全局自动注入「导出 Excel」按钮。
 *
 * 安装（`installTableExcelButton()` 或副作用入口 `compelem-ui-table-ext/excel/auto`）后：
 * - 当前 DOM 里**所有** `ce-table-bar` 立即多出一个导出按钮；
 * - 之后任何页面动态插入的 `ce-table-bar`（路由切换、弹窗、表格懒渲染）由
 *   MutationObserver 自动补上，页面代码不用再逐个写按钮；
 * - 导出对象在点击时才解析（`bar.tableRef` → `currentTable` → `target` 选择器），
 *   不依赖注入时刻表格是否已就绪。
 *
 * 单个工具条不想出现按钮时，在 `ce-table-bar`（或其任意祖先元素，如页面容器）上加
 * `no-excel-export` 属性即可；运行时还可用 controller 的 `setEnabled(false/true)` 全局开关。
 *
 * 导出文件名（按优先级从高到低）：
 * 1. `ce-table-bar` 或 `ce-table` 上的 `excel-file-name="库存明细"` 属性（页面内就地声明，多表格各自独立）；
 * 2. `installTableExcelButton({ exportOptions: { fileName } | ({bar, table}) => ({ fileName }) })` 全局配置；
 * 3. 默认 `cui-table-export`。
 */

/** 注入按钮的类名（同时用于防重复注入） */
export const EXCEL_BUTTON_CLASS = "ce-table-excel-export";
/** 工具条上声明该属性可跳过自动注入 */
export const EXCEL_BUTTON_OPT_OUT_ATTR = "no-excel-export";
/** 声明导出文件名（不带 .xlsx 后缀；写在 `ce-table-bar` 或 `ce-table` 上均可） */
export const EXCEL_FILE_NAME_ATTR = "excel-file-name";

const DEFAULT_LABEL = "导出 Excel";
const DEFAULT_TITLE = "导出 Excel";

export interface ExcelButtonContext {
  /** 按钮所在的 `ce-table-bar` */
  bar: HTMLElement;
  /** 该工具条关联的 `ce-table`（满足 TableLike 的公开查询 API） */
  table: TableLike;
}

export interface ExcelButtonOptions {
  /** 扫描根，默认 `document`（会同时递归进入可达的开放 shadow root） */
  root?: Document | ShadowRoot | HTMLElement;
  /** 按钮文案，默认 `导出 Excel` */
  label?: string;
  /**
   * 传给 {@link exportTableExcel} 的选项；传函数时按工具条/表格动态生成，
   * 例如按日期/筛选条件动态定文件名：`() => ({ fileName: \`报表-\${new Date().toISOString().slice(0, 10)}\` })`。
   * 单个表格的静态文件名优先写在元素属性 `excel-file-name` 上（优先级高于这里的 `fileName`）。
   */
  exportOptions?: ExportTableExcelOptions | ((ctx: ExcelButtonContext) => ExportTableExcelOptions);
  /** 返回 false 的工具条不注入（配合 `no-excel-export` 属性做更细的控制） */
  filter?: (bar: HTMLElement) => boolean;
  /** 全局开关，默认 true；为 false 时不注入（已注入的会被移除），运行期可用 controller.setEnabled 切换 */
  enabled?: boolean;
  /** 导出失败（或找不到关联表格）时的回调，默认只打 console */
  onError?: (error: unknown, ctx: { bar: HTMLElement; table?: TableLike }) => void;
}

export interface ExcelButtonController {
  /** 立即扫描当前 DOM 并补齐缺失的按钮（一般不用手动调） */
  scan(): void;
  /** 全局开关：false 时移除全部已注入按钮并停止注入，true 时重新扫描补回 */
  setEnabled(enabled: boolean): void;
  /** 停止监听并移除所有已注入的按钮 */
  dispose(): void;
  /** 已注入的 `工具条 → 按钮` 映射（只读） */
  readonly buttons: ReadonlyMap<HTMLElement, HTMLElement>;
}

let current: ExcelButtonController | null = null;

function getCustomElements(): CustomElementRegistry | undefined {
  return typeof customElements !== "undefined" ? customElements : undefined;
}

type AttachShadowFn = (this: Element, init: ShadowRootInit) => ShadowRoot;

/**
 * `attachShadow` 钩子：组件的 shadow root 往往在「挂到 DOM 之后、甚至异步渲染时」
 * 才创建（compelem 的 setup / 路由懒渲染）。只靠 MutationObserver 看不到
 * 新 shadow root 内部后续追加的节点，所以在这里拦一层：每当有 shadow root
 * 被 attach，就立刻开始观察并扫描它。dispose 时恢复原生实现。
 */
let nativeAttachShadow: AttachShadowFn | null = null;
const shadowHooks = new Set<(host: Element, root: ShadowRoot) => void>();

function ensureAttachShadowHook(): void {
  if (nativeAttachShadow) return;
  const proto = typeof Element !== "undefined" ? (Element.prototype as any) : undefined;
  const native: AttachShadowFn | undefined = proto?.attachShadow;
  if (!proto || typeof native !== "function") return;
  nativeAttachShadow = native;
  proto.attachShadow = function (this: Element, init: ShadowRootInit): ShadowRoot {
    const root = native.call(this, init);
    for (const hook of Array.from(shadowHooks)) {
      try {
        hook(this, root);
      } catch {
        /* 单个消费者出错不影响原生行为 */
      }
    }
    return root;
  };
}

function releaseAttachShadowHook(): void {
  if (!nativeAttachShadow || shadowHooks.size > 0) return;
  try {
    (Element.prototype as any).attachShadow = nativeAttachShadow;
  } catch {
    /* ignore */
  }
  nativeAttachShadow = null;
}

/**
 * 给 ce-button 挂图标：直接使用 compelem-ui 提供的 ExportFile 图标工厂（不自己写 svg）。
 * ce-button 可能尚未注册（插件先于 compelem-ui 加载）：此时先不碰 `icon`，
 * 等注册完成、元素真正升级后再赋属性，避免自有属性遮蔽原型上的访问器。
 */
function applyIcon(btn: HTMLElement): void {
  const ce = getCustomElements();
  const set = () => {
    try {
      (btn as any).icon = ExportFile;
    } catch {
      /* 忽略：按钮文本仍然可用 */
    }
  };
  if (!ce) return;
  if (ce.get("ce-button")) {
    ce.upgrade?.(btn);
    set();
    return;
  }
  ce.whenDefined?.("ce-button")
    .then(() => {
      if (!btn.isConnected) return;
      ce.upgrade?.(btn);
      set();
    })
    .catch(() => {});
}

/**
 * 工具条按钮的目标插槽：新版主库的 `ce-table-bar` 在右侧操作区有
 * `slot[name="actions"]`，放那里（紧跟「行高」）；旧版没有则退回默认插槽。
 * （在 install 内定义，便于读取 attachShadow 钩子记录的 shadow root。）
 */

/** 点击时才解析工具条关联的表格：tableRef（组件已挂载）→ currentTable → target 选择器 */
function resolveTable(bar: HTMLElement): TableLike | null {
  const anyBar = bar as any;
  if (anyBar.tableRef) return anyBar.tableRef as TableLike;
  if (anyBar.currentTable) return anyBar.currentTable as TableLike;
  const raw = bar.getAttribute("target");
  if (!raw) return null;
  const root = (bar.getRootNode?.() ?? document) as ParentNode;
  const scope: ParentNode = typeof (root as any).querySelector === "function" ? root : document;
  const selectors = Array.from(new Set([raw, `#${raw}`, `[name="${raw}"]`]));
  for (const sel of selectors) {
    try {
      const hit = scope.querySelector(sel);
      if (hit) return hit as unknown as TableLike;
    } catch {
      /* 非法选择器：换下一种写法 */
    }
  }
  return null;
}

/** 读取元素上的 `excel-file-name` 属性；空串视为未设置，顺手去掉误带的 `.xlsx` 后缀避免双后缀 */
function readFileNameAttr(el: Element | null | undefined): string | undefined {
  if (!el || typeof el.getAttribute !== "function") return undefined;
  const value = el.getAttribute(EXCEL_FILE_NAME_ATTR)?.trim();
  if (!value) return undefined;
  return value.replace(/\.xlsx$/i, "");
}

/** 沿 DOM 组合树向上找父元素（穿透 shadow root 到 host），用于祖先级 no-excel-export 判定 */
function composedParent(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const parent = el.parentNode as Node | null;
  if (parent && parent.nodeType === 11) {
    const host = (parent as ShadowRoot).host;
    if (host) return host;
  }
  return null;
}

/** 工具条自身或任意祖先带 no-excel-export 时视为关闭（页面级容器写一个属性即可整页关闭） */
function isOptedOut(bar: HTMLElement): boolean {
  for (let el: Element | null = bar; el; el = composedParent(el)) {
    if (el.hasAttribute(EXCEL_BUTTON_OPT_OUT_ATTR)) return true;
  }
  return false;
}

function createButton(bar: HTMLElement, label: string, onClick: () => void): HTMLElement {
  const btn = document.createElement("ce-button");
  btn.className = EXCEL_BUTTON_CLASS;
  btn.setAttribute("appearance", "subtle");
  // 尺寸跟随所在工具条，保证和「字段/筛选/排序」同高
  btn.setAttribute("size", bar.getAttribute("size") || "md");
  btn.setAttribute("color", "var(--ce-color-text-secondary)");
  btn.setAttribute("title", DEFAULT_TITLE);
  btn.setAttribute("aria-label", DEFAULT_TITLE);
  const compact = bar.hasAttribute("compact") && bar.getAttribute("compact") !== "false";
  if (!compact) btn.textContent = label;
  btn.addEventListener("click", onClick);
  applyIcon(btn);
  return btn;
}

/** 遍历元素树 + 元素上的 shadow root（getShadow 可替换为「含钩子记录」的读取方式） */
function walkElements(
  node: Node,
  cb: (el: HTMLElement) => void,
  getShadow?: (el: Element) => ShadowRoot | null | undefined
): void {
  if (node.nodeType === 1) {
    const el = node as HTMLElement;
    cb(el);
    const sr = getShadow ? getShadow(el) : ((el as any).shadowRoot as ShadowRoot | null | undefined);
    const shadowChildren = sr?.childNodes;
    if (shadowChildren) for (const child of Array.from(shadowChildren)) walkElements(child, cb, getShadow);
  }
  const children = (node as Node).childNodes;
  if (!children) return;
  for (const child of Array.from(children)) walkElements(child, cb, getShadow);
}

export function installTableExcelButton(options: ExcelButtonOptions = {}): ExcelButtonController {
  // 重复安装：先撤掉上一份，保证同一工具条只有一个按钮、只有一套监听
  current?.dispose();

  const root: Document | ShadowRoot | HTMLElement | undefined =
    options.root ?? (typeof document !== "undefined" ? document : undefined);
  const label = options.label ?? DEFAULT_LABEL;
  const buttons = new Map<HTMLElement, HTMLElement>();
  const busy = new Set<HTMLElement>();
  const observedRoots = new WeakSet<Node>();
  const shadowWatches = new WeakSet<HTMLElement>();
  /** attachShadow 钩子 + 扫描时记下的 host → shadowRoot（closed 模式 el.shadowRoot 拿不到） */
  const shadowRoots = new WeakMap<Element, ShadowRoot>();

  let observer: MutationObserver | null = null;
  let disposed = false;
  let enabled = options.enabled !== false;

  function getShadow(el: Element): ShadowRoot | null {
    const sr = (shadowRoots.get(el) ?? (el as any).shadowRoot ?? null) as ShadowRoot | null;
    if (sr) shadowRoots.set(el, sr);
    return sr;
  }

  function assignSlot(bar: HTMLElement, btn: HTMLElement): void {
    const renderRoot = getShadow(bar) ?? ((bar as any).renderRoot as Element | undefined);
    const hasActions = !!renderRoot?.querySelector?.('slot[name="actions"]');
    if (hasActions) {
      if (btn.getAttribute("slot") !== "actions") btn.setAttribute("slot", "actions");
    } else if (btn.hasAttribute("slot")) {
      btn.removeAttribute("slot");
    }
  }

  const reportError = (error: unknown, ctx: { bar: HTMLElement; table?: TableLike }) => {
    if (options.onError) options.onError(error, ctx);
  };

  async function runExport(bar: HTMLElement, btn: HTMLElement): Promise<void> {
    if (busy.has(bar) || !enabled || isOptedOut(bar)) return;
    const table = resolveTable(bar);
    if (!table) {
      const err = new Error("[table-ext/excel] ce-table-bar 未关联到 ce-table，无法导出");
      console.warn(err.message, bar);
      reportError(err, { bar });
      return;
    }
    busy.add(bar);
    btn.setAttribute("disabled", "");
    btn.setAttribute("loading", "");
    try {
      const raw = options.exportOptions;
      const baseOpts = (typeof raw === "function" ? raw({ bar, table }) : raw) ?? {};
      // 文件名在点击时读取属性：属性值随页面状态更新（如改成当前筛选名）后下一次导出立即生效
      const attrFileName =
        readFileNameAttr(bar) ?? readFileNameAttr(table as unknown as Element);
      const exportOpts = attrFileName ? { ...baseOpts, fileName: attrFileName } : baseOpts;
      await exportTableExcel(table, exportOpts);
    } catch (error) {
      console.error("[table-ext/excel] 导出失败", error);
      reportError(error, { bar, table });
    } finally {
      busy.delete(bar);
      btn.removeAttribute("disabled");
      btn.removeAttribute("loading");
    }
  }

  function removeButton(bar: HTMLElement): void {
    const existing = buttons.get(bar);
    if (!existing) return;
    existing.remove();
    buttons.delete(bar);
    busy.delete(bar);
  }

  function inject(bar: HTMLElement): void {
    if (disposed || !enabled || buttons.has(bar)) return;
    if (isOptedOut(bar)) return;
    if (options.filter && !options.filter(bar)) return;
    // 页面自己已经放过同款按钮时不重复注入
    if (Array.from(bar.children).some(c => c.classList.contains(EXCEL_BUTTON_CLASS))) return;

    const btn = createButton(bar, label, () => {
      void runExport(bar, btn);
    });
    btn.setAttribute("data-ce-excel-export", "");
    bar.appendChild(btn);
    buttons.set(bar, btn);
    assignSlot(bar, btn);

    // 工具条若尚未升级/尚未渲染出 shadow，等定义完成后补一次插槽归属
    const ce = getCustomElements();
    if (ce && !ce.get("ce-table-bar")) {
      ce.whenDefined?.("ce-table-bar")
        .then(() => {
          if (disposed || !btn.isConnected) return;
          ce.upgrade?.(bar);
          assignSlot(bar, btn);
        })
        .catch(() => {});
    } else if (typeof (bar as any).nextTick === "function") {
      (bar as any).nextTick(() => {
        if (!disposed && btn.isConnected) assignSlot(bar, btn);
      });
    }
  }

  /** 让工具条状态与当前开关/opt-out 一致：该隐藏就移除已注入的按钮，否则补齐 */
  function syncBar(bar: HTMLElement): void {
    if (!enabled || isOptedOut(bar)) {
      removeButton(bar);
      return;
    }
    inject(bar);
  }

  function observeRoot(target: Node): void {
    if (!observer || observedRoots.has(target)) return;
    observedRoots.add(target);
    try {
      // 同时监听 no-excel-export 属性变化，页面上动态增删该属性时按钮立即跟随显隐
      observer.observe(target, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [EXCEL_BUTTON_OPT_OUT_ATTR]
      });
    } catch {
      /* 某些节点不可 observe：忽略 */
    }
  }

  /** 自定义元素的 shadow root 可能是升级后才建的，等它定义后再进去扫一遍 */
  function watchShadow(el: HTMLElement): void {
    const name = el.localName;
    if (!name || !name.includes("-") || shadowWatches.has(el) || getShadow(el)) return;
    const ce = getCustomElements();
    if (!ce?.whenDefined || ce.get(name)) return;
    shadowWatches.add(el);
    ce.whenDefined(name)
      .then(() => {
        if (disposed || !el.isConnected) return;
        const sr = getShadow(el);
        if (sr) {
          observeRoot(sr);
          scanNode(sr);
        }
      })
      .catch(() => {});
  }

  function scanNode(node: Node): void {
    walkElements(
      node,
      el => {
        const sr = getShadow(el);
        if (sr) observeRoot(sr);
        if (el.localName === "ce-table-bar") syncBar(el);
        else watchShadow(el);
      },
      getShadow
    );
  }

  /** 工具条被移出 DOM 时清掉跟踪记录，避免长期停留的页面越积越多 */
  function prune(): void {
    for (const bar of Array.from(buttons.keys())) {
      if (!bar.isConnected) {
        buttons.get(bar)?.remove();
        buttons.delete(bar);
        busy.delete(bar);
      }
    }
  }

  function handleMutations(records: MutationRecord[]): void {
    if (disposed) return;
    let removedAny = false;
    for (const record of records) {
      if (record.type === "attributes") {
        const target = record.target as HTMLElement;
        if (target.localName === "ce-table-bar") syncBar(target);
        else scanNode(target);
        continue;
      }
      for (const added of Array.from(record.addedNodes)) {
        if (added.nodeType === 1 || added.nodeType === 11) scanNode(added);
      }
      if (record.removedNodes.length > 0) removedAny = true;
    }
    if (removedAny && buttons.size > 0) prune();
  }

  const onShadowAttached = (host: Element, root: ShadowRoot): void => {
    if (disposed) return;
    shadowRoots.set(host, root);
    observeRoot(root);
    scanNode(root);
  };

  const controller: ExcelButtonController = {
    scan() {
      if (disposed || !root) return;
      scanNode(root);
    },
    setEnabled(next: boolean) {
      if (disposed) return;
      const value = !!next;
      if (enabled === value) return;
      enabled = value;
      if (!value) {
        for (const bar of Array.from(buttons.keys())) removeButton(bar);
      } else {
        controller.scan();
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      observer?.disconnect();
      observer = null;
      shadowHooks.delete(onShadowAttached);
      releaseAttachShadowHook();
      for (const btn of buttons.values()) btn.remove();
      buttons.clear();
      busy.clear();
      if (current === controller) current = null;
    },
    buttons
  };

  current = controller;

  if (root) {
    if (typeof MutationObserver !== "undefined") {
      observer = new MutationObserver(handleMutations);
      observeRoot(root);
    }
    shadowHooks.add(onShadowAttached);
    ensureAttachShadowHook();
    try {
      scanNode(root);
    } catch (err) {
      // 扫描中途抛错时不要留下半挂载的监听
      controller.dispose();
      throw err;
    }
  }

  return controller;
}
