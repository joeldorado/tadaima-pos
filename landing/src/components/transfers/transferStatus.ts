import { CheckCircle2, Clock, Truck, X, type LucideIcon } from "lucide-react";
import type { Transfer } from "@tadaima/api";
import { isInTransit, pendingLabel } from "@/lib/transferTransit";

export interface TransferStatusInfo {
  bg: string;
  color: string;
  icon: LucideIcon;
  label: string;
}

/**
 * Colores y etiqueta por estado — los comparten la tarjeta y el popup de detalle.
 * Un pendiente cuyas piezas ya salieron del origen dice «En tránsito» (2026-12-07).
 */
export function getStatusInfo(transfer: Pick<Transfer, "id" | "status" | "in_transit" | "user_id">): TransferStatusInfo {
  switch (transfer.status) {
    case "pending":   return { bg: "rgba(255,170,0,0.15)",  color: "#FFAA00", icon: isInTransit(transfer) ? Truck : Clock, label: pendingLabel(transfer) };
    case "completed": return { bg: "rgba(0,204,102,0.15)",  color: "#00CC66", icon: CheckCircle2, label: "Completado" };
    case "cancelled": return { bg: "rgba(255,68,34,0.15)",  color: "#FF4422", icon: X,            label: "Cancelado"  };
  }
}
