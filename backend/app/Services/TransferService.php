<?php

namespace App\Services;

use App\Models\Inventory;
use App\Models\InventoryMovement;
use App\Models\Product;
use App\Models\Transfer;
use App\Models\TransferItem;
use App\Models\TransferItemSource;
use App\Models\Warehouse;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Traslados entre tiendas.
 *
 * «En tránsito» (2026-12-07, pedido de la tienda): al CREAR el traslado las
 * piezas salen de la tienda origen (piso primero, luego bodega) y ya no se
 * pueden vender ahí; entran al destino al dar «Recibir». Cancelar las regresa
 * al almacén de donde salieron (`transfer_item_sources`).
 *
 * Solo salen al crear si lo crea el admin o el gerente de la tienda ORIGEN
 * (lo decide el controller). Una solicitud hecha desde otra tienda no le quita
 * stock a nadie: queda con `stock_out_at` NULL, igual que los pendientes
 * anteriores al cambio. Su stock sigue en el origen, se mueve completo al
 * recibir y cancelarla no toca inventario.
 *
 * Las consultas van por lote (un SELECT … FOR UPDATE y un INSERT por tabla):
 * cada consulta es un viaje a la base y un traslado puede traer 70+ productos.
 */
class TransferService
{
    /** Productos que se nombran en el mensaje de «no alcanza el stock». */
    private const SHORTAGE_NAMES_MAX = 5;

    // ─── Create (sale del origen, queda en tránsito) ──────────────────────────

    /**
     * Crea el traslado. Con `$inTransit` saca las piezas de la tienda origen
     * en este momento (si a algún producto no le alcanza el stock, no se crea
     * nada). Sin él queda como solicitud: no revisa ni mueve stock hasta que
     * se reciba.
     *
     * @throws \DomainException
     */
    public function create(array $data, array $itemsData, int $userId, bool $inTransit = true): Transfer
    {
        return DB::transaction(function () use ($data, $itemsData, $userId, $inTransit) {
            // Validar productos únicos por traslado
            $productIds = array_column($itemsData, 'product_id');
            if (count($productIds) !== count(array_unique($productIds))) {
                throw new \DomainException('Hay productos duplicados en el traslado. Consolídalos en un solo ítem.');
            }
            $this->assertNoBundles($productIds, received: false);

            $now = now();
            $transfer = Transfer::create([
                'from_warehouse_id' => $data['from_warehouse_id'],
                'to_warehouse_id'   => $data['to_warehouse_id'],
                'user_id'           => $userId,
                'status'            => Transfer::STATUS_PENDING,
                'notes'             => $data['notes'] ?? null,
                'stock_out_at'      => $inTransit ? $now : null,
            ]);

            TransferItem::insert(array_map(fn (array $item) => [
                'transfer_id' => $transfer->id,
                'product_id'  => $item['product_id'],
                'quantity'    => $item['quantity'],
                'created_at'  => $now,
            ], $itemsData));

            if ($inTransit) {
                $transfer->load('items.product', 'fromWarehouse.store.warehouses');
                $this->takeFromOrigin($transfer, $userId, recordSources: true);
            }

            return $transfer->load(['items.product', 'fromWarehouse', 'toWarehouse', 'user']);
        });
    }

    // ─── Complete («Recibir»: entra al destino) ───────────────────────────────

    /**
     * Recibe el traslado: mete las piezas al almacén destino. Si el traslado
     * es anterior a «en tránsito», también las descuenta del origen en este
     * momento (y falla si ya no alcanza el stock).
     *
     * @throws \DomainException
     */
    public function complete(Transfer $transfer, int $userId): Transfer
    {
        return DB::transaction(function () use ($transfer, $userId) {
            $transfer = Transfer::lockForUpdate()->find($transfer->id);

            if ($transfer->status !== Transfer::STATUS_PENDING) {
                throw new \DomainException(
                    "El traslado #{$transfer->id} no puede completarse (estado: {$transfer->status})."
                );
            }

            $transfer->load('items.product', 'fromWarehouse.store.warehouses');
            // Una solicitud vieja (o de otro cliente) con paquetes tampoco se recibe.
            $this->assertNoBundles($transfer->items->pluck('product_id')->all(), received: true);

            if ($transfer->stock_out_at === null) {
                $this->takeFromOrigin($transfer, $userId, recordSources: false);
            }
            $this->addToDestination($transfer, $userId);

            $transfer->update(['status' => Transfer::STATUS_COMPLETED]);

            return $transfer->fresh(['items.product', 'fromWarehouse', 'toWarehouse', 'user']);
        });
    }

    // ─── Cancel (regresa al origen) ───────────────────────────────────────────

    /**
     * Cancela un traslado pendiente. Si sus piezas ya habían salido del origen
     * («en tránsito»), regresan al almacén de donde salieron.
     *
     * @throws \DomainException
     */
    public function cancel(Transfer $transfer, int $userId): Transfer
    {
        return DB::transaction(function () use ($transfer, $userId) {
            $transfer = Transfer::lockForUpdate()->find($transfer->id);

            if ($transfer->status !== Transfer::STATUS_PENDING) {
                throw new \DomainException(
                    "El traslado #{$transfer->id} no puede cancelarse (estado: {$transfer->status})."
                );
            }

            if ($transfer->stock_out_at !== null) {
                $this->returnToOrigin($transfer, $userId);
            }

            $transfer->update(['status' => Transfer::STATUS_CANCELLED]);

            return $transfer->fresh(['items.product', 'fromWarehouse', 'toWarehouse', 'user']);
        });
    }

    // ─── Movimientos de stock ─────────────────────────────────────────────────

    /**
     * Descuenta cada renglón de la tienda origen: piso (Exhibición) primero y
     * lo que falte de Bodega, con un movimiento por almacén. Un renglón de
     * inventario negativo cuenta como 0. Si a algún producto no le alcanza,
     * lanza la excepción (la transacción deshace lo ya descontado).
     *
     * @throws \DomainException
     */
    private function takeFromOrigin(Transfer $transfer, int $userId, bool $recordSources): void
    {
        $warehouses = $this->originWarehouses($transfer);
        $items = $transfer->items->sortBy('product_id')->values();

        $stock = $warehouses->isEmpty()
            ? collect()
            : Inventory::query()
                ->whereIn('product_id', $items->pluck('product_id'))
                ->whereIn('warehouse_id', $warehouses->pluck('id'))
                ->orderBy('product_id')->orderBy('warehouse_id')
                ->lockForUpdate()
                ->get()
                ->groupBy('product_id');

        $now = now();
        $ref = "TRASLADO-{$transfer->id}";
        $suffix = $recordSources ? ' (en tránsito)' : '';
        $movements = [];
        $sources = [];
        $shortages = [];

        foreach ($items as $item) {
            $rows = ($stock->get($item->product_id) ?? collect())->keyBy('warehouse_id');
            $available = $warehouses->mapWithKeys(
                fn (Warehouse $w) => [$w->id => max(0.0, (float) ($rows->get($w->id)?->quantity ?? 0))]
            );
            $needed = (float) $item->quantity;

            if ($available->sum() + StockAdjustmentService::EPSILON < $needed) {
                $name = $item->product?->name ?? "ID:{$item->product_id}";
                $shortages[] = "«{$name}» (hay {$this->fmt($available->sum())}, se piden {$this->fmt($needed)})";

                continue;
            }

            $left = $needed;
            foreach ($warehouses as $warehouse) {
                $take = min($available[$warehouse->id], $left);
                if ($take <= 0) {
                    continue;
                }
                $rows->get($warehouse->id)->decrement('quantity', $take);
                $left -= $take;

                $movements[] = [
                    'product_id'   => $item->product_id,
                    'warehouse_id' => $warehouse->id,
                    'type'         => 'transferencia',
                    'quantity'     => -$take,
                    'reference'    => $ref,
                    'notes'        => "Salida por traslado #{$transfer->id}{$suffix}"
                        .($warehouse->type === 'bodega' ? ' (bodega)' : ''),
                    'user_id'      => $userId,
                    'created_at'   => $now,
                ];
                $sources[] = [
                    'transfer_item_id' => $item->id,
                    'warehouse_id'     => $warehouse->id,
                    'quantity'         => $take,
                ];
            }
        }

        if ($shortages !== []) {
            $listed = array_slice($shortages, 0, self::SHORTAGE_NAMES_MAX);
            $more = count($shortages) - count($listed);
            throw new \DomainException(
                'Stock insuficiente en la tienda origen: '.implode('; ', $listed)
                .($more > 0 ? "; y {$more} más" : '').'.'
            );
        }

        InventoryMovement::insert($movements);
        if ($recordSources) {
            TransferItemSource::insert($sources);
        }
    }

    /** Mete cada renglón al almacén destino, con su movimiento de entrada. */
    private function addToDestination(Transfer $transfer, int $userId): void
    {
        $now = now();
        $ref = "TRASLADO-{$transfer->id}";
        $items = $transfer->items->sortBy('product_id')->values();

        // Crea en 0 las filas que falten (una consulta) y luego suma.
        Inventory::insertOrIgnore($items->map(fn (TransferItem $item) => [
            'product_id'   => $item->product_id,
            'warehouse_id' => $transfer->to_warehouse_id,
            'quantity'     => 0,
            'created_at'   => $now,
            'updated_at'   => $now,
        ])->all());

        $movements = [];
        foreach ($items as $item) {
            Inventory::query()
                ->where('product_id', $item->product_id)
                ->where('warehouse_id', $transfer->to_warehouse_id)
                ->increment('quantity', $item->quantity);

            $movements[] = [
                'product_id'   => $item->product_id,
                'warehouse_id' => $transfer->to_warehouse_id,
                'type'         => 'transferencia',
                'quantity'     => $item->quantity, // entrada
                'reference'    => $ref,
                'notes'        => "Entrada por traslado #{$transfer->id}",
                'user_id'      => $userId,
                'created_at'   => $now,
            ];
        }

        InventoryMovement::insert($movements);
    }

    /** Regresa las piezas «en tránsito» al almacén de donde salieron. */
    private function returnToOrigin(Transfer $transfer, int $userId): void
    {
        $sources = TransferItemSource::query()
            ->join('transfer_items as ti', 'ti.id', '=', 'transfer_item_sources.transfer_item_id')
            ->where('ti.transfer_id', $transfer->id)
            ->orderBy('ti.product_id')->orderBy('transfer_item_sources.warehouse_id')
            ->get(['ti.product_id', 'transfer_item_sources.warehouse_id', 'transfer_item_sources.quantity']);
        if ($sources->isEmpty()) {
            return;
        }

        $now = now();
        Inventory::insertOrIgnore($sources->map(fn ($s) => [
            'product_id'   => $s->product_id,
            'warehouse_id' => $s->warehouse_id,
            'quantity'     => 0,
            'created_at'   => $now,
            'updated_at'   => $now,
        ])->all());

        $movements = [];
        foreach ($sources as $source) {
            Inventory::query()
                ->where('product_id', $source->product_id)
                ->where('warehouse_id', $source->warehouse_id)
                ->increment('quantity', $source->quantity);

            $movements[] = [
                'product_id'   => $source->product_id,
                'warehouse_id' => $source->warehouse_id,
                'type'         => 'transferencia',
                'quantity'     => $source->quantity, // regresa
                'reference'    => "TRASLADO-{$transfer->id}-CANCELADO",
                'notes'        => "Regreso por traslado #{$transfer->id} cancelado",
                'user_id'      => $userId,
                'created_at'   => $now,
            ];
        }

        InventoryMovement::insert($movements);
    }

    /**
     * Almacenes de donde sale el traslado, en orden: piso (type='store') y
     * luego bodega de la TIENDA origen. Un almacén origen sin tienda se usa
     * tal cual.
     *
     * @return Collection<int, Warehouse>
     */
    private function originWarehouses(Transfer $transfer): Collection
    {
        $from = $transfer->fromWarehouse;
        $store = $from?->store;
        if ($store === null) {
            return collect($from ? [$from] : []);
        }

        return collect([
            $store->warehouses->firstWhere('type', 'store'),
            $store->warehouses->firstWhere('type', 'bodega'),
        ])->filter()->values();
    }

    /** 3.0 → «3», 2.5 → «2.5». */
    private function fmt(float $n): string
    {
        return rtrim(rtrim(number_format($n, 2, '.', ''), '0'), '.');
    }

    // ─── Paquetes ─────────────────────────────────────────────────────────────

    /**
     * Paquetes (2026-10-08): NO se trasladan. Su stock solo cambia armando o
     * desarmando (BundleService) y vive en Exhibición; un traslado lo dejaría
     * atorado en Bodega o en otra tienda sin forma de moverlo. Se revisa al
     * solicitar y al recibir (una solicitud creada antes de la regla o desde
     * otro cliente también se rechaza; cancelarla sigue permitido).
     *
     * @param  list<int|string>  $productIds
     *
     * @throws \DomainException
     */
    private function assertNoBundles(array $productIds, bool $received): void
    {
        $bundles = Product::query()
            ->whereIn('id', $productIds)
            ->where('product_type', Product::TYPE_BUNDLE)
            ->orderBy('name')
            ->get(['id', 'name', 'sku']);
        if ($bundles->isEmpty()) {
            return;
        }

        $names = $bundles->map(fn (Product $b) => "«{$b->name}» {$b->sku}")->implode(', ');
        throw new \DomainException($received
            ? "Este traslado incluye paquetes ({$names}) y no se puede recibir: cancélalo, desarma el paquete en la tienda origen y ármalo en la destino."
            : "Los paquetes no se trasladan ({$names}): desármalo aquí y ármalo en la otra tienda.");
    }
}
