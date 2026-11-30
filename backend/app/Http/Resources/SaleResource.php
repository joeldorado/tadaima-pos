<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class SaleResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id'                  => $this->id,
            'store_id'            => $this->store_id,
            'register_session_id' => $this->register_session_id,
            // 'open' | 'closed' | null — "Corregir pago" solo con la caja abierta
            // (2026-09-30). Se expone cuando el caller cargó registerSession.
            'register_session_status' => $this->when(
                $this->relationLoaded('registerSession'),
                fn () => $this->registerSession?->status,
            ),
            'user_id'             => $this->user_id,
            'customer_id'         => $this->customer_id,
            'terminal_id'         => $this->terminal_id,
            'draft_id'            => $this->draft_id,

            'subtotal'          => $this->subtotal,
            'discount'          => $this->discount,
            // Aumentos de precio por línea (2026-09-29). `?? 0`: un create()
            // de Eloquent no relee el default de la DB (p. ej. LayawayService).
            'surcharge'         => (float) ($this->surcharge ?? 0),
            'total'             => $this->total,
            'commission_amount'   => $this->commission_amount,
            'cash_received_usd'   => $this->cash_received_usd,
            'exchange_rate'       => $this->exchange_rate,
            'cash_received'       => $this->cash_received,
            'change_amount'       => $this->change_amount,
            'status'              => $this->status,
            // ADR-016 — cancelación parcial: status sigue 'completed' pero la
            // venta tuvo items cancelados. Frontend debe mostrar badge "Parcial".
            'cancellation_status' => $this->cancellation_status ?? 'none',
            'last_cancelled_at'   => $this->last_cancelled_at?->toISOString(),

            // ADR-016 — monto reversado + detalle de lo cancelado (Joel
            // 2026-06-12). SIMBÓLICO para la UI: la venta se edita in-place,
            // así que `total` YA descuenta la cancelación — este monto NO debe
            // restarse otra vez de ningún agregado.
            'cancelled_amount' => $this->when(
                $this->relationLoaded('cancellations'),
                fn () => (float) $this->cancellations->sum('amount_refunded'),
            ),
            'cancelled_items' => $this->when(
                $this->relationLoaded('cancellations'),
                function () use ($request) {
                    // El costo va gateado igual que en SaleItemResource: solo
                    // admin o rol con can_view_cost. El snapshot SÍ guarda el
                    // cost_at_sale (ADR-015, SaleCancellationService), aquí solo
                    // lo exponemos para que el Reporte netee bien la utilidad de
                    // las ventas canceladas.
                    $canViewCost = $request->user()?->canViewCost() ?? false;
                    $itemSnapshots = collect($this->cancellations)->flatMap(fn ($c) => $c->items_snapshot ?? [])->all();
                    if ($itemSnapshots === []) {
                        return []; // sin cancelaciones: no consulta productos (listado de 100 ventas)
                    }
                    $productIds = collect($itemSnapshots)->pluck('product_id')->filter()->unique()->all();
                    // Con sus categorías (2026-10-03): una venta cancelada completa ya
                    // no trae el producto en `items`, y el reporte la agrupa por categoría.
                    $products = \App\Models\Product::query()
                        ->with(['categories' => fn ($q) => $q->select('product_categories.id', 'product_categories.name')])
                        ->whereIn('id', $productIds)
                        ->get(['id', 'product_type', 'bundle_kind'])
                        ->keyBy('id');
                    $productTypes = $products->map(fn ($p) => $p->product_type)->all();
                    return collect($itemSnapshots)->map(fn ($i) => [
                        'product_id'   => $i['product_id'] ?? null,
                        'name'         => $i['name'] ?? '',
                        'sku'          => $i['sku'] ?? null,
                        'quantity'     => (float) ($i['qty_cancelled'] ?? 0),
                        'price'        => (float) ($i['price'] ?? 0),
                        // Desde 2026-09-29 `line_total` = lo DEVUELTO por la línea
                        // (neto: bruto − descuento + aumento prorrateados). Los
                        // snapshots viejos no traen el desglose → null.
                        'line_total'   => (float) ($i['line_total'] ?? 0),
                        'gross_total'        => isset($i['gross_total']) ? (float) $i['gross_total'] : null,
                        'discount_cancelled' => isset($i['discount_cancelled']) ? (float) $i['discount_cancelled'] : null,
                        'surcharge_cancelled' => isset($i['surcharge_cancelled']) ? (float) $i['surcharge_cancelled'] : null,
                        'is_gift'      => (bool) ($i['is_gift'] ?? false),
                        'cost'         => ($canViewCost && isset($i['cost']) && $i['cost'] !== null) ? (float) $i['cost'] : null,
                        'product_type' => isset($i['product_id']) ? ($productTypes[$i['product_id']] ?? 'product') : 'product',
                        'bundle_kind'  => isset($i['product_id'], $products[$i['product_id']]) && $products[$i['product_id']]->product_type === \App\Models\Product::TYPE_BUNDLE
                            ? \App\Support\BundleKind::normalize($products[$i['product_id']]->bundle_kind)
                            : null,
                        'categories'   => isset($i['product_id'], $products[$i['product_id']])
                            ? $products[$i['product_id']]->categories->pluck('name')->values()->all()
                            : [],
                    ])->values()->all();
                }
            ),

            'customer' => $this->when(
                $this->relationLoaded('customer') && $this->customer,
                fn () => [
                    'id'   => $this->customer->id,
                    'name' => $this->customer->name,
                    'tier' => $this->customer->loyalty_tier,
                ],
            ),

            // Vendedor (cajero/gerente/admin que registró la venta). Solo se
            // expone cuando el caller hizo eager-load explícito (with('user')).
            'user' => $this->when(
                $this->relationLoaded('user') && $this->user,
                fn () => [
                    'id'   => $this->user->id,
                    'name' => $this->user->name,
                ],
            ),

            'items' => $this->when(
                $this->relationLoaded('items'),
                fn () => SaleItemResource::collection($this->items),
            ),

            'payments' => $this->when(
                $this->relationLoaded('payments'),
                fn () => PaymentResource::collection($this->payments),
            ),

            // Preventas creadas en la misma transacción del ticket (cobro mixto:
            // regular + anticipo de nueva preventa). El frontend usa esto para
            // mostrar UN solo ticket padre con desglose completo, en vez de
            // separar la venta y la preventa como si fueran transacciones distintas.
            'pre_sale_orders' => $this->when(
                $this->relationLoaded('preSaleOrders'),
                fn () => $this->preSaleOrders->map(fn ($o) => [
                    'id'           => $o->id,
                    'code'         => $o->code,
                    'status'       => $o->status,
                    'total'        => $o->total,
                    'paid_amount'  => $o->paid_amount,
                    'balance'      => $o->balance,
                    'items'        => ($o->relationLoaded('items') ? $o->items : collect())->map(fn ($it) => [
                        'id'           => $it->id,
                        'product_id'   => $it->product_id,
                        'quantity'     => $it->quantity,
                        'unit_price'   => $it->unit_price,
                        // Neto y descuento manual de la partida (2026-11-16).
                        'subtotal'        => $it->subtotal,
                        'discount_amount' => (float) ($it->discount_amount ?? 0),
                        'price_level'  => $it->price_level,
                        'status'       => $it->status,
                        'catalog'      => $it->relationLoaded('catalog') && $it->catalog ? [
                            'id'           => $it->catalog->id,
                            'product_name' => $it->catalog->product_name,
                        ] : null,
                    ])->values(),
                ])->values(),
            ),

            'sold_at'    => $this->sold_at?->toISOString(),
            'created_at' => $this->created_at?->toISOString(),
        ];
    }
}
