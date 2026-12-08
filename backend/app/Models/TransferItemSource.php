<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * De qué almacén salió cada renglón de un traslado «en tránsito» y cuántas
 * piezas (2026-12-07): con esto, cancelar regresa cada pieza a su lugar.
 */
class TransferItemSource extends Model
{
    public $timestamps = false;

    protected $fillable = ['transfer_item_id', 'warehouse_id', 'quantity'];

    protected $casts = ['quantity' => 'float'];

    public function item(): BelongsTo
    {
        return $this->belongsTo(TransferItem::class, 'transfer_item_id');
    }

    public function warehouse(): BelongsTo
    {
        return $this->belongsTo(Warehouse::class);
    }
}
