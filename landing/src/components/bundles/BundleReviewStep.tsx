import { Loader2 } from "lucide-react";
import type { BundleKind, BundleStoreAvailability } from "@tadaima/api";
import { kindCopy } from "@/lib/bundlePicker";
import type { BundleViewer } from "@/hooks/queries/useBundles";
import { parseMoney, totalPieces, type BundleDraft } from "@/lib/bundleDraft";
import { ProductThumb } from "@/components/promos/ProductPickerRows";
import { AMBER, CARD_BORDER, SOFT_BG, TEXT_HI, TEXT_MD, fmtMoney } from "@/components/promos/promoTokens";
import { PRICE_LEVEL_COLORS } from "@/lib/priceLevels";
import { BundleStoreTable } from "./BundleAvailability";
import { pluralize } from "./bundleTokens";

interface BundleReviewStepProps {
  draft: BundleDraft;
  /** Paquete de productos o de tomos (2026-11-30), solo para el texto. */
  kind?: BundleKind;
  photoUrl: string | null;
  availability: readonly BundleStoreAvailability[];
  previewLoading: boolean;
  previewError: boolean;
  clientMax: number | null;
  viewer: BundleViewer;
}

/** Paso 3: resumen y cuántos se pueden vender por tienda (sale de sus piezas en Exhibición). */
export function BundleReviewStep({ draft, photoUrl, availability, previewLoading, previewError, clientMax, viewer, kind = "product" }: BundleReviewStepProps) {
  const copy = kindCopy(kind);
  const price = parseMoney(draft.price1) || 0;
  const socioPrice = draft.price2.trim() ? parseMoney(draft.price2) : Number.NaN;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4 rounded-2xl p-4" style={{ background: SOFT_BG, border: CARD_BORDER }} data-testid="wizard-summary">
        <ProductThumb image={photoUrl} size={64} />
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-black leading-tight" style={{ color: TEXT_HI }}>{draft.name.trim() || "Paquete sin nombre"}</p>
          <p className="text-[14px] font-semibold" style={{ color: TEXT_MD }}>
            {fmtMoney(price)}
            {Number.isFinite(socioPrice) && socioPrice > 0 && <span style={{ color: PRICE_LEVEL_COLORS.b, fontWeight: 800 }}> · Socio {fmtMoney(socioPrice)}</span>}
            {" · "}{pluralize(draft.components.length, copy.one, copy.many)} · {pluralize(totalPieces(draft.components), "pieza", "piezas")}
            {draft.sku ? ` · SKU ${draft.sku}` : ""}
          </p>
          <p className="mt-1 truncate text-[13px] font-semibold" style={{ color: TEXT_MD }}>
            {draft.components.map(c => `${c.quantity} × ${c.name}`).join(" · ")}
          </p>
        </div>
      </div>

      <section>
        <h3 className="mb-1 text-[16px] font-black" style={{ color: TEXT_HI }}>Cuántos se pueden vender hoy</h3>
        <p className="mb-2 text-[14px] font-semibold" style={{ color: TEXT_MD }}>
          No se arma nada: al venderlo en Caja salen sus {copy.many} de Exhibición. Si falta una, Caja no lo deja cobrar.
        </p>
        {availability.length > 0 ? (
          <BundleStoreTable rows={availability} highlightStoreId={viewer.storeId} showComponents />
        ) : previewLoading ? (
          <p className="flex items-center gap-2 text-[14px] font-semibold" style={{ color: TEXT_MD }}><Loader2 size={16} className="animate-spin" aria-hidden /> Calculando…</p>
        ) : (
          <p className="text-[14px] font-semibold" style={{ color: previewError ? AMBER : TEXT_MD }}>
            {previewError
              ? `No se pudo consultar el servidor.${clientMax != null ? ` Estimado con el stock del buscador: ${clientMax}.` : ""}`
              : "Sin tiendas para consultar."}
          </p>
        )}
      </section>

    </div>
  );
}
