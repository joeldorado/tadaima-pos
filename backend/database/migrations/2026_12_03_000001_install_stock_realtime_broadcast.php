<?php

use App\Support\Realtime\StockBroadcastSql;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Stock en vivo (Supabase Realtime, 2026-12-03) — SOLO pgsql y solo donde existe
 * el esquema `realtime` (Supabase). En SQLite y en el Postgres local de tests no
 * hace nada.
 *
 * 1. Trigger en `inventory` que avisa cada cambio de cantidad al canal privado
 *    de la tienda (ver StockBroadcastSql).
 * 2. Política en `realtime.messages` que deja ESCUCHAR ese canal solo con un
 *    token firmado por el POS para esa tienda (o de admin).
 *
 * Idempotente: se puede correr dos veces. La política va en su propio savepoint:
 * si el rol no pudiera crearla, el deploy sigue y simplemente nadie escucha
 * (los canales privados sin política rechazan a todos).
 *
 * Quitar a mano: DROP TRIGGER tadaima_inventory_broadcast_stock ON inventory;
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! $this->hasRealtime()) {
            return;
        }

        foreach (StockBroadcastSql::install() as $sql) {
            DB::statement($sql);
        }

        if (! $this->hasRealtimeAuthorization()) {
            return;
        }

        try {
            DB::transaction(function (): void {
                foreach (StockBroadcastSql::installPolicy() as $sql) {
                    DB::statement($sql);
                }
            });
        } catch (\Throwable $e) {
            Log::warning('No se pudo crear la política de Realtime para stock: ' . $e->getMessage());
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            return;
        }

        foreach (StockBroadcastSql::uninstall() as $sql) {
            DB::statement($sql);
        }

        if ($this->hasRealtimeAuthorization()) {
            foreach (StockBroadcastSql::uninstallPolicy() as $sql) {
                DB::statement($sql);
            }
        }
    }

    private function hasRealtime(): bool
    {
        if (DB::getDriverName() !== 'pgsql') {
            return false;
        }

        return (bool) DB::scalar("select to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null");
    }

    private function hasRealtimeAuthorization(): bool
    {
        return (bool) DB::scalar(
            "select to_regclass('realtime.messages') is not null
                and to_regprocedure('realtime.topic()') is not null
                and exists (select 1 from pg_roles where rolname = 'authenticated')"
        );
    }
};
