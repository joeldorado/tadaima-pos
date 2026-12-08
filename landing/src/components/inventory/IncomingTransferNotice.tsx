import { Truck } from "lucide-react";
import { incomingLine, type IncomingTransferInfo } from "@/lib/transferAlerts";

interface IncomingTransferNoticeProps {
  /** Traslados pendientes hacia la(s) tienda(s) que se están editando. */
  transfers: readonly IncomingTransferInfo[];
  /** Con varias tiendas a la vista (admin) cada renglón dice a cuál va. */
  showStore?: boolean;
}

const AMBER = "#D97706";

/**
 * Aviso «viene un traslado en camino» dentro de las pantallas donde se cambia
 * stock a mano (2026-12-07). No bloquea: solo recuerda que esas piezas entran
 * con «Recibir», para no contarlas dos veces.
 */
export function IncomingTransferNotice({ transfers, showStore = false }: IncomingTransferNoticeProps) {
  if (transfers.length === 0) return null;

  const several = transfers.length > 1;

  return (
    <div
      role="status"
      style={{
        display: "flex", gap: 10, alignItems: "flex-start",
        padding: "10px 12px", borderRadius: 14,
        background: "rgba(245,158,11,0.10)", border: "1px solid rgba(245,158,11,0.38)",
      }}
    >
      <Truck size={16} aria-hidden="true" style={{ color: AMBER, flexShrink: 0, marginTop: 1 }} />
      <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 900, color: AMBER }}>
          {several ? "Vienen traslados en camino" : "Viene un traslado en camino"}
        </span>
        <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 2 }}>
          {transfers.map(t => (
            <li key={t.transfer_id} style={{ fontSize: 12, fontWeight: 700, color: "var(--td-text-hi)" }}>
              {incomingLine(t)}
              {showStore && t.to_store_name ? ` → ${t.to_store_name}` : ""}
            </li>
          ))}
        </ul>
        <span style={{ fontSize: 11, fontWeight: 600, color: "var(--td-text-md)", lineHeight: 1.4 }}>
          Si lo que llegó es de {several ? "esos traslados" : "ese traslado"}, no lo sumes aquí: da «Recibir» en
          Traslados. Si lo sumas y luego lo reciben, queda contado dos veces.
        </span>
      </div>
    </div>
  );
}
