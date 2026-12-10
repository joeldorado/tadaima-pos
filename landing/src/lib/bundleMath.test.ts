import { describe, expect, it } from "vitest";
import type { BundleStoreAvailability } from "@tadaima/api";
import {
  LOW_SELLABLE, availabilityFor, availabilityTone, limitingComponents, maxSellable, missingPieces,
  priceSum, savingsPct, sellableSummary, totalPieces,
} from "./bundleMath";

// Paquete de ejemplo: 2 Goku + 1 Vegeta.
const LINES = [
  { productId: 1, quantity: 2 },
  { productId: 2, quantity: 1 },
];

const stock = (entries: Array<[number, number]>) => new Map<number, number>(entries);

const store = (over: Partial<BundleStoreAvailability>): BundleStoreAvailability => ({
  store_id: 1, store_name: "Macro", has_bodega: true, sellable: 0, stock_exhibicion: 0, stock_bodega: 0,
  max_buildable: 0, components: [], ...over,
});

describe("maxSellable", () => {
  it("es el mínimo de floor(stock / piezas) entre componentes", () => {
    // 10 Goku → 5 paquetes; 3 Vegeta → 3 paquetes → gana el 3.
    expect(maxSellable(LINES, stock([[1, 10], [2, 3]]))).toBe(3);
    expect(maxSellable(LINES, stock([[1, 5], [2, 9]]))).toBe(2);
  });

  it("0 sin componentes, sin stock o con cantidad inválida", () => {
    expect(maxSellable([], stock([[1, 10]]))).toBe(0);
    expect(maxSellable(LINES, stock([]))).toBe(0);
    expect(maxSellable(LINES, stock([[1, 10]]))).toBe(0);
    expect(maxSellable([{ productId: 1, quantity: 0 }], stock([[1, 10]]))).toBe(0);
    expect(maxSellable([{ productId: 1, quantity: -1 }], stock([[1, 10]]))).toBe(0);
  });

  it("el stock negativo cuenta como 0", () => {
    expect(maxSellable(LINES, stock([[1, -4], [2, 3]]))).toBe(0);
  });
});

describe("limitingComponents", () => {
  it("devuelve los que topan el máximo (puede ser más de uno)", () => {
    expect(limitingComponents(LINES, stock([[1, 10], [2, 3]]))).toEqual([2]);
    expect(limitingComponents(LINES, stock([[1, 6], [2, 3]]))).toEqual([1, 2]);
  });

  it("sin stock todos limitan; sin componentes nadie", () => {
    expect(limitingComponents(LINES, stock([]))).toEqual([1, 2]);
    expect(limitingComponents([], stock([]))).toEqual([]);
  });
});

describe("priceSum y savingsPct", () => {
  it("suma precio × piezas, 2 decimales; sin precio cuenta $0", () => {
    expect(priceSum(LINES, new Map([[1, 250], [2, 300]]))).toBe(800);
    expect(priceSum(LINES, new Map([[1, 10.005]]))).toBe(20.01);
    expect(priceSum([], new Map())).toBe(0);
  });

  it("ahorro redondeado; null sin referencia; negativo si el paquete sale más caro", () => {
    expect(savingsPct(450, 500)).toBe(10);
    expect(savingsPct(333, 500)).toBe(33);
    expect(savingsPct(450, 0)).toBeNull();
    expect(savingsPct(600, 500)).toBe(-20);
  });
});

describe("availabilityTone", () => {
  it("rojo en 0, ámbar hasta LOW_SELLABLE, verde después", () => {
    expect(availabilityTone(0)).toBe("red");
    expect(availabilityTone(-1)).toBe("red");
    expect(availabilityTone(1)).toBe("amber");
    expect(availabilityTone(LOW_SELLABLE)).toBe("amber");
    expect(availabilityTone(LOW_SELLABLE + 1)).toBe("green");
  });
});

describe("availabilityFor", () => {
  const bundle = { availability: [store({ store_id: 1, sellable: 3 }), store({ store_id: 4, store_name: "Centro", sellable: 1 })] };

  it("encuentra la tienda por id", () => {
    expect(availabilityFor(bundle, 4)?.sellable).toBe(1);
  });

  it("null sin tienda elegida o si la tienda no tiene inventario del paquete", () => {
    expect(availabilityFor(bundle, null)).toBeNull();
    expect(availabilityFor(bundle, 99)).toBeNull();
  });
});

describe("sellableSummary", () => {
  it("una línea con la primera tienda explicada y las demás cortas", () => {
    const summary = sellableSummary([
      store({ store_name: "Macro", sellable: 3 }),
      store({ store_id: 4, store_name: "Centro", sellable: 1 }),
    ]);
    expect(summary).toBe("Macro: se pueden vender 3 · Centro: 1");
  });

  it("texto fijo sin tiendas", () => {
    expect(sellableSummary([])).toBe("Sin tiendas");
  });
});

describe("missingPieces", () => {
  const piece = (over: Record<string, unknown>) => ({
    product_id: 1, name: "Goku", sku: "G", quantity: 1, stock_exhibicion: 0, stock_bodega: 0,
    max_from_exhibicion: 0, max_from_combined: 0, limiting: false, ...over,
  });

  it("dice qué pieza falta y cuánto hay en bodega", () => {
    const row = store({
      sellable: 0,
      components: [
        piece({ product_id: 1, name: "Goku", quantity: 1, stock_exhibicion: 4, max_from_exhibicion: 4 }),
        piece({ product_id: 2, name: "Vegeta", quantity: 2, stock_exhibicion: 1, stock_bodega: 3, limiting: true }),
      ],
    });
    expect(missingPieces(row)).toEqual(["Falta «Vegeta»: hay 1 de 2, 3 en bodega"]);
  });

  it("con stock para vender, habla del siguiente paquete", () => {
    const row = store({
      sellable: 2,
      components: [piece({ name: "Goku", quantity: 1, stock_exhibicion: 2, max_from_exhibicion: 2, limiting: true })],
    });
    expect(missingPieces(row)).toEqual(["Falta «Goku»: hay 2 de 3"]);
  });
});

describe("totalPieces", () => {
  it("suma las piezas por paquete ignorando cantidades inválidas", () => {
    expect(totalPieces(LINES)).toBe(3);
    expect(totalPieces([{ productId: 1, quantity: -2 }, { productId: 2, quantity: 1 }])).toBe(1);
    expect(totalPieces([])).toBe(0);
  });
});
