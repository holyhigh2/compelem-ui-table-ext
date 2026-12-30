// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

const exportMock = vi.hoisted(() => vi.fn(async (..._args: any[]) => {}));
const exportFileIcon = vi.hoisted(() => () => ({ strings: ["<svg></svg>"] }));
vi.mock("../src/excel", () => ({ exportTableExcel: exportMock }));
// 图标来自主库子路径；单测环境不挂载 compelem 运行时，直接桩掉图标工厂
vi.mock("compelem-ui/icons/ExportFile", () => ({ ExportFile: exportFileIcon }));

// 桩出已注册的 ce-button，覆盖「按钮已定义 → 立即挂上主库 ExportFile 图标」的分支
if (!customElements.get("ce-button")) {
  customElements.define("ce-button", class extends HTMLElement {});
}

import {
  EXCEL_BUTTON_CLASS,
  EXCEL_BUTTON_OPT_OUT_ATTR,
  installTableExcelButton,
  type ExcelButtonController
} from "../src/excel-button";
import type { TableLike } from "../src/table-api";

function stubTable(): TableLike {
  const cols = [{ prop: "name", label: "名称" }];
  return {
    getRenderColumns: () => cols,
    getColumn: () => undefined,
    getColumnPath: () => [],
    getColumnStats: () => null,
    getData: () => [{ name: "甲" }],
    getSpanData: () => ({}),
    getNotes: () => [],
    showFooter: false,
    headerHeight: 32,
    vRowHeight: 32,
    rowHeight: 32
  };
}

const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));
const btnOf = (bar: ParentNode) => bar.querySelector(`.${EXCEL_BUTTON_CLASS}`) as HTMLElement | null;

let controllers: ExcelButtonController[] = [];

function install(...args: Parameters<typeof installTableExcelButton>) {
  const ctrl = installTableExcelButton(...args);
  controllers.push(ctrl);
  return ctrl;
}

afterEach(() => {
  for (const c of controllers) c.dispose();
  controllers = [];
  exportMock.mockReset();
  exportMock.mockImplementation(async () => {});
  document.body.innerHTML = "";
});

describe("installTableExcelButton", () => {
  it("给页面上已有的 ce-table-bar 注入导出按钮，点击后调用 exportTableExcel", async () => {
    const table = stubTable();
    document.body.innerHTML = `<div><ce-table-bar id="bar" target="#t" size="sm"><span>自定义内容</span></ce-table-bar></div>`;
    const bar = document.getElementById("bar") as HTMLElement & { tableRef?: TableLike };
    bar.tableRef = table;

    install();

    const btn = btnOf(bar)!;
    expect(btn).toBeTruthy();
    expect(btn.tagName.toLowerCase()).toBe("ce-button");
    expect(btn.getAttribute("appearance")).toBe("subtle");
    // 尺寸跟随工具条
    expect(btn.getAttribute("size")).toBe("sm");
    expect(btn.getAttribute("color")).toBe("var(--ce-color-text-secondary)");
    expect(btn.textContent).toBe("导出 Excel");
    // 图标直接取自主库的 ExportFile，而非自绘 svg
    expect((btn as any).icon).toBe(exportFileIcon);
    // 工具条原有内容不受影响
    expect(bar.querySelector("span")?.textContent).toBe("自定义内容");

    btn.click();
    await flush();
    expect(exportMock).toHaveBeenCalledTimes(1);
    expect(exportMock).toHaveBeenCalledWith(table, {});
    expect(btn.hasAttribute("disabled")).toBe(false);
    expect(btn.hasAttribute("loading")).toBe(false);
  });

  it("之后动态插入的 ce-table-bar 会被自动补上按钮；opt-out 与 filter 生效；重复扫描不重复注入", async () => {
    const ctrl = install({ filter: bar => bar.id !== "skip" });

    document.body.insertAdjacentHTML(
      "beforeend",
      `<ce-table-bar id="late" target="#t2"></ce-table-bar>
       <ce-table-bar id="skip" target="#t3"></ce-table-bar>
       <ce-table-bar id="optout" ${EXCEL_BUTTON_OPT_OUT_ATTR} target="#t4"></ce-table-bar>`
    );
    await flush();

    const late = document.getElementById("late")!;
    expect(btnOf(late)).toBeTruthy();
    expect(btnOf(document.getElementById("skip")!)).toBeNull();
    expect(btnOf(document.getElementById("optout")!)).toBeNull();

    ctrl.scan();
    ctrl.scan();
    expect(late.querySelectorAll(`.${EXCEL_BUTTON_CLASS}`).length).toBe(1);
    expect(ctrl.buttons.get(late)).toBe(btnOf(late));
  });

  it("工具条有 actions 插槽时按钮进入右侧操作区，否则退回默认插槽", () => {
    document.body.innerHTML = `<ce-table-bar id="bar" target="#t"></ce-table-bar>`;
    const bar = document.getElementById("bar") as HTMLElement;
    const slot = document.createElement("slot");
    slot.setAttribute("name", "actions");
    Object.defineProperty(bar, "shadowRoot", {
      value: { querySelector: (s: string) => (s === 'slot[name="actions"]' ? slot : null) }
    });

    install();
    const btn = btnOf(bar)!;
    expect(btn.getAttribute("slot")).toBe("actions");
  });

  it("compact 工具条上只显示图标不显示文字", () => {
    document.body.innerHTML = `<ce-table-bar id="bar" compact target="#t"></ce-table-bar>`;
    install();
    const btn = btnOf(document.getElementById("bar")!)!;
    expect(btn.textContent).toBe("");
    expect(btn.getAttribute("aria-label")).toBe("导出 Excel");
  });

  it("工具条没有 tableRef 时按 target 选择器回退解析表格", async () => {
    document.body.innerHTML = `<ce-table-bar id="bar" target="#t"></ce-table-bar><div id="t"></div>`;
    const bar = document.getElementById("bar")!;
    const table = stubTable();
    Object.assign(document.getElementById("t")!, table);

    install();
    btnOf(bar)!.click();
    await flush();
    expect(exportMock).toHaveBeenCalledTimes(1);
    expect(exportMock.mock.calls[0][0]).toBe(document.getElementById("t"));
  });

  it("找不到关联表格时不导出，并回调 onError", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const onError = vi.fn();
    document.body.innerHTML = `<ce-table-bar id="bar"></ce-table-bar>`;
    install({ onError });

    btnOf(document.getElementById("bar")!)!.click();
    await flush();
    expect(exportMock).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(String(onError.mock.calls[0][0]?.message)).toContain("未关联到 ce-table");
    warn.mockRestore();
  });

  it("exportOptions 支持按工具条/表格动态生成；导出进行中重复点击只触发一次", async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => {
      release = resolve;
    });
    exportMock.mockImplementationOnce(async () => {
      await gate;
    });

    const table = stubTable();
    document.body.innerHTML = `<ce-table-bar id="bar" target="#t"></ce-table-bar>`;
    const bar = document.getElementById("bar") as HTMLElement & { tableRef?: TableLike };
    bar.tableRef = table;

    const exportOptions = vi.fn(() => ({ fileName: "库存明细", sheetName: "库存" }));
    install({ exportOptions });

    const btn = btnOf(bar)!;
    btn.click();
    btn.click();
    await flush();
    expect(exportOptions).toHaveBeenCalledWith({ bar, table });
    expect(exportMock).toHaveBeenCalledTimes(1);
    expect(exportMock).toHaveBeenCalledWith(table, { fileName: "库存明细", sheetName: "库存" });
    expect(btn.hasAttribute("disabled")).toBe(true);
    expect(btn.hasAttribute("loading")).toBe(true);

    release();
    await flush();
    expect(btn.hasAttribute("disabled")).toBe(false);
    expect(btn.hasAttribute("loading")).toBe(false);
  });

  it("导出文件名：工具条/表格上的 excel-file-name 属性优先于 exportOptions.fileName，工具条优先于表格", async () => {
    document.body.innerHTML = `
      <ce-table-bar id="bar" excel-file-name="库存明细.xlsx" target="#t"></ce-table-bar>
      <ce-table-bar id="bar2" target="#t2"></ce-table-bar>
      <ce-table-bar id="bar3" target="#t3"></ce-table-bar>
      <div id="t"></div>
      <div id="t2" excel-file-name="员工花名册"></div>
      <div id="t3"></div>`;
    for (const id of ["t", "t2", "t3"]) {
      Object.assign(document.getElementById(id)!, stubTable());
    }

    install({ exportOptions: { fileName: "全局默认" } });

    btnOf(document.getElementById("bar")!)!.click();
    await flush();
    expect(exportMock.mock.calls[0][1]).toEqual({ fileName: "库存明细" });

    btnOf(document.getElementById("bar2")!)!.click();
    await flush();
    expect(exportMock.mock.calls[1][1]).toEqual({ fileName: "员工花名册" });

    btnOf(document.getElementById("bar3")!)!.click();
    await flush();
    expect(exportMock.mock.calls[2][1]).toEqual({ fileName: "全局默认" });
  });

  it("祖先容器带 no-excel-export 时整屏不注入；属性动态切换时按钮跟随显隐", async () => {
    document.body.innerHTML = `
      <div id="page" ${EXCEL_BUTTON_OPT_OUT_ATTR}>
        <ce-table-bar id="a" target="#t"></ce-table-bar>
      </div>`;
    install();
    const bar = document.getElementById("a")!;
    const page = document.getElementById("page")!;

    expect(btnOf(bar)).toBeNull();

    page.removeAttribute(EXCEL_BUTTON_OPT_OUT_ATTR);
    await flush();
    expect(btnOf(bar)).toBeTruthy();

    page.setAttribute(EXCEL_BUTTON_OPT_OUT_ATTR, "");
    await flush();
    expect(btnOf(bar)).toBeNull();

    page.removeAttribute(EXCEL_BUTTON_OPT_OUT_ATTR);
    await flush();
    expect(btnOf(bar)).toBeTruthy();
  });

  it("enabled 全局开关：关闭时不注入，setEnabled 可运行时切换显隐", async () => {
    document.body.innerHTML = `<ce-table-bar id="bar" target="#t"></ce-table-bar>`;
    const bar = document.getElementById("bar")!;

    const ctrl = install({ enabled: false });
    expect(btnOf(bar)).toBeNull();

    ctrl.setEnabled(true);
    await flush();
    expect(btnOf(bar)).toBeTruthy();

    ctrl.setEnabled(false);
    await flush();
    expect(btnOf(bar)).toBeNull();

    // 关闭期间新插入的工具条同样不注入
    document.body.insertAdjacentHTML("beforeend", `<ce-table-bar id="late" target="#t2"></ce-table-bar>`);
    await flush();
    expect(btnOf(document.getElementById("late")!)).toBeNull();

    ctrl.setEnabled(true);
    await flush();
    expect(btnOf(bar)).toBeTruthy();
    expect(btnOf(document.getElementById("late")!)).toBeTruthy();
  });

  it("导出抛错时恢复按钮状态并回调 onError", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const onError = vi.fn();
    const boom = new Error("boom");
    exportMock.mockImplementationOnce(async () => {
      throw boom;
    });

    document.body.innerHTML = `<ce-table-bar id="bar" target="#t"></ce-table-bar>`;
    const bar = document.getElementById("bar") as HTMLElement & { tableRef?: TableLike };
    bar.tableRef = stubTable();
    install({ onError });

    const btn = btnOf(bar)!;
    btn.click();
    await flush();
    expect(onError).toHaveBeenCalledWith(boom, { bar, table: bar.tableRef });
    expect(btn.hasAttribute("disabled")).toBe(false);
    expect(btn.hasAttribute("loading")).toBe(false);
    error.mockRestore();
  });

  it("安装后才 attachShadow 并异步渲染出 ce-table-bar 时也能自动注入，dispose 时还原 attachShadow", async () => {
    class LateHost extends HTMLElement {
      connectedCallback() {
        const sr = this.attachShadow({ mode: "open" });
        setTimeout(() => {
          const bar = document.createElement("ce-table-bar");
          bar.setAttribute("target", "#lt");
          sr.appendChild(bar);
        }, 0);
      }
    }
    if (!customElements.get("late-host")) customElements.define("late-host", LateHost);

    const nativeAttach = Element.prototype.attachShadow;
    const ctrl = install();
    expect(Element.prototype.attachShadow).not.toBe(nativeAttach);

    const host = document.createElement("late-host") as HTMLElement;
    document.body.appendChild(host);
    await flush();
    await flush();

    const bar = host.shadowRoot!.querySelector("ce-table-bar") as HTMLElement;
    expect(bar).toBeTruthy();
    expect(btnOf(bar)).toBeTruthy();

    ctrl.dispose();
    expect(Element.prototype.attachShadow).toBe(nativeAttach);
  });

  it("dispose 移除已注入按钮并停止监听；重复安装时旧按钮被替换为一个", async () => {
    document.body.innerHTML = `<ce-table-bar id="bar" target="#t"></ce-table-bar>`;
    const bar = document.getElementById("bar")!;
    const first = install();
    expect(btnOf(bar)).toBeTruthy();

    const second = install();
    expect(bar.querySelectorAll(`.${EXCEL_BUTTON_CLASS}`).length).toBe(1);
    expect(first.buttons.size).toBe(0);
    expect(second.buttons.size).toBe(1);

    second.dispose();
    expect(btnOf(bar)).toBeNull();

    document.body.insertAdjacentHTML("beforeend", `<ce-table-bar id="after" target="#t"></ce-table-bar>`);
    await flush();
    expect(btnOf(document.getElementById("after")!)).toBeNull();
  });
});
