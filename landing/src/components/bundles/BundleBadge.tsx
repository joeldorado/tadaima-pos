import type { BundleKind } from "@tadaima/api";
import { BLUE, tint } from "@/components/promos/promoTokens";
import { BUNDLE_COLOR, ENTITY } from "./bundleTokens";

/**
 * Píldora "Paquete" para Caja (resultados de búsqueda y líneas del carrito):
 * violeta, distinta del azul "Tomo" y del verde "Promo". `small` es para las
 * filas flex del carrito (sin margen propio: el contenedor ya separa con gap);
 * sin `small` va en línea con el texto, a la derecha del nombre.
 * Un paquete de tomos (2026-11-30) dice «Paquete de tomos» en el azul de «Tomo».
 */
export function BundleBadge({ small, kind }: { small?: boolean; kind?: BundleKind | null }) {
  const isTomos = kind === "manga";
  return (
    <span
      title={isTomos ? `${ENTITY.One} de tomos: se arma con varios tomos` : `${ENTITY.One}: se arma con varios productos`}
      className="inline-flex shrink-0 items-center rounded-full font-extrabold uppercase tracking-wide"
      style={{
        ...tint(isTomos ? BLUE : BUNDLE_COLOR),
        fontSize: small ? 10 : 11,
        lineHeight: 1.2,
        padding: "2px 8px",
        verticalAlign: "middle",
        ...(small ? {} : { marginLeft: 8 }),
      }}
    >
      {isTomos ? `${ENTITY.One} de tomos` : ENTITY.One}
    </span>
  );
}
