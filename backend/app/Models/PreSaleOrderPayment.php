<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PreSaleOrderPayment extends Model
{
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
