<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Pago de preventa DEVUELTO en vez de borrado (2026-12-07).
 *
 * Cancelar un folio o revertir una entrega borraba el pago y además creaba la
 * salida de caja: el corte dejaba de contar el cobro y restaba la salida, así
 * que el dinero salía dos veces (corte #114, PREV-00084, $4,200). Ahora el pago
 * se queda marcado (`reverted_at`, con la cancelación que lo devolvió en
 * `sale_cancellation_id`), igual que una venta cancelada se queda `returned`:
 * el corte lo sigue contando donde entró y la salida resta una sola vez. El
 * modelo usa `reverted_at` como columna de SoftDeletes, así que el saldo del
 * folio, los reportes y la app lo ignoran como ignoraban el pago borrado.
 *
 * Nullable, sin backfill aquí (la restauración del corte #114 va en la
 * migración siguiente). Idempotente: corre sola en cada deploy.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pre_sale_order_payments', function (Blueprint $table) {
            if (! Schema::hasColumn('pre_sale_order_payments', 'reverted_at')) {
                $table->timestamp('reverted_at')->nullable();
            }
            if (! Schema::hasColumn('pre_sale_order_payments', 'sale_cancellation_id')) {
                $table->unsignedBigInteger('sale_cancellation_id')->nullable()->index();
            }
        });
    }

    /**
     * El código de antes no conoce `reverted_at`: para él un pago devuelto no
     * existe. Se borran ANTES de quitar la columna; si no, volverían a contar
     * como pagos vivos en el saldo del folio y en los reportes.
     */
    public function down(): void
    {
        if (Schema::hasColumn('pre_sale_order_payments', 'reverted_at')) {
            DB::table('pre_sale_order_payments')->whereNotNull('reverted_at')->delete();
        }

        Schema::table('pre_sale_order_payments', function (Blueprint $table) {
            if (Schema::hasColumn('pre_sale_order_payments', 'sale_cancellation_id')) {
                $table->dropIndex(['sale_cancellation_id']);
                $table->dropColumn('sale_cancellation_id');
            }
            if (Schema::hasColumn('pre_sale_order_payments', 'reverted_at')) {
                $table->dropColumn('reverted_at');
            }
        });
    }
};
