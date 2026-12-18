import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  createStockScreenRefresher,
  refetchOpenStockScreens,
  subscribeStockChanged,
  type StockScreenList,
} from "@/lib/stockLiveRefresh";

/**
 * Para las pantallas de existencias (Productos, Tomos, Existencias): mientras
 * la pantalla está abierta, los avisos de stock en vivo vuelven a pedir sus
 * consultas, como mucho cada 10 s. Con la pestaña del navegador escondida no
 * pide nada; al regresar pide una vez si hubo avisos.
 *
 * `visibleList` es solo para la pantalla Productos, que tiene montadas la lista
 * de Productos y la de Tomos: se pide la que se ve, y la otra al cambiar de
 * pestaña si un aviso la dejó marcada como vieja.
 *
 * Sin stock en vivo (sin configuración o sin conexión) no llega ningún aviso y
 * la pantalla sigue como antes: carga al entrar y con «Actualizar».
 */
export function useStockLiveRefresh(visibleList?: StockScreenList): void {
  const queryClient = useQueryClient();
  const visibleListRef = useRef(visibleList);
  useEffect(() => { visibleListRef.current = visibleList; });

  useEffect(() => {
    const refresher = createStockScreenRefresher({
      run: () => { void refetchOpenStockScreens(queryClient, { visibleList: visibleListRef.current }); },
      isHidden: () => document.visibilityState === "hidden",
    });
    const unsubscribe = subscribeStockChanged(refresher.stockChanged);
    document.addEventListener("visibilitychange", refresher.becameVisible);

    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", refresher.becameVisible);
      refresher.cancel();
    };
  }, [queryClient]);

  useEffect(() => {
    if (visibleList === undefined) return;
    void refetchOpenStockScreens(queryClient, { visibleList, onlyStale: true });
  }, [visibleList, queryClient]);
}
