import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { createSheet, SKY } from "./excelSheet";
import { cardTable, drawPresales, drawProductTable, isCashLike, methodTable } from "./excelTopTables";
import type { GroupedProduct, PresaleRow } from "./reportTypes";

// Renglón en azul cielo = producto SIN costo capturado (Ruben, pedido de Pier 2026-12-21).
// No debe pintar todo el Excel de quien no ve costos, ni los regalos (costo 0 a propósito).
const group = (over: Partial<GroupedProduct> = {}): GroupedProduct => ({
  id: 1, name: "Figura", sku: "F", sales_count: 1, total_quantity: 1, total_revenue: 100,
  payment_breakdown: { Efectivo: { qty: 1, revenue: 100 }, Tarjeta: { qty: 1, revenue: 100 } },
  price_breakdown: {}, total_cost: 0, total_profit: 100, ...over,
});
const presale = (over: Partial<PresaleRow> = {}): PresaleRow => ({
  productId: 9, name: "ETB (Liquidada)", entregado: true, qty: 1,
  apartado: 400, deuda: 0, pactado: 400, costoReal: 0, costoNeto: 0, utilidad: 400, ...over,
});
const isSky = (ws: ExcelJS.Worksheet, r: number, c: number): boolean => {
  const f = ws.getCell(r, c).fill;
  return f?.type === "pattern" && f.fgColor?.argb === `FF${SKY}`;
};
const ROW = 6;
const newSheet = () => {
  const ws = new ExcelJS.Workbook().addWorksheet("t");
  return { ws, sh: createSheet(ws) };
};
const TABLES = {
  efectivo: (ve: boolean) => methodTable(1, isCashLike, "Efectivo", "TOTAL", ve),
  tarjeta: (ve: boolean) => cardTable(1, ve, 0.16),
};

describe.each(Object.entries(TABLES))("Excel — renglón sin costo en azul (%s)", (_name, table) => {
  const painted = (g: GroupedProduct, canViewCost: boolean): boolean => {
    const { ws, sh } = newSheet();
    drawProductTable(sh, table(canViewCost), [g], false, ROW);
    return isSky(ws, ROW, 1) && isSky(ws, ROW, 2);
  };

  it("marca el producto sin costo a quien ve costos", () => expect(painted(group(), true)).toBe(true));
  it("no marca el que sí tiene costo", () => expect(painted(group({ total_cost: 60 }), true)).toBe(false));
  it("no marca nada a quien NO ve costos", () => expect(painted(group(), false)).toBe(false));
  it("no marca un regalo", () => expect(painted(group({ name: "Figura (Regalo)", is_gift: true }), true)).toBe(false));
});

describe("Excel — preventas sin costo en azul", () => {
  const painted = (p: PresaleRow, canViewCost: boolean): boolean => {
    const { ws, sh } = newSheet();
    drawPresales(sh, [p], 1, canViewCost, 4);
    return isSky(ws, ROW, 1);
  };

  it("marca la liquidada sin costo a quien ve costos", () => expect(painted(presale(), true)).toBe(true));
  it("no marca nada a quien NO ve costos", () => expect(painted(presale(), false)).toBe(false));
  it("no marca si tiene costo real y el anticipo ya lo cubrió", () =>
    expect(painted(presale({ costoReal: 200, costoNeto: 0 }), true)).toBe(false));
});
