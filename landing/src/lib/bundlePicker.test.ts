import { describe, expect, it } from "vitest";
import type { ProductLight } from "@tadaima/api";
import { filterPickerPool, isPickable, kindCopy, pickerDisplayName, visibleStock, wrongKindMessage } from "./bundlePicker";

const base: ProductLight = {
  id: 1, name: "Figura Goku", sku: "FIG-1", barcode: null, active: true, category_id: 10, category_ids: [10],
  prices: { price_1: 100, price_2: null, price_3: null, price_4: null, price_5: null },
  image: null, allow_cash: true, allow_card: true, stock_total: 5, stock_bodega: 2, product_type: "product",
};
const p = (over: Partial<ProductLight>): ProductLight => ({ ...base, ...over });

describe("visibleStock", () => {
  it("con tienda suma Exhibición y Bodega", () => {
    expect(visibleStock(p({ stock_total: 5, stock_bodega: 2 }), true)).toEqual({ exh: 5, bod: 2, total: 7, assigned: true });
  });
  it("sin tienda solo cuenta el total global y nunca negativo", () => {
    expect(visibleStock(p({ stock_total: -3, stock_bodega: 9 }), false)).toEqual({ exh: 0, bod: 0, total: 0, assigned: true });
  });
  it("marca no asignado", () => {
    expect(visibleStock(p({ is_assigned: false, stock_total: 0 }), true).assigned).toBe(false);
  });
});

describe("isPickable", () => {
  it("excluye paquetes e inactivos", () => {
    expect(isPickable(p({}))).toBe(true);
    expect(isPickable(p({ product_type: "bundle" }))).toBe(false);
    expect(isPickable(p({ active: false }))).toBe(false);
  });
  it("tomos y productos no se revuelven (2026-11-30)", () => {
    expect(isPickable(p({ product_type: "manga" }))).toBe(false);
    expect(isPickable(p({ product_type: "manga" }), "product")).toBe(false);
    expect(isPickable(p({ product_type: "manga" }), "manga")).toBe(true);
    expect(isPickable(p({ product_type: "product" }), "manga")).toBe(false);
    expect(isPickable(p({ product_type: "bundle" }), "manga")).toBe(false);
    expect(isPickable(p({ product_type: "manga", active: false }), "manga")).toBe(false);
  });
});

describe("filterPickerPool", () => {
  const pool = [
    p({ id: 1, name: "Zapato", sku: "Z-1", category_ids: [1], stock_total: 0, stock_bodega: 0 }),
    p({ id: 2, name: "Álbum", sku: "A-1", category_ids: [2] }),
    p({ id: 3, name: "Bocina", sku: "B-1", category_ids: [], category_id: null }),
    p({ id: 4, name: "Paquete X", sku: "PAQ-0001", product_type: "bundle" }),
    p({ id: 5, name: "Cable", sku: "C-1", category_ids: [1], active: false }),
  ];
  it("ordena A-Z (sin acentos) y manda sin stock al final; excluye paquetes e inactivos", () => {
    expect(filterPickerPool(pool, { query: "", categoryId: null, hasStore: true }).map(x => x.name)).toEqual(["Álbum", "Bocina", "Zapato"]);
  });
  it("filtra por texto en nombre o código", () => {
    expect(filterPickerPool(pool, { query: "b-1", categoryId: null, hasStore: true }).map(x => x.id)).toEqual([3]);
    expect(filterPickerPool(pool, { query: "album", categoryId: null, hasStore: true }).map(x => x.id)).toEqual([2]);
  });
  it("un paquete de tomos solo ofrece tomos", () => {
    const conTomos = [...pool, p({ id: 6, name: "Tomo 1 Frieren", sku: "T-1", product_type: "manga" })];
    expect(filterPickerPool(conTomos, { query: "", categoryId: null, hasStore: true, kind: "manga" }).map(x => x.id)).toEqual([6]);
    expect(filterPickerPool(conTomos, { query: "", categoryId: null, hasStore: true }).map(x => x.id)).not.toContain(6);
  });
  it("filtra por categoría y por 'sin categoría'", () => {
    expect(filterPickerPool(pool, { query: "", categoryId: 1, hasStore: true }).map(x => x.id)).toEqual([1]);
    expect(filterPickerPool(pool, { query: "", categoryId: "none", hasStore: true }).map(x => x.id)).toEqual([3]);
  });
});

describe("pickerDisplayName", () => {
  it("agrega el tomo cuando existe", () => {
    expect(pickerDisplayName({ name: "Naruto", volume_number: 3 })).toBe("Naruto Vol. 3");
    expect(pickerDisplayName({ name: "Naruto", volume_number: null })).toBe("Naruto");
  });
});

describe("wrongKindMessage", () => {
  it("explica por qué un tomo no entra a un paquete de productos y al revés", () => {
    expect(wrongKindMessage(p({ name: "Tomo 1", product_type: "manga" }), "product")).toContain("es un tomo");
    expect(wrongKindMessage(p({ name: "Funko", product_type: "product" }), "manga")).toContain("no es un tomo");
  });
  it("null si el tipo está bien o si el problema es otro", () => {
    expect(wrongKindMessage(p({ product_type: "manga" }), "manga")).toBeNull();
    expect(wrongKindMessage(p({ product_type: "product" }), "product")).toBeNull();
    expect(wrongKindMessage(p({ product_type: "bundle" }), "manga")).toBeNull();
    expect(wrongKindMessage(p({ product_type: "manga", active: false }), "product")).toBeNull();
  });
  it("kindCopy cambia el sustantivo", () => {
    expect(kindCopy("manga").many).toBe("tomos");
    expect(kindCopy().one).toBe("producto");
  });
});
