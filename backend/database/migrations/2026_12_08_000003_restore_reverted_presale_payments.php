<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Regresa como DEVUELTOS los pagos de preventa que una cancelación borró
 * (2026-12-07, OK de Joel).
 *
 * Antes de `reverted_at`, cancelar un folio o revertir una entrega borraba el
 * pago y el corte donde entró dejaba de contarlo, aunque la salida de caja sí
 * restaba. En prod hubo un solo caso: PREV-00084, reversa de $4,200 en efectivo
 * del 13-nov en el corte #114 (sobrante falso de $4,200). Cada cancelación
 * guardó el pago borrado en `sale_cancellations.payment_snapshot`; de ahí se
 * reconstruye con su id original, marcado devuelto, para que el corte vuelva a
 * cuadrar. El saldo del folio no cambia: un pago devuelto no cuenta para él.
 *
 * Acotado e idempotente: solo pagos de un snapshot cuyo id ya no existe en la
 * tabla, de un folio que sigue existiendo y con método de pago que se
 * encuentra por su nombre. Lo demás se salta. Correrla otra vez no escribe nada.
 *
 * Revertir: `DELETE FROM pre_sale_order_payments WHERE id IN (<ids restaurados>)
 * AND reverted_at IS NOT NULL` (en prod: id 159). El `down()` de la migración de
 * la columna ya borra todo pago devuelto antes de quitarla.
 */
return new class extends Migration
{
    public function up(): void
    {
        $cancellations = DB::table('sale_cancellations')
            ->whereNotNull('pre_sale_order_id')
            ->whereNotNull('payment_snapshot')
            ->orderBy('id')
            ->get(['id', 'pre_sale_order_id', 'payment_snapshot', 'cancelled_at']);

        foreach ($cancellations as $cancellation) {
            foreach ($this->snapshotPayments($cancellation->payment_snapshot) as $payment) {
                $row = $this->restorableRow($cancellation, $payment);
                if ($row !== null) {
                    DB::table('pre_sale_order_payments')->insert($row);
                }
            }
        }
    }

    public function down(): void
    {
        // Sin efecto: los pagos devueltos se borran en el down() de
        // 2026_12_08_000002 antes de quitar `reverted_at`.
    }

    /**
     * Un pago devuelto se guardó plano; varios, en `{payments: [...]}`.
     *
     * @return list<array<string, mixed>>
     */
    private function snapshotPayments(mixed $raw): array
    {
        $snapshot = is_array($raw) ? $raw : json_decode((string) $raw, true);
        if (! is_array($snapshot)) {
            return [];
        }
        $payments = isset($snapshot['payments']) && is_array($snapshot['payments'])
            ? $snapshot['payments']
            : [$snapshot];

        return array_values(array_filter($payments, 'is_array'));
    }

    /** @param array<string, mixed> $payment */
    private function restorableRow(object $cancellation, array $payment): ?array
    {
        $id = (int) ($payment['payment_id'] ?? 0);
        $paidAt = $payment['paid_at'] ?? null;
        if ($id <= 0 || ! is_string($paidAt) || ! isset($payment['amount'])) {
            return null;
        }
        if (DB::table('pre_sale_order_payments')->where('id', $id)->exists()) {
            return null;
        }
        if (! DB::table('pre_sale_orders')->where('id', $cancellation->pre_sale_order_id)->exists()) {
            return null;
        }
        $methodId = DB::table('payment_methods')
            ->where('name', (string) ($payment['payment_method'] ?? ''))
            ->orderBy('id')
            ->value('id');
        if ($methodId === null) {
            return null;
        }
        $cashierId = isset($payment['cashier_id'])
            ? DB::table('users')->where('id', (int) $payment['cashier_id'])->value('id')
            : null;

        return [
            'id'                   => $id,
            'pre_sale_order_id'    => $cancellation->pre_sale_order_id,
            'amount'               => round((float) $payment['amount'], 2),
            'payment_method_id'    => $methodId,
            'cashier_id'           => $cashierId,
            'notes'                => $payment['notes'] ?? null,
            'delivery_id'          => DB::table('pre_sale_deliveries')->where('payment_id', $id)->value('id'),
            'cash_received_usd'    => $payment['cash_received_usd'] ?? null,
            'exchange_rate'        => $payment['exchange_rate'] ?? null,
            'created_at'           => Carbon::parse($paidAt)->utc()->format('Y-m-d H:i:s'),
            'reverted_at'          => $cancellation->cancelled_at,
            'sale_cancellation_id' => $cancellation->id,
        ];
    }
};
