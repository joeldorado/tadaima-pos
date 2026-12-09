import { describe, expect, test } from "vitest";
import {
  CRASH_LOG_ACTION,
  CRASH_LOG_MAX_LENGTH,
  CRASH_REPORT_COOLDOWN_MS,
  crashHint,
  crashSignature,
  describeCrash,
  isPublicPath,
  shouldReportCrash,
} from "./crashReport";

function domError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

const TRANSLATOR_ERROR = domError(
  "NotFoundError",
  "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.",
);

describe("crashHint", () => {
  test("reconoce el choque del traductor en insertBefore", () => {
    expect(crashHint(TRANSLATOR_ERROR)).toBe("translator");
  });

  test("reconoce el choque del traductor en removeChild", () => {
    const error = domError("NotFoundError", "Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node.");

    expect(crashHint(error)).toBe("translator");
  });

  test("reconoce un módulo que no cargó por versión nueva", () => {
    const error = new TypeError("Failed to fetch dynamically imported module: https://tadaimamexico.com/assets/PrivacyPolicyPage-abc.js");

    expect(crashHint(error)).toBe("stale-version");
  });

  test("no da pista para un error cualquiera", () => {
    expect(crashHint(new ReferenceError("GIFT_COLOR is not defined"))).toBeNull();
  });

  test("no truena con algo que no es un Error", () => {
    expect(crashHint("boom")).toBeNull();
    expect(crashHint(null)).toBeNull();
  });
});

describe("isPublicPath", () => {
  test("catálogo, login y políticas son públicas", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/catalogo")).toBe(true);
    expect(isPublicPath("/catalogo/centro")).toBe(true);
    expect(isPublicPath("/tienda-online/macro")).toBe(true);
    expect(isPublicPath("/privacidad")).toBe(true);
    expect(isPublicPath("/politicas")).toBe(true);
  });

  test("las pantallas del POS no son públicas", () => {
    expect(isPublicPath("/caja")).toBe(false);
    expect(isPublicPath("/")).toBe(false);
    expect(isPublicPath("/sales")).toBe(false);
    expect(isPublicPath("/catalogos-internos")).toBe(false);
  });
});

describe("describeCrash", () => {
  test("incluye la ruta, el error y las primeras líneas del stack", () => {
    const error = domError("NotFoundError", "Failed to execute 'insertBefore' on 'Node'");
    error.stack = ["NotFoundError: x", "    at Kc (index.js:9:94298)", "    at pl (index.js:9:104943)"].join("\n");

    const text = describeCrash(error, "/caja");

    expect(text).toContain("/caja");
    expect(text).toContain("NotFoundError: Failed to execute 'insertBefore' on 'Node'");
    expect(text).toContain("at Kc (index.js:9:94298)");
    expect(text).toContain("traductor");
  });

  test("no repite el mensaje cuando el stack ya lo trae en su primera línea", () => {
    const error = domError("NotFoundError", "se movió un nodo");
    error.stack = ["NotFoundError: se movió un nodo", "    at Kc (index.js:9:94298)"].join("\n");

    const text = describeCrash(error, "/caja");

    expect(text.split("NotFoundError: se movió un nodo").length - 1).toBe(1);
    expect(text).toContain("at Kc (index.js:9:94298)");
  });

  test("nunca pasa del tope del endpoint de logs", () => {
    const error = new Error("x".repeat(5000));
    error.stack = "y".repeat(9000);

    expect(describeCrash(error, "/caja").length).toBeLessThanOrEqual(CRASH_LOG_MAX_LENGTH);
  });

  test("describe algo que no es un Error", () => {
    expect(describeCrash("se rompió", "/sales")).toContain("se rompió");
  });

  test("la acción del log es la que conoce Actividad", () => {
    expect(CRASH_LOG_ACTION).toBe("client_error");
  });
});

describe("shouldReportCrash", () => {
  const signature = crashSignature(TRANSLATOR_ERROR, "/caja");
  const now = 1_800_000_000_000;

  test("reporta la primera vez", () => {
    expect(shouldReportCrash(null, signature, now)).toBe(true);
  });

  test("no repite el mismo error dentro de la ventana", () => {
    const previous = JSON.stringify({ signature, at: now - 5_000 });

    expect(shouldReportCrash(previous, signature, now)).toBe(false);
  });

  test("vuelve a reportar el mismo error pasada la ventana", () => {
    const previous = JSON.stringify({ signature, at: now - CRASH_REPORT_COOLDOWN_MS - 1 });

    expect(shouldReportCrash(previous, signature, now)).toBe(true);
  });

  test("reporta un error distinto aunque sea reciente", () => {
    const previous = JSON.stringify({ signature: crashSignature(new Error("otro"), "/caja"), at: now - 5_000 });

    expect(shouldReportCrash(previous, signature, now)).toBe(true);
  });

  test("ignora un registro previo dañado", () => {
    expect(shouldReportCrash("{no es json", signature, now)).toBe(true);
  });
});
