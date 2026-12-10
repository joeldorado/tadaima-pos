<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Pieza que salió del inventario al vender una línea de paquete (paquetes virtuales,
 * 2026-12-09). Ver la migración 2026_12_09_000001.
 */
class SaleItemBundleComponent extends Model
{
    public $timestamps = false;

    protected $table = 'sale_item_bundle_components';

    protected $fillable = [
        'sale_item_id',
        'product_id',
        'warehouse_id',
        'product_name',
        'qty_per_bundle',
        'quantity',
    ];

    protected $casts = [
        'sale_item_id' => 'integer',
        'product_id' => 'integer',
        'warehouse_id' => 'integer',
        'qty_per_bundle' => 'integer',
        'quantity' => 'float',
    ];

    public function saleItem(): BelongsTo
    {
        return $this->belongsTo(SaleItem::class);
    }
}
