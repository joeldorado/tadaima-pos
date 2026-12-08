<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TransferItem extends Model
{
    public $timestamps = false;

    protected $fillable = ['transfer_id', 'product_id', 'quantity'];

    protected $casts = [
        'quantity'   => 'float',
        'created_at' => 'datetime',
    ];

    protected static function booted(): void
    {
        static::creating(static fn ($m) => $m->created_at ??= now());
    }

    public function transfer(): BelongsTo
    {
        return $this->belongsTo(Transfer::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    /** De qué almacenes salieron las piezas (solo traslados «en tránsito»). */
    public function sources(): HasMany
    {
        return $this->hasMany(TransferItemSource::class);
    }
}
