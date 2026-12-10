import type { BundleStoreAvailability } from "@tadaima/api";
import { LOW_SELLABLE, availabilityTone, missingPieces } from "@/lib/bundleMath";
import { CARD_BORDER, GREEN, TEXT_HI, TEXT_MD, tint } from "@/components/promos/promoTokens";
import { TONE_COLOR } from "./bundleTokens";

interface SellablePillProps {
  max: number;
  storeName?: string;
  size?: "md" | "sm";
}

/**
 * Semáforo "Se pueden vender: N" (verde / ámbar quedan pocos / rojo falta una pieza).
 * Paquetes virtuales (2026-12-09): N sale de las piezas en Exhibición de la tienda.
 */
export function SellablePill({ max, storeName, size = "md" }: SellablePillProps) {
  const color = TONE_COLOR[availabilityTone(max)];
  const text = max <= 0 ? "Agotado: falta una pieza" : `Se pueden vender: ${max.toLocaleString("es-MX")}`;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-2 rounded-full font-extrabold ${size === "sm" ? "min-h-7 px-2.5 text-[13px]" : "min-h-8 px-3 text-[14px]"}`}
      style={tint(color)}
      aria-label={storeName ? `${text} en ${storeName}` : text}
    >
      <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden />
      {text}
    </span>
  );
}

/** "Falta «Vegeta»: hay 1 de 2, 3 en bodega" debajo del semáforo, solo si está agotado. */
export function MissingPiecesNote({ row }: { row: BundleStoreAvailability }) {
  if (row.sellable > 0) return null;
  const lines = missingPieces(row);
  if (lines.length === 0) return null;
  return (
    <ul className="space-y-0.5">
      {lines.map(line => (
        <li key={line} className="text-[13px] font-semibold" style={{ color: TONE_COLOR.red }}>{line}</li>
      ))}
    </ul>
  );
}

interface BundleStoreTableProps {
  rows: readonly BundleStoreAvailability[];
  highlightStoreId?: number | null;
  /** Con detalle: abre el desglose por pieza de cada tienda. */
  showComponents?: boolean;
}

/** Tabla "Tienda · Se pueden vender" (admin en "Todas", asistente, detalle). */
export function BundleStoreTable({ rows, highlightStoreId = null, showComponents = false }: BundleStoreTableProps) {
  if (rows.length === 0) {
    return <p className="text-[14px] font-semibold" style={{ color: TEXT_MD }}>Sin tiendas.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-2xl" style={{ border: CARD_BORDER }}>
      <table className="w-full min-w-[320px] text-left text-[14px]">
        <thead>
          <tr style={{ color: TEXT_MD }}>
            <th className="px-3 py-2 font-bold">Tienda</th>
            <th className="px-3 py-2 text-right font-bold">Se pueden vender</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <StoreRow
              key={row.store_id}
              row={row}
              mine={row.store_id === highlightStoreId}
              showComponents={showComponents}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StoreRow({ row, mine, showComponents }: { row: BundleStoreAvailability; mine: boolean; showComponents: boolean }) {
  const color = TONE_COLOR[availabilityTone(row.sellable)];
  const fewLeft = row.sellable <= LOW_SELLABLE;
  return (
    <>
      <tr style={{ borderTop: CARD_BORDER, background: mine ? `${GREEN}14` : "transparent" }}>
        <td className="px-3 py-2 font-extrabold" style={{ color: TEXT_HI }}>
          {row.store_name}
          {mine && <span className="ml-2 rounded-full px-2 py-0.5 text-[12px] font-bold" style={tint(GREEN)}>Tu tienda</span>}
          {row.warning && <span className="ml-2 text-[12px] font-semibold" style={{ color: TEXT_MD }}>{row.warning}</span>}
        </td>
        <td className="px-3 py-2 text-right text-[16px] font-black tabular-nums" style={{ color }}>
          {row.sellable.toLocaleString("es-MX")}
        </td>
      </tr>
      {showComponents && row.components.length > 0 && (
        <tr style={{ background: mine ? `${GREEN}0A` : "transparent" }}>
          <td colSpan={2} className="px-3 pb-3 pt-0">
            <ul className="space-y-1">
              {row.components.map(c => {
                const limits = c.limiting && fewLeft;
                return (
                  <li key={c.product_id} className="flex flex-wrap items-center justify-between gap-x-3 text-[13px] font-semibold" style={{ color: limits ? TONE_COLOR.amber : TEXT_MD }}>
                    <span>{c.name} × {c.quantity}</span>
                    <span className="tabular-nums">
                      Exh {c.stock_exhibicion.toLocaleString("es-MX")}
                      {c.stock_bodega > 0 ? ` · Bod ${c.stock_bodega.toLocaleString("es-MX")}` : ""}
                      {limits ? " · es la que limita" : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}
