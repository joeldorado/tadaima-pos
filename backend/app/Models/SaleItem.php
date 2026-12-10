<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class SaleItem extends Model
{
    public $timestamps = false;

    /** Largo máximo del comentario por línea (recordatorio corto del cajero). */
    public const COMMENT_MAX = 80;

    protected $table = 'sale_items';

    protected $fillable = [
        'sale_id',
        'product_id',
        'manga_id',
        // Snapshot de identidad al momento del checkout (2026-08-18): si el
        // producto se ELIMINA después (product_id → NULL por nullOnDelete),
        // la línea conserva nombre/SKU para historial, reportes y ticket.
        'product_name',
        'product_sku',
        // Snapshot de la imagen del producto (2026-10-10, mismo espíritu que
        // product_name/product_sku): `image_path` crudo, congelado al checkout.
        'product_image',
        'quantity',
        'price',
        'total',
        'cost',
        // Descuentos v2 — beneficio por línea (computado por SaleCalculator).
        'benefit_type',
        'discount_kind',
        'discount_basis',
        'discount_value',
        'discount_amount',
        'discount_reason',
        'discount_note',
        'discount_authorized_by',
        'applied_promotion_id',
        'promo_name',
        'promo_free_qty',
        'promo_amount',
        // Aumento de precio por línea (2026-09-29) — espejo del descuento manual.
        'surcharge_kind',
        'surcharge_basis',
        'surcharge_value',
        'surcharge_amount',
        'surcharge_reason',
        'surcharge_note',
        'surcharge_authorized_by',
        'comment',
    ];

    protected $casts = [
        'quantity'        => 'float',
        'price'           => 'float',
        'total'           => 'float',
        'cost'            => 'float',
        'discount_value'  => 'float',
        'discount_amount' => 'float',
        'promo_free_qty'  => 'integer',
        'promo_amount'    => 'float',
        'surcharge_value'  => 'float',
        'surcharge_amount' => 'float',
        'created_at'      => 'datetime',
    ];

    public const BENEFIT_DISCOUNT = 'discount';
    public const BENEFIT_PROMO    = 'promo';

    protected static function booted(): void
    {
        static::creating(static fn ($item) => $item->created_at ??= now());
    }

    public function sale(): BelongsTo
    {
        return $this->belongsTo(Sale::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    /** Detalle del regalo cuando la línea se regaló (price/total/cost = 0). */
    public function gift(): HasOne
    {
        return $this->hasOne(SaleGift::class);
    }

    /** Piezas que salieron del inventario si la línea es un paquete (2026-12-09). */
    public function bundleComponents(): HasMany
    {
        return $this->hasMany(SaleItemBundleComponent::class);
    }
}
