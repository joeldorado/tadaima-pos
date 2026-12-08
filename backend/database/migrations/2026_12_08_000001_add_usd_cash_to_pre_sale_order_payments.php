<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Dólares + pesos en preventas (2026-12-07, pedido de Joel).
 *
 * Caja cobra en Efectivo con dólares y pesos juntos. Una venta los guarda en
 * `sales` (cash_received_usd, exchange_rate, cash_received, change_amount); un
 * pago de preventa no tenía dónde y el corte no veía esos dólares. Mismas
 * columnas y tipos que en `sales`. Nullable: los pagos de antes y los de la
 * app móvil quedan en NULL. Idempotente (corre sola en cada deploy).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pre_sale_order_payments', function (Blueprint $table) {
            if (! Schema::hasColumn('pre_sale_order_payments', 'cash_received_usd')) {
                $table->decimal('cash_received_usd', 12, 2)->nullable();
            }
            if (! Schema::hasColumn('pre_sale_order_payments', 'exchange_rate')) {
                $table->decimal('exchange_rate', 12, 4)->nullable();
            }
            if (! Schema::hasColumn('pre_sale_order_payments', 'cash_received')) {
                $table->decimal('cash_received', 12, 2)->nullable();
            }
            if (! Schema::hasColumn('pre_sale_order_payments', 'change_amount')) {
                $table->decimal('change_amount', 12, 2)->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('pre_sale_order_payments', function (Blueprint $table) {
            foreach (['cash_received_usd', 'exchange_rate', 'cash_received', 'change_amount'] as $column) {
                if (Schema::hasColumn('pre_sale_order_payments', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};
