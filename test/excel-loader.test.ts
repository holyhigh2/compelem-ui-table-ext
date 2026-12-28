import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("exceljs", () => ({ default: undefined, Workbook: undefined }));

import { exportTableExcel } from "../src/excel";
import type { TableLike } from "../src/table-api";

function stubTable(): TableLike {
  const cols = [{ prop: "name", label: "名称", width: 140 }];
  return {
    getRenderColumns: () => cols,
    getColumn: (prop) => cols.find((c) => c.prop === prop),
    getColumnPath: (prop) => {
      const col = cols.find((c) => c.prop === prop);
      return col ? [col] : [];
    },
    getColumnStats: () => null,
    getData: () => [{ name: "甲" }],
    getSpanData: () => ({}),
    getNotes: () => [],
    showFooter: false,
    headerHeight: 40,
    vRowHeight: 30,
    rowHeight: 24
  };
}

describe("exceljs 加载回退", () => {
  afterEach(() => {
    delete (globalThis as any).ExcelJS;
  });

  it("模块命名空间无导出时回退到 globalThis.ExcelJS", async () => {
    const actual: any = await vi.importActual("exceljs");
    const ExcelJS = actual.default ?? actual;
    (globalThis as any).ExcelJS = ExcelJS;

    let captured: ArrayBuffer | null = null;
    await exportTableExcel(stubTable(), {
      fileName: "库存明细",
      save: (buffer) => {
        captured = buffer;
      }
    });

    expect(captured).toBeTruthy();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(captured as any);
    expect(wb.getWorksheet("Sheet1")!.getCell(1, 1).value).toBe("名称");
  });

  it("没有可用导出时给出明确报错", async () => {
    await expect(exportTableExcel(stubTable())).rejects.toThrow(/未导出 Workbook/);
  });
});
