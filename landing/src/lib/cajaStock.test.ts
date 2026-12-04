import { describe, expect, test } from "vitest";
import { applyFreshStock, buildStockIndex, syncCartStock } from "./cajaStock";

const details = (tienda: number, bodega = 0) => ({ tienda, bodega, preventa: 0, dañado: 0 });
const product = (id: string, tienda: number) => ({ id, name: `P${id}`, stock: tienda, stock_details: details(tienda) });

describe("buildStockIndex", () => {
  test("gana la consulta más nueva aunque venga primero en la lista", () => {
    const index = buildStockIndex([
      { updatedAt: 200, items: [{ id: 1, stock_total: 0 }] },
      { updatedAt: 100, items: [{ id: 1, stock_total: 5 }] },
    ]);

    expect(index.get("1")).toEqual({ tienda: 0, bodega: 0 });
  });

  test("ignora respuestas sin existencias", () => {
    const index = buildStockIndex([{ updatedAt: 1, items: [{ id: 1 }, { id: 2, stock_total: 3, stock_bodega: 4 }] }]);

    expect(index.has("1")).toBe(false);
    expect(index.get("2")).toEqual({ tienda: 3, bodega: 4 });
  });
});

describe("applyFreshStock", () => {
  test("el producto que otra caja agotó queda en 0 en la lista", () => {
    const pool = [product("1", 5), product("2", 3)];
    const index = buildStockIndex([{ updatedAt: 1, items: [{ id: 1, stock_total: 0 }] }]);

    const next = applyFreshStock(pool, index);

    expect(next[0]!.stock_details.tienda).toBe(0);
    expect(next[0]!.stock).toBe(0);
    expect(next[1]).toBe(pool[1]);
  });

  test("devuelve la misma lista si nada cambió", () => {
    const pool = [product("1", 5)];
    const index = buildStockIndex([{ updatedAt: 1, items: [{ id: 1, stock_total: 5 }] }]);

    expect(applyFreshStock(pool, index)).toBe(pool);
  });
});

describe("syncCartStock", () => {
  const mesa = (lines: Array<{ lineId: string; quantity: number; product: ReturnType<typeof product>; isFromPreSale?: boolean }>) =>
    ({ id: "m1", items: lines });

  test("avisa de la línea que ya no alcanza y actualiza su stock", () => {
    const mesas = [mesa([{ lineId: "l1", quantity: 2, product: product("1", 5) }])];
    const index = buildStockIndex([{ updatedAt: 1, items: [{ id: 1, stock_total: 1 }] }]);

    const result = syncCartStock(mesas, index);

    expect(result.changed).toBe(true);
    expect(result.mesas[0]!.items[0]!.product.stock_details.tienda).toBe(1);
    expect(result.short).toEqual([{ lineId: "l1", productName: "P1", available: 1, quantity: 2 }]);
  });

  test("si el stock sigue alcanzando actualiza sin avisar", () => {
    const mesas = [mesa([{ lineId: "l1", quantity: 1, product: product("1", 5) }])];
    const index = buildStockIndex([{ updatedAt: 1, items: [{ id: 1, stock_total: 3 }] }]);

    const result = syncCartStock(mesas, index);

    expect(result.changed).toBe(true);
    expect(result.short).toEqual([]);
  });

  test("no toca preventas ni repite el aviso sin cambio de stock", () => {
    const mesas = [mesa([
      { lineId: "l1", quantity: 9, product: product("1", 0) },
      { lineId: "l2", quantity: 1, product: product("2", 5), isFromPreSale: true },
    ])];
    const index = buildStockIndex([{ updatedAt: 1, items: [{ id: 1, stock_total: 0 }, { id: 2, stock_total: 0 }] }]);

    const result = syncCartStock(mesas, index);

    expect(result.changed).toBe(false);
    expect(result.mesas).toBe(mesas);
    expect(result.short).toEqual([]);
  });
});
