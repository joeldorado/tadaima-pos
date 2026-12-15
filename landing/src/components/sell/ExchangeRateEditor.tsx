import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { updateSystemSetting } from "@tadaima/api";
import { errorMessage } from "@/lib/deletePreviewFormat";
import {
  bigChangeWarning,
  formatRate,
  isSameRate,
  parseRateInput,
} from "@/lib/exchangeRate";
import { applyExchangeRate } from "@/lib/exchangeRateCache";

interface ExchangeRateEditorProps {
  /** TC global vigente (el del servidor); null si aún no carga. */
  currentRate: number | null;
  /** Lo que se muestra al abrir. */
  initialDraft: string;
  onSaved: (rate: number) => void;
}

/**
 * Editor del tipo de cambio GLOBAL en Caja (2026-12-14, autorizado por Pier).
 * Cualquier rol lo cambia; aplica a todas las tiendas y cajas, así que lo dice
 * antes de guardar y pide confirmar los saltos grandes (lib/exchangeRate.ts).
 */
export function ExchangeRateEditor({ currentRate, initialDraft, onSaved }: ExchangeRateEditorProps) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(initialDraft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Aviso de cambio grande ya mostrado para este valor: el segundo clic guarda. */
  const [confirmedFor, setConfirmedFor] = useState<number | null>(null);

  const parsed = parseRateInput(draft);
  const bigWarning = parsed.ok ? bigChangeWarning(currentRate, parsed.rate) : null;
  const needsConfirm = parsed.ok && bigWarning !== null && confirmedFor !== parsed.rate;
  const unchanged = parsed.ok && isSameRate(currentRate, parsed.rate);

  const step = (delta: number): void => {
    const base = Number.parseFloat(draft.replace(",", ".")) || 0;
    setDraft(Math.max(0, base + delta).toFixed(2));
    setError(null);
  };

  const save = async (): Promise<void> => {
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    if (unchanged) {
      onSaved(parsed.rate);
      return;
    }
    if (needsConfirm) {
      setConfirmedFor(parsed.rate);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateSystemSetting("exchange_rate", formatRate(parsed.rate));
      applyExchangeRate(queryClient, parsed.rate);
      onSaved(parsed.rate);
    } catch (err) {
      setError(errorMessage(err, "No se pudo guardar el tipo de cambio. Intenta otra vez."));
    } finally {
      setSaving(false);
    }
  };

  const buttonLabel = saving
    ? "Guardando…"
    : unchanged
      ? "Sin cambios"
      : confirmedFor !== null && confirmedFor === (parsed.ok ? parsed.rate : null)
        ? "Sí, actualizar"
        : "Actualizar para todas";

  return (
    <div className="relative z-10 space-y-4" data-testid="exchange-rate-editor">
      <div className="space-y-1">
        <p className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: "var(--td-text-lo)" }}>
          Tipo de cambio
        </p>
        <h4 className="text-xs font-black text-emerald-500 uppercase tracking-widest">
          USD → MXN{currentRate != null ? ` · actual $${formatRate(currentRate)}` : ""}
        </h4>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex-1 relative group">
          <input
            type="text"
            inputMode="decimal"
            value={draft}
            onChange={e => { setDraft(e.target.value); setError(null); setConfirmedFor(null); }}
            onKeyDown={e => { if (e.key === "Enter") void save(); }}
            aria-label="Nuevo tipo de cambio"
            className="w-full rounded-[24px] px-5 py-4 text-3xl font-black outline-none focus:bg-emerald-500/5 transition-all shadow-inner"
            placeholder="0.00"
            autoFocus
            disabled={saving}
            style={{ background: "var(--td-surface-strong)", border: "2px solid rgba(16,185,129,0.18)", color: "var(--td-text-hi)" }}
          />
          <div className="absolute right-3 top-1/2 -translate-y-1/2 flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-all">
            <button type="button" onClick={() => step(0.1)} aria-label="Subir 10 centavos" className="p-1 hover:text-emerald-500"><ChevronUp size={16} /></button>
            <button type="button" onClick={() => step(-0.1)} aria-label="Bajar 10 centavos" className="p-1 hover:text-emerald-500"><ChevronDown size={16} /></button>
          </div>
        </div>
      </div>

      {/* Aviso fijo: el cambio no es solo de esta caja. */}
      <div
        className="flex gap-2 rounded-2xl px-3 py-2.5 text-[11px] font-semibold leading-snug"
        style={{ background: "rgba(245,158,11,0.10)", border: "1px solid rgba(245,158,11,0.35)", color: "#f59e0b" }}
        role="note"
      >
        <AlertTriangle size={14} className="shrink-0 mt-0.5" />
        <span>
          Cambia el tipo de cambio de <b>todas las tiendas y cajas</b>, no solo la tuya. Queda registrado con tu nombre.
          Las ventas ya cobradas no cambian.
        </span>
      </div>

      {bigWarning && confirmedFor === (parsed.ok ? parsed.rate : null) && (
        <div
          className="flex gap-2 rounded-2xl px-3 py-2.5 text-[11px] font-bold leading-snug"
          style={{ background: "rgba(239,68,68,0.10)", border: "1px solid rgba(239,68,68,0.4)", color: "#ef4444" }}
          role="alert"
          data-testid="exchange-rate-big-change"
        >
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>{bigWarning} Si está bien, vuelve a presionar.</span>
        </div>
      )}

      {error && (
        <p className="text-[11px] font-bold text-red-500" role="alert">{error}</p>
      )}

      <button
        type="button"
        onClick={() => void save()}
        disabled={saving || !parsed.ok}
        className="w-full h-12 rounded-2xl bg-emerald-600 text-white text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2 hover:bg-emerald-500 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} strokeWidth={3} />}
        {buttonLabel}
      </button>
    </div>
  );
}
