// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/excel", () => ({ exportTableExcel: vi.fn(async () => {}) }));
vi.mock("compelem-ui/icons/ExportFile", () => ({ ExportFile: () => ({ strings: ["<svg></svg>"] }) }));

describe("excel/auto 副作用入口", () => {
  it("导入即给页面上已有的 ce-table-bar 注入按钮，后续动态插入的也会补上", async () => {
    document.body.innerHTML = `<ce-table-bar id="bar" target="#t" size="md"></ce-table-bar>`;
    await import("../src/excel-auto");

    expect(document.querySelector("#bar .ce-table-excel-export")).toBeTruthy();

    document.body.insertAdjacentHTML("beforeend", `<ce-table-bar id="late" target="#t2"></ce-table-bar>`);
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect(document.querySelector("#late .ce-table-excel-export")).toBeTruthy();
  });
});
