import { QueryClient } from "@tanstack/react-query";
import { describe, expect, test } from "vitest";
import {
  applyStockEvents, keyIsForStore, latestByProduct, markStockQueriesStale, parseStockEvent, restockedOutsideList,
} from "./stockRealtime";

const STORE = 3;
const topKey = ["products", "light", "top", { active: true, in_stock: true, store_id: STORE }];
const event = (product_id: number, exhibicion: number, bodega = 0, store_id = STORE) =>
  ({ product_id, store_id, exhibicion, bodega });
const light = (id: number, stock_total: number, stock_bodega = 0) => ({ id, name: `P${id}`, stock_total, stock_bodega });

describe("parseStockEvent", () => {
  test("acepta el mensaje del trigger (los números pueden llegar como texto)", () => {
    expect(parseStockEvent({ product_id: 7, store_id: "3", exhibicion: "0", bodega: 2 }))
      .toEqual({ product_id: 7, store_id: 3, exhibicion: 0, bodega: 2 });
  });

  test("rechaza mensajes incompletos o que no son un objeto", () => {
    expect(parseStockEvent(null)).toBeNull();
    expect(parseStockEvent("hola")).toBeNull();
    expect(parseStockEvent({ product_id: 7, store_id: 3 })).toBeNull();
    expect(parseStockEvent({ product_id: 0, store_id: 3, exhibicion: 1 })).toBeNull();
  });
});

describe("latestByProduct", () => {
  test("gana el último aviso de cada producto y se descartan otras tiendas", () => {
    const latest = latestByProduct([event(1, 5), event(1, 2), event(2, 9, 0, 99)], STORE);

    expect(latest.get(1)?.exhibicion).toBe(2);
    expect(latest.has(2)).toBe(false);
  });
});

describe("keyIsForStore", () => {
  test("reconoce la tienda como objeto o como valor suelto", () => {
    expect(keyIsForStore(topKey, STORE)).toBe(true);
    expect(keyIsForStore(["products", "light", "search", "cable", STORE], STORE)).toBe(true);
    expect(keyIsForStore(["products", "light", "search", "cable", 4], STORE)).toBe(false);
    expect(keyIsForStore(["products", "list", {}], STORE)).toBe(false);
  });
});

describe("applyStockEvents", () => {
  test("la lista de Caja queda con el stock del aviso sin volver a consultar", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(topKey, { data: [light(1, 5, 1), light(2, 3)] });

    const result = applyStockEvents(queryClient, STORE, [event(1, 0, 4)]);

    const data = queryClient.getQueryData<{ data: Array<ReturnType<typeof light>> }>(topKey)!.data;
    expect(data[0]).toMatchObject({ stock_total: 0, stock_bodega: 4 });
    expect(data[1]).toEqual(light(2, 3));
    expect(result.patched).toBe(1);
    expect([...result.inCajaList]).toEqual([1]);
  });

  test("un paquete se recalcula con el aviso de una de sus piezas (paquetes virtuales)", () => {
    const queryClient = new QueryClient();
    const bundle = {
      id: 100, name: "Paquete", product_type: "bundle", stock_total: 3, stock_bodega: 0,
      bundle_components: [
        { product_id: 1, name: "Goku", quantity: 1, stock: 10 },
        { product_id: 2, name: "Vegeta", quantity: 2, stock: 6 },
      ],
    };
    queryClient.setQueryData(topKey, { data: [bundle, light(2, 6)] });

    applyStockEvents(queryClient, STORE, [event(2, 3)]);

    const data = queryClient.getQueryData<{ data: Array<Record<string, unknown>> }>(topKey)!.data;
    expect(data[0]).toMatchObject({
      stock_total: 1,
      bundle_components: [expect.objectContaining({ stock: 10 }), expect.objectContaining({ stock: 3 })],
    });
    expect(data[1]).toMatchObject({ stock_total: 3 });
  });

  test("no toca la lista de otra tienda", () => {
    const queryClient = new QueryClient();
    const otherKey = ["products", "light", "top", { store_id: 4 }];
    const cached = { data: [light(1, 5)] };
    queryClient.setQueryData(otherKey, cached);

    applyStockEvents(queryClient, STORE, [event(1, 0)]);

    expect(queryClient.getQueryData(otherKey)).toBe(cached);
  });

  test("las consultas no ligeras solo se marcan como viejas", () => {
    const queryClient = new QueryClient();
    const listKey = ["products", "list", { page: 1 }];
    const cached = { data: [{ id: 1, stock_total: 8 }] };
    queryClient.setQueryData(listKey, cached);
    queryClient.setQueryData(topKey, { data: [light(1, 5)] });

    applyStockEvents(queryClient, STORE, [event(1, 0)]);

    expect(queryClient.getQueryData(listKey)).toBe(cached);
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(topKey)?.isInvalidated).toBe(false);
  });

  test("un aviso que no cambia nada no reescribe el caché", () => {
    const queryClient = new QueryClient();
    const cached = { data: [light(1, 5, 2)] };
    queryClient.setQueryData(topKey, cached);

    const result = applyStockEvents(queryClient, STORE, [event(1, 5, 2)]);

    expect(queryClient.getQueryData(topKey)).toBe(cached);
    expect(result.patched).toBe(0);
    expect([...result.inCajaList]).toEqual([1]);
  });
});

describe("markStockQueriesStale", () => {
  test("marca Productos, Tomos y Existencias; lo ligero de la tienda no (ya se parcha)", () => {
    const queryClient = new QueryClient();
    const keys = {
      productos: ["products", "list", { page: 1 }],
      tomos: ["mangas", "page", { page: 1 }],
      existencias: ["inventory", "products-stock", { page: 1 }],
      ventas: ["sales", "list", {}],
    };
    Object.values(keys).forEach(key => queryClient.setQueryData(key, { data: [] }));
    queryClient.setQueryData(topKey, { data: [light(1, 5)] });

    markStockQueriesStale(queryClient, STORE);

    expect(queryClient.getQueryState(keys.productos)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(keys.tomos)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(keys.existencias)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(keys.ventas)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(topKey)?.isInvalidated).toBe(false);
  });
});

describe("restockedOutsideList", () => {
  test("solo lo que volvió a tener stock y no estaba en la lista", () => {
    const events = [event(1, 0), event(2, 4), event(3, 6)];

    expect(restockedOutsideList(events, STORE, new Set([3]))).toEqual([2]);
  });
});
