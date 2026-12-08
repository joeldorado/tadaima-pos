<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * Pago de un folio de preventa.
 *
 * Devuelto ≠ borrado (2026-12-07): cancelar el folio o revertir una entrega
 * marca el pago con `reverted_at` (y `sale_cancellation_id`) en vez de
 * borrarlo. `reverted_at` es la columna de SoftDeletes, así que toda consulta
 * de Eloquent (saldo del folio, `payments` del Resource, reportes por API,
 * «Revertir entrega») lo ignora igual que ignoraba el pago borrado. Solo el
 * corte lo cuenta, en el corte donde entró: la salida de la cancelación resta
 * una sola vez (como una venta `returned`). Las consultas con `DB::table` deben
 * filtrar `reverted_at IS NULL` a mano.
 */
class PreSaleOrderPayment extends Model
{
    use SoftDeletes;

    public const DELETED_AT = 'reverted_at';

    public $timestamps = false;

    protected $fillable = [
        'pre_sale_order_id', 'amount', 'payment_method_id', 'cashier_id', 'notes',
        // Preventa con Tarjeta y Mixto (2026-11-23, autorizado por Pier).
        'terminal_id', 'commission_amount', 'delivery_id',
        // Dólares + pesos en Efectivo (2026-12-07): efectivo recibido del ticket,
        // igual que en `sales`. Ver App\Support\PresaleCash.
        'cash_received_usd', 'exchange_rate', 'cash_received', 'change_amount',
    ];

    protected $casts = [
        'amount'            => 'float',
        'commission_amount' => 'float',
        'cash_received_usd' => 'float',
        'exchange_rate'     => 'float',
        'cash_received'     => 'float',
        'change_amount'     => 'float',
        'created_at'        => 'datetime',
        'reverted_at'       => 'datetime',
    ];

    // ── Relations ─────────────────────────────────────────────────────────────

    public function order(): BelongsTo
    {
        return $this->belongsTo(PreSaleOrder::class, 'pre_sale_order_id');
    }

    public function paymentMethod(): BelongsTo
    {
        return $this->belongsTo(PaymentMethod::class);
    }

    public function terminal(): BelongsTo
    {
        return $this->belongsTo(Terminal::class);
    }

    public function cashier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'cashier_id');
    }
}
