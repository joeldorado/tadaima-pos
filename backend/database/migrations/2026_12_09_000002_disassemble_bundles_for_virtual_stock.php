<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Paquetes virtuales (2026-12-09, decisión de Joel): el paquete ya no tiene stock
 * propio; se vende de sus piezas. Los paquetes que estaban ARMADOS (fila de
 * `inventory` del paquete > 0) se desarman solos: cada pieza regresa al mismo
 * almacén donde estaba el paquete (Exhibición) y el paquete queda en 0. El
 * paquete NO se borra: conserva SKU, código, precios y composición.
 *
 * Deja el rastro de siempre de un desarmado: movimientos `transferencia` con
 * `reference PAQ-{id}` (+ pieza, − paquete), un renglón `bundle_assemblies` tipo
 * `desarmado` y un `system_logs` `bundle.virtualized` con lo que había.
 *
 * Una fila del paquete en NEGATIVO (ajuste viejo) se pone en 0 sin mover piezas,
 * con su log. Idempotente: solo toca filas ≠ 0. En prod (2026-12-09) eran 16
 * filas de 1 en la tienda 1.
 *
 * Rollback de revisión: no hace falta deshacer esto (la versión anterior vería
 * los paquetes en 0 y las piezas de vuelta, como si alguien los hubiera desarmado).
 */
return new class extends Migration
{
    public function up(): void
    {
        $rows = DB::table('inventory as i')
            ->join('products as p', 'p.id', '=', 'i.product_id')
            ->join('warehouses as w', 'w.id', '=', 'i.warehouse_id')
            ->where('p.product_type', 'bundle')
            ->where('i.quantity', '!=', 0)
            ->orderBy('i.id')
            ->get(['i.id', 'i.product_id', 'i.warehouse_id', 'i.quantity', 'w.store_id', 'p.name', 'p.sku']);

        if ($rows->isEmpty()) {
            return;
        }

        $fallbackUser = DB::table('users')->orderBy('id')->value('id');

        DB::transaction(function () use ($rows, $fallbackUser): void {
            foreach ($rows as $row) {
                $this->disassembleRow($row, $fallbackUser);
            }
        });
    }

    public function down(): void
    {
        // Sin vuelta atrás automática: el stock regresó a las piezas y ya se pudo vender.
    }

    private function disassembleRow(object $row, ?int $fallbackUser): void
    {
        $now = now();
        $qty = (float) $row->quantity;
        $userId = DB::table('bundle_assemblies')
            ->where('bundle_product_id', $row->product_id)
            ->where('store_id', $row->store_id)
            ->orderByDesc('id')
            ->value('user_id') ?? $fallbackUser;
        if ($userId === null) {
            return; // sin usuarios no hay a quién atribuir el movimiento (base vacía)
        }

        $components = DB::table('product_bundle_items as pb')
            ->join('products as c', 'c.id', '=', 'pb.component_product_id')
            ->where('pb.bundle_product_id', $row->product_id)
            ->orderBy('pb.position')
            ->orderBy('pb.id')
            ->get(['pb.component_product_id', 'pb.quantity', 'c.name', 'c.sku', 'c.cost']);

        $snapshot = [];
        if ($qty > 0) {
            foreach ($components as $c) {
                $pieces = $qty * (int) $c->quantity;
                $this->addStock((int) $c->component_product_id, (int) $row->warehouse_id, $pieces);
                DB::table('inventory_movements')->insert([
                    'product_id' => $c->component_product_id,
                    'warehouse_id' => $row->warehouse_id,
                    'type' => 'transferencia',
                    'quantity' => $pieces,
                    'reference' => "PAQ-{$row->product_id}",
                    'notes' => "Desarmado automático: los paquetes ya no se arman (se venden de sus piezas). {$row->sku}",
                    'user_id' => $userId,
                    'created_at' => $now,
                ]);
                $snapshot[] = [
                    'product_id' => (int) $c->component_product_id,
                    'name' => $c->name,
                    'sku' => $c->sku,
                    'qty_per_bundle' => (int) $c->quantity,
                    'total_qty' => $pieces,
                    'to_warehouse' => (int) $row->warehouse_id,
                    'unit_cost' => $c->cost !== null ? (float) $c->cost : null,
                ];
            }
        }

        DB::table('inventory')->where('id', $row->id)->update(['quantity' => 0]);
        DB::table('inventory_movements')->insert([
            'product_id' => $row->product_id,
            'warehouse_id' => $row->warehouse_id,
            'type' => 'transferencia',
            'quantity' => -$qty,
            'reference' => "PAQ-{$row->product_id}",
            'notes' => $qty > 0
                ? 'Desarmado automático: los paquetes ya no se arman (se venden de sus piezas).'
                : 'Paquete en negativo puesto en 0: los paquetes ya no tienen stock propio.',
            'user_id' => $userId,
            'created_at' => $now,
        ]);

        if ($qty > 0) {
            DB::table('bundle_assemblies')->insert([
                'bundle_product_id' => $row->product_id,
                'store_id' => $row->store_id,
                'warehouse_id' => $row->warehouse_id,
                'user_id' => $userId,
                'type' => 'desarmado',
                'quantity' => (int) round($qty),
                'components_snapshot' => json_encode($snapshot, JSON_UNESCAPED_UNICODE),
                'notes' => 'Desarmado automático (2026-12-09): los paquetes se venden directo de sus piezas.',
                'created_at' => $now,
            ]);
        }

        DB::table('system_logs')->insert([
            'user_id' => $userId,
            'action' => 'bundle.virtualized',
            'entity_type' => 'bundle',
            'entity_id' => $row->product_id,
            'description' => $qty > 0
                ? "Paquete desarmado solo al pasar a paquetes virtuales: {$row->name} ({$row->sku}), {$qty} en el almacén {$row->warehouse_id}"
                : "Paquete en negativo puesto en 0 al pasar a paquetes virtuales: {$row->name} ({$row->sku}), {$qty}",
            'meta' => json_encode([
                'inventory_id' => (int) $row->id,
                'warehouse_id' => (int) $row->warehouse_id,
                'store_id' => (int) $row->store_id,
                'quantity_before' => $qty,
                'components' => $snapshot,
            ], JSON_UNESCAPED_UNICODE),
            'created_at' => $now,
        ]);
    }

    private function addStock(int $productId, int $warehouseId, float $quantity): void
    {
        $updated = DB::table('inventory')
            ->where('product_id', $productId)
            ->where('warehouse_id', $warehouseId)
            ->increment('quantity', $quantity);
        if ($updated === 0) {
            DB::table('inventory')->insert([
                'product_id' => $productId,
                'warehouse_id' => $warehouseId,
                'quantity' => $quantity,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }
};
