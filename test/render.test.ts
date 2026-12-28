import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { exportTableExcel } from "../src/index";
import { buildExcelModel } from "../src/model";
import type { TableLike } from "../src/table-api";

/**
 * 端到端往返：`exportTableExcel(table, { save })` → 真实 xlsx buffer → exceljs 读回。
 * 断言值 / 加粗 / 数字格式 / 合并 / 公式 / 批注 / 行高列宽。
 */

function stubTable(): TableLike {
  const cols = [
    { prop: "name", label: "名称", width: 140, align: "left", headerAlign: "center", dataType: "text" },
    { prop: "amount", label: "金额", width: 90, align: "right", headerAlign: "center", dataType: "number", pattern: "#,##0.00" }
  ];
  return {
    getRenderColumns: () => cols,
    getColumn: (prop) => cols.find((c) => c.prop === prop),
    getColumnPath: (prop) => {
      const col = cols.find((c) => c.prop === prop);
      return col ? [col] : [];
    },
    getColumnStats: (prop) =>
      prop === "amount" ? { label: "合计", metric: "sum", fn: "sum", value: 30 } : null,
    getData: () => [{ name: "甲", amount: "1234.5" }],
    getSpanData: () => ({}),
    getNotes: () => [[0, "name", "先款后货"]],
    showFooter: true,
    headerHeight: 40,
    vRowHeight: 30,
    rowHeight: 24
  };
}

async function roundTrip(): Promise<ExcelJS.Worksheet> {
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
  return wb.getWorksheet("Sheet1")!;
}

describe("exportTableExcel", () => {
  it("值 / 表头加粗 / 数字类型 / 行高列宽往返一致", async () => {
    const ws = await roundTrip();

    expect(ws.getCell(1, 1).value).toBe("名称");
    expect(ws.getCell(2, 1).value).toBe("甲");
    // 数字列按值本身判定，字符串 "1234.5" 被转成真数字并套格式
    expect(ws.getCell(2, 2).value).toBe(1234.5);
    expect(ws.getCell(2, 2).numFmt).toBe("#,##0.00;-#,##0.00;0;");
    expect(ws.getRow(1).getCell(1).font?.bold).toBe(true);
    // px → Excel 单位：列宽 px/7，行高 40px → 30pt（96dpi）
    expect(ws.getColumn(1).width).toBeCloseTo(20, 5);
    expect(ws.getRow(1).height).toBeCloseTo(30, 5);
    expect(ws.getCell(2, 1).note).toBeTruthy();
  });

  it("统计区写成公式，取值行带上边框", async () => {
    const model = buildExcelModel(stubTable());
    const ws = await roundTrip();

    // ws 行号（1 基）= 表头 1 + 数据 1 + 空行 1 + 1
    const labelRow = model.headerRowCount + model.dataRowCount + 2;
    expect(ws.getCell(labelRow, 2).value).toMatchObject({ formula: "SUM(B2:B2)" });
    expect(ws.getCell(labelRow + 1, 2).value).toBe("合计");
    expect(ws.getCell(labelRow + 1, 2).border?.top?.style).toBe("thin");
  });

  it("没有 document 又没传 save 时给出明确报错", async () => {
    await expect(exportTableExcel(stubTable())).rejects.toThrow(/没有 document/);
  });
});
