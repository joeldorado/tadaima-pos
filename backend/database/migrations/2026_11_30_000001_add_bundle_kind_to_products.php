<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Paquetes de tomos (2026-11-30): un paquete (`product_type='bundle'`) puede
 * ser de productos o de tomos, y no se revuelven.
 *
 *  - `bundle_kind = 'manga'`  → paquete de tomos (solo tomos, SKU PAQT-0001).
 *  - `bundle_kind = 'product'` o NULL → paquete de productos (sin tomos, PAQ-0001).
 *
 * NULL en todo lo que no es paquete. Aditiva e idempotente — corre sola en
 * prod en el deploy. Sin backfill a propósito: los paquetes que ya existen
 * quedan como paquetes de productos (el código trata NULL como 'product').
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('products', 'bundle_kind')) {
            return;
        }
        Schema::table('products', function (Blueprint $table): void {
            $table->string('bundle_kind', 10)->nullable();
        });
    }

    public function down(): void
    {
        if (! Schema::hasColumn('products', 'bundle_kind')) {
            return;
        }
        Schema::table('products', function (Blueprint $table): void {
            $table->dropColumn('bundle_kind');
        });
    }
};
