import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@tadaima/auth";
import { useActiveStore } from "@/contexts/StoreContext";
import { queryKeys } from "@/lib/queryKeys";
import { applyStockEvents, markStockQueriesStale, restockedOutsideList } from "@/lib/stockRealtime";
import { notifyStockChanged } from "@/lib/stockLiveRefresh";
import { connectStockChannel, type StockLiveStatus } from "@/lib/stockRealtimeClient";
import { applyExchangeRate } from "@/lib/exchangeRateCache";

/** La lista de Caja se vuelve a pedir como mucho cada 10 s por avisos en vivo. */
const LIST_REFETCH_MIN_MS = 10_000;

/**
 * Stock en vivo (2026-12-03): escucha el canal de la tienda activa y mantiene
 * al día el stock de Caja sin recargar. Es la excepción a «Sin auto-recarga»
 * (AGENTS.md): Caja no consulta al servidor, aplica los avisos que manda la
 * base. Productos, Tomos y Existencias, si están abiertas, se vuelven a pedir
 * con tope de tiempo (2026-12-17, `useStockLiveRefresh`).
 *
 * Sin configuración, sin tienda activa o sin conexión, todo sigue como antes
 * (botón «Actualizar»); el estado solo alimenta el indicador del menú.
 *
 * Por el mismo canal llega el tipo de cambio global cuando alguien lo cambia
 * (2026-12-14): se escribe en el caché y todas las cajas lo toman sin recargar.
 */
export function useStockRealtime(): StockLiveStatus {
  const { user } = useAuth();
  const { activeStore } = useActiveStore();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<StockLiveStatus>("off");

  const userId = user?.id ?? null;
  const storeId = activeStore?.id ?? null;

  useEffect(() => {
    if (userId === null || storeId === null) {
      setStatus("off");
      return;
    }

    let cancelled = false;
    let close: (() => void) | null = null;
    let lastListRefetch = 0;
    let pendingRefetch: ReturnType<typeof setTimeout> | null = null;
    let subscribedBefore = false;

    // Vuelve a pedir la lista vendible de Caja (solo si está en pantalla).
    const refetchCajaList = (): void => {
      if (pendingRefetch) return;
      const wait = Math.max(0, lastListRefetch + LIST_REFETCH_MIN_MS - Date.now());
      pendingRefetch = setTimeout(() => {
        pendingRefetch = null;
        lastListRefetch = Date.now();
        void queryClient.invalidateQueries({
          queryKey: [...queryKeys.products.all, "light", "top"],
          refetchType: "active",
        });
      }, wait);
    };

    void connectStockChannel({
      storeId,
      onStatus: next => { if (!cancelled) setStatus(next); },
      onEvents: events => {
        const { inCajaList } = applyStockEvents(queryClient, storeId, events);
        // Un producto que volvió a tener stock y no estaba en la lista (solo
        // baja lo vendible) no se puede parchar: se pide la lista.
        if (restockedOutsideList(events, storeId, inCajaList).length > 0) refetchCajaList();
        // Las pantallas de existencias abiertas se vuelven a pedir (máx. cada 10 s).
        if (events.some(event => event.store_id === storeId)) notifyStockChanged();
      },
      // Lo que cambió mientras no había canal (arranque o reconexión) no llegó
      // como aviso: una consulta lo pone al día.
      onSubscribed: () => {
        refetchCajaList();
        // Reconexión: igual para Productos, Tomos y Existencias. Se marcan
        // viejas y, si una está abierta, se pide una vez. En el arranque no:
        // la pantalla acaba de cargar y sería pedir lo mismo dos veces.
        if (subscribedBefore) {
          markStockQueriesStale(queryClient, storeId);
          notifyStockChanged();
        }
        subscribedBefore = true;
        // El tipo de cambio pudo cambiar mientras no había canal: se pide una vez.
        void queryClient.invalidateQueries({ queryKey: queryKeys.systemSettings.exchangeRate(), refetchType: "active" });
      },
      // Tipo de cambio global (2026-12-14): llega el valor y se pone en el caché;
      // Caja lo toma solo (ver SellPage) y lo avisa con un toast.
      onExchangeRate: rate => {
        applyExchangeRate(queryClient, rate);
      },
    })
      .then(closeChannel => {
        if (cancelled) closeChannel();
        else close = closeChannel;
      })
      .catch(() => {
        // No se pudo pedir el token (sin red, 401…): Caja sigue sin stock en vivo.
        if (!cancelled) setStatus("off");
      });

    return () => {
      cancelled = true;
      if (pendingRefetch) clearTimeout(pendingRefetch);
      close?.();
    };
  }, [userId, storeId, queryClient]);

  return status;
}
