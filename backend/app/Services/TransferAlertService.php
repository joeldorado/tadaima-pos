<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Product;
use App\Models\Transfer;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Avisos contra el doble conteo de un traslado (2026-12-07, reporte de Mario).
 *
 * Un traslado mueve stock hasta que se da «Recibir». Si la mercancía llega,
 * alguien la suma a mano y luego se recibe el traslado, las piezas quedan
 * contadas dos veces sin que nada falle (son dos operaciones válidas).
 *
 * Aquí solo se LEE: ninguna de las dos consultas bloquea ni cambia stock. La
 * pantalla decide (aviso, no candado: a veces sí llega mercancía aparte).
 */
class TransferAlertService
{
    /** Tope de traslados que se enseñan en el aviso de un producto. */
    private const MAX_INCOMING = 20;

    /** Movimientos que cuentan como «sumaron a mano». */
    private const MANUAL_TYPES = ['ajuste', 'entrada'];

    /**
     * Traslados PENDIENTES que traen `$product` hacia una tienda (o hacia
     * cualquiera, con `$storeId` null). Una sola consulta.
     *
     * @return list<array<string, mixed>>
     */
    public function incomingFor(Product $product, ?int $storeId): array
    {
        $rows = DB::table('transfer_items as ti')
            ->join('transfers as t', 't.id', '=', 'ti.transfer_id')
            ->join('warehouses as tw', 'tw.id', '=', 't.to_warehouse_id')
            ->join('warehouses as fw', 'fw.id', '=', 't.from_warehouse_id')
            ->leftJoin('stores as ts', 'ts.id', '=', 'tw.store_id')
            ->leftJoin('stores as fs', 'fs.id', '=', 'fw.store_id')
            ->leftJoin('users as u', 'u.id', '=', 't.user_id')
            ->where('t.status', Transfer::STATUS_PENDING)
            ->where('ti.product_id', $product->id)
            ->when($storeId !== null, fn ($q) => $q->where('tw.store_id', $storeId))
            ->groupBy(
                't.id', 't.created_at', 't.to_warehouse_id',
                'tw.store_id', 'ts.name', 'fw.store_id', 'fs.name', 'u.name',
            )
            ->orderBy('t.created_at')
            ->orderBy('t.id')
            ->limit(self::MAX_INCOMING)
            ->get([
                't.id', 't.created_at', 't.to_warehouse_id',
                'tw.store_id as to_store_id', 'ts.name as to_store_name',
                'fw.store_id as from_store_id', 'fs.name as from_store_name',
                'u.name as requested_by',
                DB::raw('SUM(ti.quantity) as quantity'),
            ]);

        return $rows->map(fn (object $row): array => [
            'transfer_id'     => (int) $row->id,
            'reference'       => "TRASLADO-{$row->id}",
            'quantity'        => self::number((float) $row->quantity),
            'to_warehouse_id' => (int) $row->to_warehouse_id,
            'to_store_id'     => $row->to_store_id !== null ? (int) $row->to_store_id : null,
            'to_store_name'   => $row->to_store_name,
            'from_store_id'   => $row->from_store_id !== null ? (int) $row->from_store_id : null,
            'from_store_name' => $row->from_store_name,
            'requested_by'    => $row->requested_by,
            'created_at'      => self::iso($row->created_at),
        ])->all();
    }

    /**
     * Productos de un traslado PENDIENTE a los que ya les subieron el stock a
     * mano en la tienda destino desde que se pidió el traslado.
     *
     * Se cuenta el NETO por producto en toda la tienda: sumar y luego corregir,
     * o pasar piezas de Bodega a Exhibición, da 0 y no avisa. Una sola consulta.
     *
     * @return list<array<string, mixed>>
     */
    public function manualIncreasesFor(Transfer $transfer): array
    {
        if ($transfer->status !== Transfer::STATUS_PENDING) {
            return [];
        }

        $transfer->loadMissing(['items', 'toWarehouse']);

        /** @var array<int, float> $requested piezas del traslado por producto */
        $requested = [];
        foreach ($transfer->items as $item) {
            $productId = (int) $item->product_id;
            $requested[$productId] = ($requested[$productId] ?? 0.0) + (float) $item->quantity;
        }
        if ($requested === []) {
            return [];
        }

        $storeId = $transfer->toWarehouse?->store_id;
        $signed = "CASE WHEN m.type = 'entrada' THEN ABS(m.quantity) ELSE m.quantity END";

        $rows = DB::table('inventory_movements as m')
            ->join('warehouses as w', 'w.id', '=', 'm.warehouse_id')
            ->leftJoin('products as p', 'p.id', '=', 'm.product_id')
            ->whereIn('m.product_id', array_keys($requested))
            ->whereIn('m.type', self::MANUAL_TYPES)
            ->where('m.created_at', '>=', $transfer->created_at)
            ->when(
                $storeId !== null,
                fn ($q) => $q->where('w.store_id', $storeId),
                fn ($q) => $q->where('m.warehouse_id', $transfer->to_warehouse_id),
            )
            ->groupBy('m.product_id', 'p.name', 'p.sku')
            ->orderBy('p.name')
            ->get([
                'm.product_id', 'p.name', 'p.sku',
                DB::raw("SUM({$signed}) as added"),
                DB::raw('MAX(m.created_at) as last_at'),
            ]);

        return $rows
            ->filter(fn (object $row): bool => (float) $row->added >= StockAdjustmentService::EPSILON)
            ->map(fn (object $row): array => [
                'product_id'        => (int) $row->product_id,
                'product_name'      => $row->name ?? "Producto #{$row->product_id}",
                'sku'               => $row->sku,
                'added'             => self::number((float) $row->added),
                'transfer_quantity' => self::number($requested[(int) $row->product_id] ?? 0.0),
                'last_at'           => self::iso($row->last_at),
            ])
            ->values()
            ->all();
    }

    /** 2.0 viaja como 2; 1.5 se queda en 1.5. */
    private static function number(float $value): int|float
    {
        return floor($value) === $value ? (int) $value : $value;
    }

    /** Las fechas de la base están en UTC (config `app.timezone`). */
    private static function iso(?string $value): ?string
    {
        return $value !== null ? Carbon::parse($value, 'UTC')->toIso8601String() : null;
    }
}
