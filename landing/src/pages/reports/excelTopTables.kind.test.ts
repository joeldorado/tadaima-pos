import { describe, expect, it } from "vitest";
import { displayName, isManga } from "./excelTopTables";
import type { GroupedProduct } from "./reportTypes";

const row = (over: Partial<GroupedProduct>): GroupedProduct => ({
  id: 1, name: "Paquete Frieren 1-2", sku: "PAQT-0001", sales_count: 1, total_quantity: 1, total_revenue: 300,
  payment_breakdown: {}, price_breakdown: {}, total_cost: 140, total_profit: 160, ...over,
});

describe("Excel/PDF: paquetes de tomos (2026-11-30)", () => {
  it("un paquete de tomos va en Manga Nacional; uno de productos no", () => {
    expect(isManga(row({ product_type: "bundle", bundle_kind: "manga" }))).toBe(true);
    expect(isManga(row({ product_type: "bundle", bundle_kind: "product", sku: "PAQ-0001" }))).toBe(false);
    expect(isManga(row({ product_type: "manga", sku: "T-1" }))).toBe(true);
  });

  it("un paquete lleva su SKU junto al nombre; un producto no", () => {
    expect(displayName(row({ product_type: "bundle", bundle_kind: "manga" }))).toBe("Paquete Frieren 1-2 (PAQT-0001)");
    expect(displayName(row({ product_type: "product", name: "Funko", sku: "F-1" }))).toBe("Funko");
    expect(displayName(row({ product_type: "bundle", bundle_kind: "manga", show_cost_tag: true, cost_tag: 140 })))
      .toBe("Paquete Frieren 1-2 (PAQT-0001) · Costo $140");
  });
});
