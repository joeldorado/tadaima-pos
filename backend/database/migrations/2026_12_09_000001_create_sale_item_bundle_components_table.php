<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Paquetes virtuales (2026-12-09): un paquete ya no tiene stock propio; al venderlo
 * se descuentan sus piezas. Aquí queda QUÉ piezas salieron por cada línea de paquete
 * (y de qué almacén), para regresarlas exactas al cancelar o borrar el corte aunque la
 * composición del paquete cambie después.
 *
 * `qty_per_bundle` = piezas por paquete al vender; `quantity` = total que salió
 * (línea × qty_per_bundle). Las cancelaciones parciales no lo editan: lo que queda
 * por regresar es sale_items.quantity × qty_per_bundle.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('sale_item_bundle_components')) {
            return;
        }

        Schema::create('sale_item_bundle_components', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('sale_item_id')->constrained('sale_items')->cascadeOnDelete();
            $table->foreignId('product_id')->nullable()->constrained('products')->nullOnDelete();
            $table->foreignId('warehouse_id')->nullable()->constrained('warehouses')->nullOnDelete();
            $table->string('product_name')->nullable();
            $table->unsignedInteger('qty_per_bundle');
            $table->decimal('quantity', 12, 2);

            $table->index('sale_item_id', 'sibc_sale_item_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sale_item_bundle_components');
    }
};
