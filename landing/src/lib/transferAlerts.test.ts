import { describe, expect, test } from "vitest";
import {
  incomingForStore,
  incomingHitBySave,
  incomingLine,
  receiveConfirmMessage,
  stockRaiseConfirmMessage,
  type IncomingTransferInfo,
} from "./transferAlerts";

const incoming = (over: Partial<IncomingTransferInfo> = {}): IncomingTransferInfo => ({
  transfer_id: 48,
  reference: "TRASLADO-48",
  quantity: 2,
  to_store_id: 1,
  to_store_name: "Centro",
  from_store_name: "Macro",
  ...over,
});

/** Almacenes 10 y 11 = tienda 1 (piso y bodega); 20 = tienda 2. */
const storeOf = (warehouseId: number): number | null =>
  warehouseId === 10 || warehouseId === 11 ? 1 : warehouseId === 20 ? 2 : null;

describe("incomingForStore", () => {
  test("deja solo los traslados hacia esa tienda", () => {
    const list = [incoming(), incoming({ transfer_id: 50, reference: "TRASLADO-50", to_store_id: 2 })];

    expect(incomingForStore(list, 1).map(t => t.transfer_id)).toEqual([48]);
  });

  test("sin tienda elegida regresa todos", () => {
    const list = [incoming(), incoming({ transfer_id: 50, to_store_id: 2 })];

    expect(incomingForStore(list, null)).toHaveLength(2);
  });
});

describe("incomingLine", () => {
  test("dice piezas, origen y folio", () => {
    expect(incomingLine(incoming())).toBe("TRASLADO-48: 2 piezas desde Macro");
  });

  test("una sola pieza va en singular y sin origen no lo inventa", () => {
    expect(incomingLine(incoming({ quantity: 1, from_store_name: null }))).toBe("TRASLADO-48: 1 pieza");
  });
});

describe("incomingHitBySave", () => {
  test("avisa cuando el stock sube en la tienda que espera el traslado", () => {
    const hits = incomingHitBySave([incoming()], [{ warehouseId: 10, quantity: 2, expected: 0 }], storeOf);

    expect(hits.map(t => t.transfer_id)).toEqual([48]);
  });

  test("no avisa si el stock baja", () => {
    const hits = incomingHitBySave([incoming()], [{ warehouseId: 10, quantity: 1, expected: 3 }], storeOf);

    expect(hits).toEqual([]);
  });

  test("no avisa si solo se pasó de Bodega a Piso en la misma tienda", () => {
    const edits = [
      { warehouseId: 10, quantity: 2, expected: 0 },
      { warehouseId: 11, quantity: 1, expected: 3 },
    ];

    expect(incomingHitBySave([incoming()], edits, storeOf)).toEqual([]);
  });

  test("no avisa si el stock sube en otra tienda", () => {
    const hits = incomingHitBySave([incoming()], [{ warehouseId: 20, quantity: 5, expected: 0 }], storeOf);

    expect(hits).toEqual([]);
  });

  test("ignora un almacén del que no se sabe la tienda", () => {
    const hits = incomingHitBySave([incoming()], [{ warehouseId: 99, quantity: 5, expected: 0 }], storeOf);

    expect(hits).toEqual([]);
  });

  test("sin traslados pendientes no hay nada que avisar", () => {
    expect(incomingHitBySave([], [{ warehouseId: 10, quantity: 2, expected: 0 }], storeOf)).toEqual([]);
  });
});

describe("stockRaiseConfirmMessage", () => {
  test("nombra el producto, la tienda y cada traslado", () => {
    const msg = stockRaiseConfirmMessage("Pillow Miku", [
      incoming(),
      incoming({ transfer_id: 51, reference: "TRASLADO-51", quantity: 1 }),
    ]);

    expect(msg).toContain("«Pillow Miku»");
    expect(msg).toContain("Centro");
    expect(msg).toContain("• TRASLADO-48: 2 piezas desde Macro");
    expect(msg).toContain("• TRASLADO-51: 1 pieza desde Macro");
    expect(msg).toContain("«Recibir»");
  });
});

describe("receiveConfirmMessage", () => {
  test("sin stock sumado a mano es la pregunta de siempre", () => {
    const msg = receiveConfirmMessage({ transferId: 48, destinationName: "Exhibición Centro", increases: [] });

    expect(msg).toBe("¿Ya llegó la mercancía del traslado #48?\nSe sumará al inventario de Exhibición Centro.");
  });

  test("con stock sumado a mano lista cada producto y advierte el doble conteo", () => {
    const msg = receiveConfirmMessage({
      transferId: 48,
      destinationName: "Exhibición Centro",
      increases: [{ product_name: "Pillow Miku", added: 2, transfer_quantity: 2 }],
    });

    expect(msg).toContain("¿Ya llegó la mercancía del traslado #48?");
    expect(msg).toContain("• Pillow Miku: +2 a mano (el traslado trae 2)");
    expect(msg).toContain("dos veces");
  });

  test("lista corta: después de 8 productos resume el resto", () => {
    const increases = Array.from({ length: 11 }, (_, i) => ({
      product_name: `Producto ${i + 1}`, added: 1, transfer_quantity: 1,
    }));

    const msg = receiveConfirmMessage({ transferId: 9, destinationName: "Centro", increases });

    expect(msg).toContain("• Producto 8:");
    expect(msg).not.toContain("• Producto 9:");
    expect(msg).toContain("y 3 más");
  });
});
