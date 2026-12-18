import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@tadaima/auth";
import { useActiveStore } from "@/contexts/StoreContext";
import { queryKeys } from "@/lib/queryKeys";
import { handleStockEvents, markStockQueriesStale, stockChannelStoreIds } from "@/lib/stockRealtime";
import { notifyStockChanged } from "@/lib/stockLiveRefresh";
import { connectStockChannel, type StockLiveStatus } from "@/lib/stockRealtimeClient";
import { applyExchangeRate } from "@/lib/exchangeRateCache";

/** La lista de Caja se vuelve a pedir como mucho cada 10 s por avisos en vivo. */
const LIST_REFETCH_MIN_MS = 10_000;

/**
 * Stock en vivo (2026-12-03): escucha el canal de las tiendas del usuario y
 * mantiene al día el stock de Caja sin recargar. Es la excepción a «Sin
 * auto-recarga» (AGENTS.md): Caja no consulta al servidor, aplica los avisos
 * que manda la base. Productos, Tomos y Existencias, si están abiertas, se
 * vuelven a pedir con tope de tiempo (2026-12-17, `useStockLiveRefresh`).
 *
 * Qué tiendas se escuchan (2026-12-18): un cajero o gerente, la suya; un
 * administrador, todas las que ve, tenga o no sucursal elegida. Antes solo se
 * escuchaba la tienda activa y un administrador con varias no recibía nada
 * hasta elegir una en Inicio o Caja. Caja solo se parcha con los avisos de la
 * tienda activa; los de otra tienda ponen al día las pantallas de existencias.
 *
 * Sin configuración, sin tiendas o sin conexión, todo sigue como antes (botón
 * «Actualizar»); el estado solo alimenta el indicador del menú.
 *
 * Por el mismo canal llega el tipo de cambio global cuando alguien lo cambia
 * (2026-12-14): se escribe en el caché y todas las cajas lo toman sin recargar.
 */
export function useStockRealtime(): StockLiveStatus {
  const { user } = useAuth();
  const { activeStore, stores } = useActiveStore();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<StockLiveStatus>("off");
  const userId = user?.id ?? null;
  // Usuario que ya tuvo canal en esta sesión. Elegir sucursal vuelve a abrir la
  // conexión, y lo que cambió en ese hueco se trata como una reconexión.
  const subscribedUserRef = useRef<typeof userId>(null);
  const activeStoreId = activeStore?.id ?? null;
  // Como texto: la lista de tiendas se vuelve a pedir (misma lista, otro
  // arreglo) y eso no debe reabrir la conexión.
  const channelKey = stockChannelStoreIds(activeStoreId, stores.map(store => store.id)).join(",");

  useEffect(() => {
    if (userId === null) subscribedUserRef.current = null;
    if (userId === null || channelKey === "") {
      setStatus("off");
      return;
    }
    const storeIds = channelKey.split(",").map(Number);

    let cancelled = false;
    let close: (() => void) | null = null;
    let lastListRefetch = 0;
    let pendingRefetch: ReturnType<typeof setTimeout> | null = null;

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
      storeIds,
      onStatus: next => { if (!cancelled) setStatus(next); },
      onEvents: events => {
        if (cancelled) return;
        if (handleStockEvents(queryClient, activeStoreId, events).cajaListNeedsRefetch) refetchCajaList();
        // Las pantallas de existencias abiertas se vuelven a pedir (máx. cada 10 s).
        notifyStockChanged();
      },
      // Lo que cambió mientras no había canal (arranque o reconexión) no llegó
      // como aviso: una consulta lo pone al día.
      onSubscribed: () => {
        if (cancelled) return;
        refetchCajaList();
        // Reconexión: igual para Productos, Tomos y Existencias. Se marcan
        // viejas y, si una está abierta, se pide una vez. En el arranque no:
        // la pantalla acaba de cargar y sería pedir lo mismo dos veces.
        if (subscribedUserRef.current === userId) {
          markStockQueriesStale(queryClient, activeStoreId);
          notifyStockChanged();
        }
        subscribedUserRef.current = userId;
        // El tipo de cambio pudo cambiar mientras no había canal: se pide una vez.
        void queryClient.invalidateQueries({ queryKey: queryKeys.systemSettings.exchangeRate(), refetchType: "active" });
      },
      // Tipo de cambio global (2026-12-14): llega el valor y se pone en el caché;
      // Caja lo toma solo (ver SellPage) y lo avisa con un toast.
      onExchangeRate: rate => {
        if (cancelled) return;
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
  }, [userId, activeStoreId, channelKey, queryClient]);

  return status;
}
