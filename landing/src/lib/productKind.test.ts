import { describe, expect, it } from "vitest";
import { isMangaBundle, isTomoLine, normalizeBundleKind } from "./productKind";

describe("isTomoLine", () => {
  it("un tomo va en Manga Nacional", () => {
    expect(isTomoLine({ product_type: "manga" })).toBe(true);
  });

  it("un paquete de tomos también", () => {
    expect(isTomoLine({ product_type: "bundle", bundle_kind: "manga" })).toBe(true);
    expect(isMangaBundle({ product_type: "bundle", bundle_kind: "manga" })).toBe(true);
  });

  it("un paquete de productos o uno viejo sin tipo se queda con productos", () => {
    expect(isTomoLine({ product_type: "bundle", bundle_kind: "product" })).toBe(false);
    expect(isTomoLine({ product_type: "bundle", bundle_kind: null })).toBe(false);
    expect(isTomoLine({ product_type: "bundle" })).toBe(false);
  });

  it("productos y líneas sin tipo no son tomos", () => {
    expect(isTomoLine({ product_type: "product" })).toBe(false);
    expect(isTomoLine({})).toBe(false);
    // bundle_kind suelto sin ser paquete no cuenta
    expect(isTomoLine({ product_type: "product", bundle_kind: "manga" })).toBe(false);
  });
});

describe("normalizeBundleKind", () => {
  it("solo 'manga' es paquete de tomos", () => {
    expect(normalizeBundleKind("manga")).toBe("manga");
    expect(normalizeBundleKind("product")).toBe("product");
    expect(normalizeBundleKind(null)).toBe("product");
    expect(normalizeBundleKind(undefined)).toBe("product");
  });
});
