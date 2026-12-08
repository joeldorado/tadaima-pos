<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Transfer extends Model
{
    const STATUS_PENDING   = 'pending';
    const STATUS_COMPLETED = 'completed';
    const STATUS_CANCELLED = 'cancelled';

    protected $fillable = [
        'from_warehouse_id', 'to_warehouse_id', 'user_id', 'status', 'notes',
        'stock_out_at',
    ];

    protected $casts = [
        'stock_out_at' => 'datetime',
    ];

    /**
     * «En tránsito» (2026-12-07): pendiente y sus piezas YA salieron de la
     * tienda origen. Un pendiente con `stock_out_at` NULL es anterior al cambio:
     * su stock sigue en el origen hasta que se reciba.
     */
    public function isInTransit(): bool
    {
        return $this->status === self::STATUS_PENDING && $this->stock_out_at !== null;
    }

    public function fromWarehouse(): BelongsTo
    {
        return $this->belongsTo(Warehouse::class, 'from_warehouse_id');
    }

    public function toWarehouse(): BelongsTo
    {
        return $this->belongsTo(Warehouse::class, 'to_warehouse_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(TransferItem::class);
    }

    public function scopePending($query)
    {
        return $query->where('status', self::STATUS_PENDING);
    }
}
