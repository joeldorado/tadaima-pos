import type { StockLiveStatus } from "@/lib/stockRealtimeClient";

interface LiveStockBadgeProps {
  status: StockLiveStatus;
  /** Menú colapsado: solo el punto. */
  compact?: boolean;
}

const LABELS: Record<Exclude<StockLiveStatus, "off">, { text: string; color: string; title: string }> = {
  live: { text: "Stock en vivo", color: "#34d399", title: "El stock de Caja se actualiza solo" },
  connecting: { text: "Conectando…", color: "#f59e0b", title: "Conectando el stock en vivo" },
  offline: {
    text: "Sin stock en vivo",
    color: "#f59e0b",
    title: "Se perdió la conexión en vivo: usa «Actualizar» mientras vuelve",
  },
};

/** Indicador del stock en vivo, junto al botón «Actualizar». No se muestra si está apagado. */
export function LiveStockBadge({ status, compact = false }: LiveStockBadgeProps) {
  if (status === "off") return null;
  const { text, color, title } = LABELS[status];

  return (
    <div
      role="status"
      title={title}
      aria-label={text}
      className="flex items-center justify-center gap-1.5 mb-2"
      style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color }}
    >
      <span
        aria-hidden="true"
        className={status === "live" ? "" : "animate-pulse"}
        style={{ width: 7, height: 7, borderRadius: "50%", background: color, boxShadow: `0 0 8px ${color}` }}
      />
      {!compact && <span>{text}</span>}
    </div>
  );
}
