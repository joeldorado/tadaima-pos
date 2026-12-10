<?php

declare(strict_types=1);

namespace App\Support;

/**
 * SQL correlacionado del stock TOTAL de `products.id` — UN solo lugar para los
 * listados que filtran y ordenan por stock (GET /products y GET /mangas).
 *
 * Misma semántica que `stock_total` de los resources y que los contadores de
 * GET /products/stats: con tienda = Exhibición + Bodega de esa tienda; sin
 * tienda = todo el inventario. Si dos listados calcularan el stock distinto,
 * el badge de "Agotados" volvería a no cuadrar con la tabla (2026-10-12).
 *
 * Portable (pgsql prod / sqlite tests). Con tienda lleva un `?`: úsalo siempre
 * junto con `bindings()`.
 */
final class StockSql
{
    public static function total(?int $storeId): string
    {
        return $storeId
            ? 'COALESCE((SELECT SUM(i.quantity) FROM inventory i JOIN warehouses w ON w.id = i.warehouse_id WHERE i.product_id = products.id AND w.store_id = ?), 0)'
            : 'COALESCE((SELECT SUM(i.quantity) FROM inventory i WHERE i.product_id = products.id), 0)';
    }

    /** @return list<int> */
    public static function bindings(?int $storeId): array
    {
        return $storeId ? [$storeId] : [];
    }

    /**
     * Paquetes virtuales (2026-12-09): un paquete no tiene stock propio. Para
     * filtrar y ordenar cuenta 1 si TODAS sus piezas alcanzan para uno en
     * Exhibición (con tienda; sin tienda, en todo el inventario) y 0 si no.
     * No es el número exacto (ese lo calcula `BundleStock` en PHP): es lo que
     * necesitan «con stock», «agotado» y «agotados al final».
     */
    public static function bundleAvailable(?int $storeId): string
    {
        $pieceStock = $storeId
            ? "COALESCE((SELECT SUM(i.quantity) FROM inventory i JOIN warehouses w ON w.id = i.warehouse_id WHERE i.product_id = pb.component_product_id AND w.store_id = ? AND w.type = 'store'), 0)"
            : 'COALESCE((SELECT SUM(i.quantity) FROM inventory i WHERE i.product_id = pb.component_product_id), 0)';

        return 'CASE WHEN EXISTS (SELECT 1 FROM product_bundle_items pb WHERE pb.bundle_product_id = products.id)'
            . " AND NOT EXISTS (SELECT 1 FROM product_bundle_items pb WHERE pb.bundle_product_id = products.id AND {$pieceStock} < pb.quantity)"
            . ' THEN 1 ELSE 0 END';
    }

    /**
     * Stock de un producto con los paquetes resueltos por sus piezas. Va con
     * `withBundlesBindings()`.
     */
    public static function withBundles(string $productStockSql, ?int $storeId): string
    {
        return "(CASE WHEN products.product_type = 'bundle' THEN " . self::bundleAvailable($storeId) . " ELSE {$productStockSql} END)";
    }

    /** @return list<int> */
    public static function withBundlesBindings(?int $storeId): array
    {
        return $storeId ? [$storeId, $storeId] : [];
    }
}
