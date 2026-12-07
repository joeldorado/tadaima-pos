<?php

declare(strict_types=1);

namespace App\Services;

use App\Exceptions\StockChangedException;
use App\Models\Inventory;
use App\Models\InventoryMovement;
use App\Models\SystemLog;
use App\Support\PreloadedProduct;
use Illuminate\Support\Facades\DB;

/**
 * Ajuste ABSOLUTO de stock (QuickStock, modal de editar producto, tomos):
 * fija la cantidad de un producto en una bodega y deja rastro en
 * `inventory_movements` (tipo `ajuste`) y en `system_logs` (`inventory.adjusted`).
 *
 * Única rutina para `PUT /inventory/{p}/{w}` y `PUT /manga-inventory/{p}/{w}`
 * (2026-10-29): antes los tomos no dejaban rastro y los ajustes "0 → 0" del
 * modal de editar producto (que manda TODOS los almacenes) generaban miles de
 * movimientos basura. Un ajuste sin cambio real NO escribe nada: la fila de
 * `inventory` se crea si no existía, pero no hay movimiento ni log.
 *
 * Los guards (scope de tienda, paquetes, tipo manga) viven en cada controller.
 *
 * Candado y «lo que yo vi» (2026-12-07): la fila se lee con `FOR UPDATE`, así
 * un ajuste espera a la venta o al traslado que la tenga tomada y calcula sobre
 * el número ya actualizado (antes leía sin candado y podía pisar esa resta).
 * Con `$expected` (el stock que mostraba la pantalla al abrir) el ajuste se
 * rechaza si el stock real ya es otro: `StockChangedException`. Sin `$expected`
 * fija el número como siempre (app móvil).
 */
class StockAdjustmentService
{
    /** Diferencias menores a esto se consideran "sin cambio" (misma tolerancia que el corte). */
    public const EPSILON = 0.0001;

    /**
     * @return array{inventory: Inventory, old: float, delta: float}
     *
     * @throws StockChangedException si viene `$expected` y el stock real ya es otro
     */
    public function setAbsolute(
        int $productId,
        int $warehouseId,
        float $newQty,
        int $userId,
        ?string $notes = null,
        ?float $expected = null,
    ): array {
        return DB::transaction(function () use ($productId, $warehouseId, $newQty, $userId, $notes, $expected): array {
            $inventory = Inventory::lockForUpdate()->firstOrCreate(
                ['product_id' => $productId, 'warehouse_id' => $warehouseId],
                ['quantity' => 0],
            );

            $oldQty = (float) $inventory->quantity;
            $delta = $newQty - $oldQty;

            if (abs($delta) < self::EPSILON) {
                // Sin cambio real: ni movimiento ni log (ruido "0 → 0").
                return ['inventory' => $inventory, 'old' => $oldQty, 'delta' => 0.0];
            }

            if ($expected !== null && abs($oldQty - $expected) >= self::EPSILON) {
                $inventory->load(['product', 'warehouse']);
                $where = sprintf(
                    '«%s» en %s',
                    $inventory->product?->name ?? "Producto #{$productId}",
                    $inventory->warehouse?->name ?? "Bodega #{$warehouseId}",
                );

                // Al salir con excepción la transacción se deshace: no queda
                // ni la fila en 0 que `firstOrCreate` pudo haber creado.
                throw new StockChangedException(current: $oldQty, expected: $expected, where: $where);
            }

            InventoryMovement::create([
                'product_id'   => $productId,
                'warehouse_id' => $warehouseId,
                'type'         => 'ajuste',
                'quantity'     => $delta,
                'notes'        => $notes ?? "Ajuste manual: {$oldQty} → {$newQty}",
                'user_id'      => $userId,
            ]);

            $inventory->update(['quantity' => $newQty]);
            $inventory->load(['product', 'warehouse']);

            $productName   = $inventory->product?->name   ?? "Producto #{$productId}";
            $warehouseName = $inventory->warehouse?->name ?? "Bodega #{$warehouseId}";

            SystemLog::write(
                action: 'inventory.adjusted',
                description: "Stock ajustado: {$productName} en {$warehouseName}: {$oldQty} → {$newQty}",
                userId: $userId,
                entityType: 'inventory',
                entityId: $productId,
                meta: [
                    'product_id'   => $productId,
                    'warehouse_id' => $warehouseId,
                    'old'          => $oldQty,
                    'new'          => $newQty,
                    'delta'        => $delta,
                ],
            );

            // Precargado (2026-12-04): al recibir stock (y ya con precio) deja
            // de estar marcado. El producto ya viene cargado arriba: solo viaja
            // a la base cuando está marcado.
            if ($newQty > 0 && $inventory->product?->preloaded_at !== null) {
                PreloadedProduct::settle($productId, $productName);
            }

            return ['inventory' => $inventory, 'old' => $oldQty, 'delta' => $delta];
        });
    }
}
