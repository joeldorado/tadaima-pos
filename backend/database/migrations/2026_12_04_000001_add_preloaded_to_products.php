<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Precargado rápido (2026-12-04, pedido de Pier).
 *
 * El admin da de alta un producto o tomo con lo mínimo (sin stock, a veces sin
 * precio) y la tienda lo completa cuando llega la mercancía. La marca dice
 * cuáles faltan por completar y quién los precargó:
 *
 *   preloaded_at  fecha del precargado · NULL = producto normal
 *   preloaded_by  admin que lo precargó
 *
 * Se quita sola (`App\Support\PreloadedProduct::settle`) cuando el producto ya
 * tiene stock en alguna tienda y precio. Aditiva e idempotente: corre sola en
 * prod en el deploy y todos los productos existentes quedan en NULL.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            if (! Schema::hasColumn('products', 'preloaded_at')) {
                $table->timestamp('preloaded_at')->nullable();
            }
            if (! Schema::hasColumn('products', 'preloaded_by')) {
                $table->foreignId('preloaded_by')->nullable()->constrained('users')->nullOnDelete();
            }
        });
    }

    public function down(): void
    {
        if (Schema::hasColumn('products', 'preloaded_by')) {
            Schema::table('products', function (Blueprint $table) {
                $table->dropConstrainedForeignId('preloaded_by');
            });
        }
        if (Schema::hasColumn('products', 'preloaded_at')) {
            Schema::table('products', function (Blueprint $table) {
                $table->dropColumn('preloaded_at');
            });
        }
    }
};
