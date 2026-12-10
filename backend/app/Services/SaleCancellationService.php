<?php

namespace App\Services;

use App\Models\CashMovement;
use App\Models\CashRegisterSession;
use App\Models\Inventory;
use App\Models\InventoryMovement;
use App\Models\PreSaleDelivery;
use App\Models\PreSaleOrder;
use App\Models\PreSaleOrderItem;
use App\Models\PreSaleOrderLog;
use App\Models\PreSaleOrderPayment;
use App\Models\Sale;
use App\Models\SaleCancellation;
use App\Models\SaleGift;
use App\Models\SaleItem;
use App\Models\SystemLog;
use App\Models\User;
use App\Models\Warehouse;
use App\Support\BundleSalePieces;
use App\Support\GiftAudit;
use Illuminate\Support\Facades\DB;

/**
 * ADR-016 — Cancelación de ventas y preventas (edit-in-place + log).
 *
 * Tres modos:
 *  - cancelSaleFull         — anula todo el ticket regular. status='returned'.
 *  - cancelSalePartial      — quita items específicos (qty editable). Sale sigue activa.
 *  - cancelPreSaleOrderFull — anula preventa completa (sin entregas). status='cancelled'.
 *  - rollbackLiquidation    — deshace la última entrega de una preventa y su pago; folio → ready.
 *
 * Invariantes:
 *  - En VENTAS el stock siempre se restaura (inventory + InventoryMovement type='devolucion').
 *    Las PREVENTAS no tocan inventario: ni al entregar ni al revertir.
 *  - Del cajón sale solo la porción COBRADA EN EFECTIVO (cash_movement
 *    type='salida' en la sesión activa); lo de tarjeta/transferencia se
 *    devuelve por la terminal o el banco, fuera del sistema.
 *  - Se devuelve lo COBRADO (neto: bruto − descuento + aumento, prorrateados
 *    por cantidad) = total antes − total después (2026-09-29).
 *  - Snapshot inmutable de items cancelados (incluye cost_at_sale ADR-015).
 *  - system_logs + sale_cancellations registran el evento.
 */
class SaleCancellationService
{
    /**
     * Cancela una venta regular completa o parcial.
     *
     * @param array<int, array{sale_item_id: int, quantity: float}> $itemsToCancel
     *   Items a cancelar con qty específica. Vacío = cancelación total.
     */
    public function cancelSale(
        Sale $sale,
        array $itemsToCancel,
        string $reasonCode,
        ?string $reasonText,
        User $cancelledBy,
        ?int $activeSessionId,
    ): SaleCancellation {
        return DB::transaction(function () use ($sale, $itemsToCancel, $reasonCode, $reasonText, $cancelledBy, $activeSessionId) {
            // Lock de la venta: los pagos y el cashRatio se leen DENTRO de la
            // transacción para no cruzarse con una corrección de método de pago
            // (PUT /sales/{id}/payments) que se confirme a media cancelación.
            $sale = Sale::lockForUpdate()->findOrFail($sale->id);
            if ($sale->cancellation_status === Sale::CANCELLATION_FULL) {
                throw new \DomainException('Esta venta ya fue cancelada por completo.');
            }

            // Ventas con tarjeta SÍ se cancelan desde 2026-09-30 (decisión Joel; antes
            // bloqueado desde 2026-06-10): regresa el stock y queda el registro, pero
            // no sale efectivo del cajón (cashRatio = 0) — la devolución al cliente se
            // hace en la terminal y la comisión ya pagada queda como gasto de la
            // tienda. Las PREVENTAS con tarjeta siguen bloqueadas (cancelPreSaleOrder).
            $payments = $sale->payments()->with('paymentMethod')->get();

            // Pago mixto (2026-08-05): del cajón solo sale la porción pagada con
            // métodos cash-like — lo transferido nunca entró al cajón, así que su
            // reverso va por el banco. Sin pagos registrados (legacy) o método
            // borrado, ratio 1 conserva el comportamiento histórico.
            $totalPaid = (float) $payments->sum('amount');
            $cashPaid  = (float) $payments
                ->filter(fn ($p) => $p->paymentMethod?->isCashLike() ?? true)
                ->sum('amount');
            $cashRatio = $totalPaid > 0 ? $cashPaid / $totalPaid : 1.0;

            $sale->load(['items.product', 'items.gift']);

            $isFullCancel = empty($itemsToCancel);
            $itemMap      = $sale->items->keyBy('id');
            $snapshot     = [];

            // Reembolso NETO (2026-09-29): se devuelve exactamente lo que la
            // venta deja de cobrar (total antes − total después). Antes se
            // devolvía cantidad × precio aunque la línea tuviera descuento
            // (devolvía de más, el corte quedaba corto); con aumentos sería al
            // revés. Invariante: total final + Σ reembolsos = Σ pagos.
            $totalBefore  = round((float) $sale->total, 2);
            $runSubtotal  = round((float) $sale->items->sum('total'), 2);
            $runDiscount  = round((float) ($sale->discount ?? 0), 2);
            $runSurcharge = round((float) ($sale->surcharge ?? 0), 2);
            // Legacy (antes de Descuentos v2): descuento global sin montos por
            // línea → se prorratea por bruto.
            $isLegacy = $runDiscount > 0.005 && $sale->items->every(
                fn (SaleItem $i) => (float) $i->discount_amount <= 0.005 && (float) ($i->surcharge_amount ?? 0) <= 0.005,
            );

            $itemsToProcess = $isFullCancel
                ? $sale->items->map(fn ($i) => ['sale_item_id' => $i->id, 'quantity' => $i->quantity])->all()
                : $itemsToCancel;

            foreach ($itemsToProcess as $row) {
                /** @var SaleItem|null $item */
                $item = $itemMap->get($row['sale_item_id']);
                if (! $item) {
                    throw new \DomainException("Item {$row['sale_item_id']} no pertenece a la venta #{$sale->id}.");
                }

                // Nombre para mensajes/snapshot: producto vivo → snapshot de la
                // línea (producto eliminado, 2026-08-18) → #id.
                $itemName = $item->product?->name ?? $item->product_name ?? "#{$item->product_id}";

                $qtyToCancel = (float) $row['quantity'];
                if ($qtyToCancel <= 0) continue;
                if ($qtyToCancel > (float) $item->quantity) {
                    throw new \DomainException("No se puede cancelar {$qtyToCancel} de '{$itemName}': solo quedan {$item->quantity}.");
                }

                $part = $this->cancelledPart($item, $qtyToCancel);
                if ($isLegacy) {
                    $part['surcharge'] = 0.0;
                    $part['discount']  = match (true) {
                        $runSubtotal <= 0.005                   => 0.0,
                        $part['gross'] >= $runSubtotal - 0.005 => $runDiscount,
                        default => round($runDiscount * $part['gross'] / $runSubtotal, 2),
                    };
                }
                $lineRefund = round($part['gross'] - $part['discount'] + $part['surcharge'], 2);

                // Snapshot inmutable (preserva cost_at_sale ADR-015 aunque editemos sale_items).
                // line_total = lo DEVUELTO por la línea (neto) + su desglose.
                $snapshot[] = [
                    'sale_item_id'        => $item->id,
                    'product_id'          => $item->product_id,
                    'name'                => $itemName,
                    'sku'                 => $item->product?->sku ?? $item->product_sku,
                    'qty_cancelled'       => $qtyToCancel,
                    'price'               => (float) $item->price,
                    'cost'                => $item->cost !== null ? (float) $item->cost : null,
                    'line_total'          => $lineRefund,
                    'gross_total'         => $part['gross'],
                    'discount_cancelled'  => $part['discount'],
                    'surcharge_cancelled' => $part['surcharge'],
                    // Regalo (2026-10-31): la línea se cobró en $0 y su costo fue 0.
                    'is_gift'             => $item->gift !== null,
                ];

                if ($item->gift !== null) {
                    GiftAudit::cancelled($sale, $item, $item->gift, $qtyToCancel, $cancelledBy->id);
                }

                // Restaurar stock en bodega de la tienda original. Si el
                // producto fue ELIMINADO del catálogo (product_id NULL) no hay
                // inventario que restaurar — el reembolso de dinero sí procede.
                // Paquete (2026-12-09): regresan sus PIEZAS al almacén de donde
                // salieron; el paquete no tiene stock propio.
                $pieces = BundleSalePieces::forLine($item, $qtyToCancel);
                if ($pieces !== null) {
                    $bundleLabel = $item->product?->sku ?? $item->product_sku ?? "#{$item->product_id}";
                    foreach ($pieces as $piece) {
                        $this->restoreInventory($piece['product_id'], $sale->store_id, $piece['quantity'], $cancelledBy->id, "Cancelación venta #{$sale->id} · Paquete {$bundleLabel}", $piece['warehouse_id']);
                    }
                } elseif ($item->product_id !== null) {
                    $this->restoreInventory($item->product_id, $sale->store_id, $qtyToCancel, $cancelledBy->id, "Cancelación venta #{$sale->id}");
                }

                // Edit-in-place: decrementa qty y prorratea los montos de la
                // línea. Si llega a 0, borra la fila.
                $newQty = (float) $item->quantity - $qtyToCancel;
                if ($newQty <= 0.0001) {
                    $item->delete();
                } else {
                    $item->quantity = $newQty;
                    $item->total    = round((float) $item->total - $part['gross'], 2);
                    if (! $isLegacy) {
                        $item->discount_amount  = round((float) $item->discount_amount - $part['discount'], 2);
                        $item->surcharge_amount = round((float) ($item->surcharge_amount ?? 0) - $part['surcharge'], 2);
                        if ($item->promo_amount !== null) {
                            $item->promo_amount = round((float) $item->promo_amount - $part['promo'], 2);
                        }
                    }
                    $item->save();
                    // El detalle del regalo sigue a la línea (la fila completa
                    // se va por cascade al borrar el sale_item).
                    $item->gift?->update(['quantity' => $newQty]);
                }

                $runSubtotal  = round($runSubtotal - $part['gross'], 2);
                $runDiscount  = round($runDiscount - $part['discount'], 2);
                $runSurcharge = round($runSurcharge - $part['surcharge'], 2);
            }

            // Recalcular totales de la venta.
            $sale->refresh()->load('items');
            $remainingItemsExist = $sale->items->count() > 0;
            $newSubtotal  = round((float) $sale->items->sum('total'), 2);
            $newDiscount  = $remainingItemsExist ? max(0.0, $runDiscount) : 0.0;
            $newSurcharge = $remainingItemsExist ? max(0.0, $runSurcharge) : 0.0;
            $newTotal     = $remainingItemsExist
                ? round(max(0.0, $newSubtotal - $newDiscount + $newSurcharge), 2)
                : 0.0;
            $amountRefunded = round(max(0.0, $totalBefore - $newTotal), 2);

            // Centavos de redondeo (o datos viejos inconsistentes): la diferencia
            // va al último renglón para que Σ line_total = amount_refunded.
            $diff = round($amountRefunded - array_sum(array_column($snapshot, 'line_total')), 2);
            if ($snapshot !== [] && abs($diff) >= 0.005) {
                $last = count($snapshot) - 1;
                $snapshot[$last]['line_total'] = round($snapshot[$last]['line_total'] + $diff, 2);
            }

            $sale->subtotal  = $newSubtotal;
            $sale->discount  = $newDiscount;
            $sale->surcharge = $newSurcharge;
            $sale->total     = $newTotal;
            $sale->last_cancelled_at = now();

            // Determinar status final. Si solo quedan regalos ($0) la venta NO
            // está cancelada: esas piezas siguen fuera y se pueden cancelar
            // después (2026-10-31).
            $remainingGifts = $remainingItemsExist
                && SaleGift::whereIn('sale_item_id', $sale->items->pluck('id'))->exists();
            if (! $remainingItemsExist || ($newTotal <= 0.01 && ! $remainingGifts)) {
                $sale->status              = Sale::STATUS_RETURNED;
                $sale->cancellation_status = Sale::CANCELLATION_FULL;
            } else {
                $sale->cancellation_status = Sale::CANCELLATION_PARTIAL;
            }
            $sale->save();

            // Salida de caja para el reverso de dinero — solo la porción
            // efectivo (prorrateada en cancelaciones parciales de venta mixta).
            $cashRefund = round($amountRefunded * $cashRatio, 2);
            $refundNote = $cashRatio < 1.0
                ? sprintf(' (efectivo $%.2f de $%.2f)', $cashRefund, $amountRefunded)
                : '';
            $cashMovement = $this->createRefundCashMovement(
                amount: $cashRefund,
                description: "Cancelación venta #{$sale->id} · {$reasonCode}{$refundNote}",
                sessionId: $activeSessionId,
            );

            // Log inmutable.
            $cancellation = SaleCancellation::create([
                'sale_id'           => $sale->id,
                'mode'              => $isFullCancel || ! $remainingItemsExist
                    ? SaleCancellation::MODE_FULL
                    : SaleCancellation::MODE_PARTIAL_ITEMS,
                'reason_code'       => $reasonCode,
                'reason_text'       => $reasonText,
                'amount_refunded'   => $amountRefunded,
                'cash_movement_id'  => $cashMovement?->id,
                'cash_session_id'   => $activeSessionId,
                'items_snapshot'    => $snapshot,
                'cancelled_by'      => $cancelledBy->id,
                'cancelled_at'      => now(),
            ]);

            SystemLog::write(
                action: 'sale.cancelled',
                description: "Venta #{$sale->id} cancelada ({$cancellation->mode}) · \${$amountRefunded} · {$reasonCode}",
                userId: $cancelledBy->id,
                entityType: 'sale',
                entityId: $sale->id,
                meta: [
                    'mode'             => $cancellation->mode,
                    'reason_code'      => $reasonCode,
                    'amount_refunded'  => $amountRefunded,
                    'cash_refunded'    => $cashRefund,
                    'items_count'      => count($snapshot),
                    'cash_movement_id' => $cashMovement?->id,
                ],
            );

            return $cancellation;
        });
    }

    /**
     * Porción cancelada de una línea (2026-09-29): bruto, descuento (promo +
     * manual), aumento y promo, prorrateados por cantidad. La línea completa
     * toma sus montos tal cual (sin residuos de redondeo).
     *
     * @return array{gross: float, discount: float, surcharge: float, promo: float}
     */
    private function cancelledPart(SaleItem $item, float $qtyToCancel): array
    {
        $qty       = (float) $item->quantity;
        $discount  = (float) ($item->discount_amount ?? 0);
        $surcharge = (float) ($item->surcharge_amount ?? 0);
        $promo     = (float) ($item->promo_amount ?? 0);

        if ($qtyToCancel >= $qty - 0.0001) {
            return [
                'gross'     => round((float) $item->total, 2),
                'discount'  => round($discount, 2),
                'surcharge' => round($surcharge, 2),
                'promo'     => round($promo, 2),
            ];
        }

        $ratio = $qtyToCancel / $qty;

        return [
            'gross'     => round($qtyToCancel * (float) $item->price, 2),
            'discount'  => round($discount * $ratio, 2),
            'surcharge' => round($surcharge * $ratio, 2),
            'promo'     => round($promo * $ratio, 2),
        ];
    }

    /**
     * Cancela una preventa entera o revierte su última entrega.
     *
     * Modos:
     *  - 'full'                 → status='cancelled'. Reversa TODOS los pagos. Solo para folios sin
     *                             partidas entregadas: con entregas primero hay que revertirlas (si
     *                             no, se devolvería todo el dinero con piezas ya en manos del cliente).
     *  - 'liquidation_rollback' → deshace la ÚLTIMA entrega: sus partidas vuelven a pendiente y se
     *                             reversa SU pago (2026-11-13; antes borraba «el último pago», que
     *                             con una liquidación de $0 era el anticipo). El folio queda en «listo».
     *
     * Las preventas no tocan inventario (entregar no descuenta), así que aquí tampoco se suma stock.
     */
    public function cancelPreSaleOrder(
        PreSaleOrder $order,
        string $mode,
        string $reasonCode,
        ?string $reasonText,
        User $cancelledBy,
        ?int $activeSessionId,
    ): SaleCancellation {
        if (! in_array($mode, [SaleCancellation::MODE_FULL, SaleCancellation::MODE_LIQUIDATION_ROLLBACK], true)) {
            throw new \DomainException("Modo de cancelación inválido: {$mode}");
        }
        if ($order->status === PreSaleOrder::STATUS_CANCELLED) {
            throw new \DomainException('Esta preventa ya está cancelada.');
        }

        return DB::transaction(function () use ($order, $mode, $reasonCode, $reasonText, $cancelledBy, $activeSessionId) {
            $order = PreSaleOrder::lockForUpdate()->findOrFail($order->id);
            $order->load(['items.product', 'items.catalog:id,product_name', 'payments.paymentMethod', 'payments.cashier:id,name']);

            $delivered = $order->items->where('status', PreSaleOrderItem::STATUS_DELIVERED);

            if ($mode === SaleCancellation::MODE_LIQUIDATION_ROLLBACK) {
                if ($delivered->isEmpty()) {
                    throw new \DomainException('Este folio no tiene entregas que revertir.');
                }
                [$items, $payments, $delivery] = $this->lastPreSaleDelivery($order, $delivered);
            } else {
                if ($delivered->isNotEmpty()) {
                    throw new \DomainException(
                        'Este folio ya tiene partidas entregadas. Primero revierte la entrega y después cancela el folio.'
                    );
                }
                $items    = $order->items;
                $payments = $order->payments;
                $delivery = null;
            }

            // Regla de negocio (Joel 2026-06-10): pagos con tarjeta no se reversan.
            // Solo se revisan los pagos que ESTA operación va a devolver.
            $this->assertNoCardPayments($payments, 'preventa');

            $snapshot = [];
            foreach ($items as $item) {
                $snapshot[] = [
                    'pre_sale_order_item_id' => $item->id,
                    'product_id'             => $item->product_id,
                    'name'                   => $item->catalog?->product_name ?? $item->product?->name ?? $order->code,
                    'qty_cancelled'          => (float) $item->quantity,
                    'price'                  => (float) $item->unit_price,
                    'cost'                   => $item->cost !== null ? (float) $item->cost : null,
                    // Neto de la partida (con su descuento manual, 2026-11-16).
                    'line_total'             => $item->subtotal,
                    'gross_total'            => $item->gross_total,
                    'discount_cancelled'     => (float) ($item->discount_amount ?? 0),
                    'was_delivered'          => (bool) ($item->delivered_at ?? null),
                ];
            }

            // Pago mixto (2026-08-05): del cajón solo sale lo pagado con métodos
            // cash-like — lo de transferencia se reversa por el banco.
            $amountRefunded = (float) $payments->sum('amount');
            $cashRefund     = (float) $payments
                ->filter(fn ($p) => $p->paymentMethod?->isCashLike() ?? true)
                ->sum('amount');
            // El pago se marca devuelto (no se borra, 2026-12-07); el snapshot
            // sigue guardando quién, cuándo, cuánto y con qué método.
            $paymentSnapshot = $payments->map(fn (PreSaleOrderPayment $p) => [
                'payment_id'     => $p->id,
                'amount'         => (float) $p->amount,
                'payment_method' => $p->paymentMethod?->name,
                'cashier'        => $p->cashier?->name,
                'cashier_id'     => $p->cashier_id,
                'paid_at'        => $p->created_at?->toISOString(),
                'notes'          => $p->notes,
                // Dólares + pesos (2026-12-07): lo que entregó el cliente.
                'cash_received_usd' => $p->cash_received_usd,
                'exchange_rate'     => $p->exchange_rate,
            ])->values();

            $fromStatus = $order->status;
            if ($mode === SaleCancellation::MODE_LIQUIDATION_ROLLBACK) {
                // Revertir la entrega también quita el descuento que se le puso
                // al entregarla (Joel 2026-11-16): la pieza vuelve a su precio.
                PreSaleOrderItem::whereIn('id', $items->pluck('id'))->update([
                    'status'                 => PreSaleOrderItem::STATUS_PENDING,
                    'delivered_at'           => null,
                    'delivery_id'            => null,
                    'discount_kind'          => null,
                    'discount_basis'         => null,
                    'discount_value'         => null,
                    'discount_amount'        => 0,
                    'discount_reason'        => null,
                    'discount_note'          => null,
                    'discount_authorized_by' => null,
                ]);
                $delivery?->update(['reverted_at' => now(), 'reverted_by' => $cancelledBy->id]);
                $order->status              = PreSaleOrder::STATUS_READY;
                $order->cancellation_status = PreSaleOrder::CANCELLATION_PARTIAL;
            } else {
                $order->status              = PreSaleOrder::STATUS_CANCELLED;
                $order->cancellation_status = PreSaleOrder::CANCELLATION_FULL;
            }
            $order->last_cancelled_at = now();
            $order->save();

            $refundNote = $cashRefund < $amountRefunded
                ? sprintf(' (efectivo $%.2f de $%.2f)', $cashRefund, $amountRefunded)
                : '';
            $cashMovement = $cashRefund > 0
                ? $this->createRefundCashMovement(
                    amount: $cashRefund,
                    description: "Cancelación preventa {$order->code} · {$mode} · {$reasonCode}{$refundNote}",
                    sessionId: $activeSessionId,
                )
                : null;

            $cancellation = SaleCancellation::create([
                'pre_sale_order_id' => $order->id,
                'mode'              => $mode,
                'reason_code'       => $reasonCode,
                'reason_text'       => $reasonText,
                'amount_refunded'   => $amountRefunded,
                'cash_movement_id'  => $cashMovement?->id,
                'cash_session_id'   => $activeSessionId,
                'items_snapshot'    => $snapshot,
                // Un solo pago (reversa de entrega) se guarda plano; varios, en lista.
                'payment_snapshot'  => $paymentSnapshot->count() === 1
                    ? $paymentSnapshot->first()
                    : ($paymentSnapshot->isEmpty() ? null : ['payments' => $paymentSnapshot->all()]),
                'cancelled_by'      => $cancelledBy->id,
                'cancelled_at'      => now(),
            ]);

            // Devuelto, no borrado (2026-12-07): el pago se queda en el corte
            // donde entró y la salida de arriba lo resta una sola vez, igual
            // que una venta `returned`. Borrarlo lo restaba dos veces (corte
            // #114, PREV-00084). El saldo del folio y los reportes lo ignoran
            // (SoftDeletes sobre `reverted_at`).
            PreSaleOrderPayment::whereIn('id', $payments->pluck('id'))->update([
                'reverted_at'          => now(),
                'sale_cancellation_id' => $cancellation->id,
            ]);

            // Historial del folio: antes la reversa solo quedaba en system_logs.
            $names = $items->map(fn ($it) => $it->catalog?->product_name ?? "Partida #{$it->id}")->implode(', ');
            PreSaleOrderLog::create([
                'pre_sale_order_id' => $order->id,
                'user_id'           => $cancelledBy->id,
                'from_status'       => $fromStatus,
                'to_status'         => $order->status,
                'notes'             => $mode === SaleCancellation::MODE_LIQUIDATION_ROLLBACK
                    ? sprintf('Entrega revertida (%s): %s · devuelto $%s', $reasonCode, $names, number_format($amountRefunded, 2))
                    : sprintf('Folio cancelado (%s) · devuelto $%s', $reasonCode, number_format($amountRefunded, 2)),
            ]);

            SystemLog::write(
                action: 'pre_sale_order.cancelled',
                description: "Preventa {$order->code} cancelada ({$mode}) · \${$amountRefunded} · {$reasonCode}",
                userId: $cancelledBy->id,
                entityType: 'pre_sale_order',
                entityId: $order->id,
                meta: [
                    'mode'             => $mode,
                    'reason_code'      => $reasonCode,
                    'amount_refunded'  => $amountRefunded,
                    'cash_movement_id' => $cashMovement?->id,
                    'delivery_id'      => $delivery?->id,
                    'item_ids'         => $items->pluck('id')->all(),
                    'payments'         => $paymentSnapshot->all(),
                    'store_id'         => $order->store_id,
                ],
            );

            return $cancellation;
        });
    }

    /**
     * Nota con la que `PreSaleOrderService::createOrder` guarda el primer pago
     * de un folio. En un folio SIN registro de entrega, si el último pago es
     * este, la liquidación fue de $0 y no hay nada que devolver.
     */
    private const INITIAL_ADVANCE_NOTE = 'Anticipo inicial';

    /**
     * La última entrega vigente de un folio: sus partidas, los pagos que la
     * liquidaron y su registro.
     *
     * Con registro (`pre_sale_deliveries`, desde 2026-11-13) es exacto. Los
     * folios anteriores no lo tienen: se toman todas las partidas entregadas
     * sin registro y, como pago, el último del folio — salvo que sea el
     * «Anticipo inicial» (el cliente ya había pagado todo y se entregó sin
     * cobro): ese no se toca. No se comparan fechas: `created_at` del pago lo
     * pone la base y `delivered_at` la app, y sus relojes no tienen por qué
     * coincidir.
     *
     * @param  \Illuminate\Support\Collection<int, PreSaleOrderItem>  $delivered
     * @return array{0: \Illuminate\Support\Collection, 1: \Illuminate\Support\Collection, 2: ?PreSaleDelivery}
     */
    private function lastPreSaleDelivery(PreSaleOrder $order, $delivered): array
    {
        $delivery = PreSaleDelivery::where('pre_sale_order_id', $order->id)
            ->whereNull('reverted_at')
            ->orderByDesc('id')
            ->first();

        if ($delivery) {
            $items    = $delivered->where('delivery_id', $delivery->id)->values();
            // Una entrega en Mixto deja dos pagos (2026-11-23): todos llevan
            // `delivery_id`; los de antes solo están en `payment_id`.
            $payments = $order->payments
                ->filter(fn (PreSaleOrderPayment $p) => (int) $p->delivery_id === (int) $delivery->id
                    || ($delivery->payment_id !== null && (int) $p->id === (int) $delivery->payment_id))
                ->values();

            return [$items, $payments, $delivery];
        }

        $items         = $delivered->whereNull('delivery_id')->values();
        $last          = $order->payments->sortByDesc('id')->first();
        $isLiquidation = $last !== null && $last->notes !== self::INITIAL_ADVANCE_NOTE;

        return [$items, $isLiquidation ? collect([$last]) : collect(), null];
    }

    /**
     * Restaura stock al inventario. El stock regresa a Exhibición
     * (`type='store'`, de donde se vendió); si por algún motivo no existe, cae
     * a la primera bodega activa de la tienda (defensa).
     */
    private function restoreInventory(int $productId, ?int $storeId, float $quantity, int $userId, string $notes, ?int $warehouseId = null): void
    {
        if ($storeId === null) return; // venta sin tienda no debería pasar, defensa

        $warehouse = Warehouse::query()
            ->where('store_id', $storeId)
            ->where('active', true)
            // Pieza de paquete: primero el almacén de donde salió (si sigue activo).
            ->when($warehouseId !== null, fn ($q) => $q->orderByRaw('CASE WHEN id = ? THEN 0 ELSE 1 END', [$warehouseId]))
            // Preferir Exhibición (type='store') — el stock vuelve al front.
            ->orderByRaw("CASE WHEN type = 'store' THEN 0 ELSE 1 END")
            ->orderBy('id')
            ->first();
        if (! $warehouse) {
            // No hay bodega — log y salir. Mejor que romper.
            SystemLog::write(
                action: 'inventory.restore_failed',
                description: "No hay bodega activa para store_id={$storeId} al restaurar producto {$productId}",
                userId: $userId,
                entityType: 'product',
                entityId: $productId,
                meta: ['quantity' => $quantity, 'reason' => $notes],
            );
            return;
        }

        $inventory = Inventory::firstOrCreate(
            ['product_id' => $productId, 'warehouse_id' => $warehouse->id],
            ['quantity' => 0],
        );
        // increment() suma en la base (quantity = quantity + N): leer-sumar-guardar
        // perdía la devolución si otra caja vendía el mismo producto a la vez.
        $inventory->increment('quantity', $quantity);

        InventoryMovement::create([
            'product_id'   => $productId,
            'warehouse_id' => $warehouse->id,
            'type'         => 'devolucion',
            'quantity'     => $quantity,
            'notes'        => $notes,
            'user_id'      => $userId,
        ]);
    }

    /**
     * Bloquea la cancelación si algún pago de la colección fue con tarjeta.
     *
     * @param \Illuminate\Support\Collection $payments pagos con paymentMethod cargado
     * @throws \DomainException
     */
    private function assertNoCardPayments($payments, string $entidad): void
    {
        foreach ($payments as $payment) {
            if ($payment->paymentMethod?->isCard()) {
                throw new \DomainException(
                    "No se puede cancelar: esta {$entidad} tiene un pago con tarjeta ({$payment->paymentMethod->name}). " .
                    'Las cancelaciones con tarjeta no están permitidas.'
                );
            }
        }
    }

    /**
     * Salida de caja por reverso de dinero. Asociada a la sesión activa al
     * momento de la cancelación (no a la sesión original de la venta).
     */
    public function createRefundCashMovement(float $amount, string $description, ?int $sessionId): ?CashMovement
    {
        if ($amount <= 0) return null;
        // Sin caja no hay salida, pero la venta sí contaría en el corte: el
        // efectivo devuelto quedaría "en caja" sin estar (2026-10-03). Se
        // lanza dentro de la transacción → la cancelación entera se revierte.
        if ($sessionId === null || ! CashRegisterSession::whereKey($sessionId)->exists()) {
            throw new \DomainException('Abre tu caja para registrar la salida de efectivo de esta cancelación.');
        }

        return CashMovement::create([
            'register_session_id' => $sessionId,
            'type'                => 'salida',
            'amount'              => $amount,
            'description'         => $description,
        ]);
    }
}
