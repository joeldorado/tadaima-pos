import { BookOpen, Boxes } from "lucide-react";
import type { BundleKind } from "@tadaima/api";
import { BLUE, CARD_BG, CARD_BORDER, TEXT_MD, tint } from "@/components/promos/promoTokens";
import { BUNDLE_COLOR } from "./bundleTokens";

interface BundleKindTabsProps {
  value: BundleKind;
  onChange: (next: BundleKind) => void;
}

const TABS: ReadonlyArray<{ kind: BundleKind; label: string; color: string; Icon: typeof Boxes }> = [
  { kind: "product", label: "Productos", color: BUNDLE_COLOR, Icon: Boxes },
  { kind: "manga", label: "Tomos", color: BLUE, Icon: BookOpen },
];

/**
 * Pestañas de Paquetes (2026-11-30): paquetes de productos y paquetes de tomos
 * viven aparte y no se revuelven. El tomo usa el azul de la píldora «Tomo» de Caja.
 */
export function BundleKindTabs({ value, onChange }: BundleKindTabsProps) {
  return (
    <div role="tablist" aria-label="Tipo de paquete" className="mb-4 inline-flex gap-1 rounded-2xl p-1" style={{ background: CARD_BG, border: CARD_BORDER }} data-tour="bundles-kind-tabs">
      {TABS.map(({ kind, label, color, Icon }) => {
        const active = kind === value;
        return (
          <button
            key={kind}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(kind)}
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[15px] font-extrabold transition-transform duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.97]"
            style={active ? { ...tint(color), cursor: "pointer" } : { background: "transparent", border: "1px solid transparent", color: TEXT_MD, cursor: "pointer" }}
            data-testid={`bundle-kind-tab-${kind}`}
          >
            <Icon size={17} aria-hidden />
            {label}
          </button>
        );
      })}
    </div>
  );
}
