<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Traslado «en tránsito» (2026-12-07, pedido de la tienda).
 *
 * Al crear el traslado las piezas salen de la tienda origen y entran al
 * destino al dar «Recibir»:
 *
 *   transfers.stock_out_at   cuándo salieron del origen · NULL = traslado
 *                            anterior al cambio (todo se mueve al recibir)
 *   transfer_item_sources    de qué almacén salió cada renglón y cuántas
 *                            piezas, para regresarlas ahí si se cancela
 *
 * Aditiva e idempotente: corre sola en prod en el deploy. Los traslados que ya
 * existen quedan con `stock_out_at` NULL y se comportan como siempre.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('transfers', 'stock_out_at')) {
            Schema::table('transfers', function (Blueprint $table) {
                $table->timestamp('stock_out_at')->nullable();
            });
        }

        if (! Schema::hasTable('transfer_item_sources')) {
            Schema::create('transfer_item_sources', function (Blueprint $table) {
                $table->id();
                $table->foreignId('transfer_item_id')->constrained('transfer_items')->cascadeOnDelete();
                $table->foreignId('warehouse_id')->constrained('warehouses')->cascadeOnDelete();
                $table->decimal('quantity', 12, 2);
                $table->index('transfer_item_id');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('transfer_item_sources');

        if (Schema::hasColumn('transfers', 'stock_out_at')) {
            Schema::table('transfers', function (Blueprint $table) {
                $table->dropColumn('stock_out_at');
            });
        }
    }
};
