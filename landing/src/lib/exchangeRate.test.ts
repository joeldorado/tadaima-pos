import { describe, expect, it } from "vitest";
import {
  bigChangeWarning,
  formatRate,
  isSameRate,
  parseExchangeRateEvent,
  parseRateInput,
  rateChangePercent,
} from "./exchangeRate";

describe("parseRateInput", () => {
  it("acepta un número y lo deja a 2 decimales", () => {
    expect(parseRateInput("18.456")).toEqual({ ok: true, rate: 18.46 });
    expect(parseRateInput(" 18,2 ")).toEqual({ ok: true, rate: 18.2 });
  });

  it("rechaza vacío, texto y fuera de rango", () => {
    expect(parseRateInput("").ok).toBe(false);
    expect(parseRateInput("abc").ok).toBe(false);
    expect(parseRateInput("1820").ok).toBe(false);
    expect(parseRateInput("0").ok).toBe(false);
    expect(parseRateInput("4.99").ok).toBe(false);
  });
});

describe("cambio grande", () => {
  it("no avisa en cambios chicos ni sin TC actual", () => {
    expect(bigChangeWarning(17.5, 18.2)).toBeNull();
    expect(bigChangeWarning(null, 30)).toBeNull();
  });

  it("avisa cuando pasa de 5%", () => {
    expect(bigChangeWarning(17.5, 27.5)).toContain("de $17.50 a $27.50");
    expect(rateChangePercent(20, 21.5)).toBeCloseTo(7.5);
  });
});

describe("isSameRate y formatRate", () => {
  it("compara a 2 decimales", () => {
    expect(isSameRate(17.5, 17.501)).toBe(true);
    expect(isSameRate(17.5, 17.51)).toBe(false);
    expect(isSameRate(null, 17.5)).toBe(false);
    expect(formatRate(18.2)).toBe("18.20");
  });
});

describe("parseExchangeRateEvent", () => {
  it("toma solo un TC válido del aviso", () => {
    expect(parseExchangeRateEvent({ rate: 18.75 })).toBe(18.75);
    expect(parseExchangeRateEvent({ rate: "18.7" })).toBe(18.7);
    expect(parseExchangeRateEvent({ rate: 900 })).toBeNull();
    expect(parseExchangeRateEvent({})).toBeNull();
    expect(parseExchangeRateEvent(null)).toBeNull();
  });
});
