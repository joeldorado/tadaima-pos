import { describe, expect, it } from "vitest";
import { hasKnownPieces, missingPieceName, pieceShortage, pieceShortageMessage } from "./bundleCartStock";

// Paquete: 1 Goku + 2 Vegeta. Hay 10 Goku y 5 Vegeta en Exhibición.
const bundle = {
  id: "100",
  name: "Paquete Saiyajin",
  product_type: "bundle",
  bundle_components: [
    { product_id: 1, name: "Goku", quantity: 1, stock: 10 },
    { product_id: 2, name: "Vegeta", quantity: 2, stock: 5 },
  ],
};
const vegeta = { id: "2", name: "Vegeta", product_type: "product", stock_details: { tienda: 5 } };
const goku = { id: "1", name: "Goku", product_type: "product", stock_details: { tienda: 10 } };

const mesa = (id: string, items: Array<{ product: typeof bundle | typeof vegeta; quantity: number; isFromPreSale?: boolean }>) => ({ id, items });

describe("pieceShortage", () => {
  it("un paquete alcanza mientras sus piezas alcancen", () => {
    expect(pieceShortage([mesa("m1", [])], "m1", bundle, 2)).toBeNull();
    expect(pieceShortage([mesa("m1", [])], "m1", bundle, 3)).toEqual({
      pieceId: "2", pieceName: "Vegeta", stock: 5, needed: 6,
    });
  });

  it("la pieza suelta y la del paquete suman", () => {
    const mesas = [mesa("m1", [{ product: vegeta, quantity: 2 }])];
    expect(pieceShortage(mesas, "m1", bundle, 1)).toBeNull(); // 2 + 2 = 4
    expect(pieceShortage(mesas, "m1", bundle, 2)?.needed).toBe(6);
  });

  it("agregar la pieza suelta revisa lo que ya piden los paquetes", () => {
    const mesas = [mesa("m1", [{ product: bundle, quantity: 2 }])];
    expect(pieceShortage(mesas, "m1", vegeta, 1)).toBeNull(); // 2×2 + 1 = 5
    expect(pieceShortage(mesas, "m1", vegeta, 2)).toEqual({ pieceId: "2", pieceName: "Vegeta", stock: 5, needed: 6 });
  });

  it("cuenta las otras mesas y no la preventa", () => {
    const mesas = [
      mesa("m1", []),
      mesa("m2", [{ product: bundle, quantity: 2 }]),
      mesa("m3", [{ product: vegeta, quantity: 9, isFromPreSale: true }]),
    ];
    expect(pieceShortage(mesas, "m1", vegeta, 1)).toBeNull();
    expect(pieceShortage(mesas, "m1", vegeta, 2)?.pieceName).toBe("Vegeta");
  });

  it("la cantidad nueva reemplaza la que ya tenía la línea en esa mesa", () => {
    const mesas = [mesa("m1", [{ product: bundle, quantity: 2 }])];
    expect(pieceShortage(mesas, "m1", bundle, 2)).toBeNull();
  });

  it("un producto que no está en ningún paquete no se revisa aquí", () => {
    expect(pieceShortage([mesa("m1", [])], "m1", goku, 50)?.needed).toBe(50);
    const otro = { id: "9", name: "Otro", product_type: "product" };
    expect(pieceShortage([mesa("m1", [])], "m1", otro, 50)).toBeNull();
  });

  it("paquete sin piezas conocidas (sin tienda) no estorba", () => {
    const sinPiezas = { id: "100", name: "Paquete", product_type: "bundle" };
    expect(pieceShortage([mesa("m1", [])], "m1", sinPiezas, 99)).toBeNull();
  });
});

describe("pieceShortageMessage", () => {
  it("dice qué pieza falta y cuánto hay", () => {
    expect(pieceShortageMessage({ pieceId: "2", pieceName: "Vegeta", stock: 5, needed: 6 }))
      .toBe("Falta «Vegeta»: hay 5 en Exhibición y la venta pide 6 (sueltas y en paquetes).");
  });
});

describe("missingPieceName / hasKnownPieces", () => {
  it("nombra la primera pieza que no alcanza para un paquete", () => {
    expect(missingPieceName(bundle)).toBeNull();
    const agotado = { ...bundle, bundle_components: [bundle.bundle_components[0]!, { ...bundle.bundle_components[1]!, stock: 1 }] };
    expect(missingPieceName(agotado)).toBe("Vegeta");
    expect(missingPieceName(vegeta)).toBeNull();
  });

  it("solo los paquetes con piezas conocidas", () => {
    expect(hasKnownPieces(bundle)).toBe(true);
    expect(hasKnownPieces({ product_type: "bundle" })).toBe(false);
    expect(hasKnownPieces(vegeta)).toBe(false);
  });
});
