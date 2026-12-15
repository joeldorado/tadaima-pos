<?php

declare(strict_types=1);

namespace App\Support;

use App\Support\Realtime\StockBroadcastSql;
use Illuminate\Support\Facades\DB;

/**
 * Tipo de cambio USD → MXN global (`system_settings.exchange_rate`).
 *
 * Desde 2026-12-14 (autorizado por Pier) cualquier rol lo cambia desde Caja, con
 * aviso de que aplica a todas las tiendas. Por eso:
 *  - se valida el rango (un dedazo de 1820 en vez de 18.20 no entra),
 *  - cada cambio real queda en Actividad (`settings.exchange_rate_changed`, quién y antes → después),
 *  - se avisa en vivo a todas las cajas por el canal de cada tienda (Supabase Realtime).
 *
 * El dinero cobrado no depende de este valor: cada venta y pago guarda el TC con
 * el que se cobró (`exchange_rate` en `sales` y `pre_sale_order_payments`).
 */
final class ExchangeRateSetting
{
    public const KEY = 'exchange_rate';
    public const MIN = 5.0;
    public const MAX = 50.0;
    /** Evento en el canal `stock:store:{id}` (la política de Realtime ya deja escucharlo). */
    public const EVENT = 'exchange_rate';
    public const ACTION = 'settings.exchange_rate_changed';

    /** Mensaje de error, o null si el valor sirve. */
    public static function validationError(mixed $value): ?string
    {
        if (! is_scalar($value) || ! is_numeric((string) $value)) {
            return 'El tipo de cambio debe ser un número.';
        }
        $rate = (float) $value;
        if ($rate < self::MIN || $rate > self::MAX) {
            return sprintf('El tipo de cambio debe estar entre $%.2f y $%.2f.', self::MIN, self::MAX);
        }

        return null;
    }

    /** Siempre con 2 decimales, como lo muestra Caja. */
    public static function normalize(mixed $value): string
    {
        return number_format(round((float) $value, 2), 2, '.', '');
    }

    /** Registro en Actividad y aviso en vivo. Sin cambio real no hace nada. */
    public static function afterChange(?string $before, string $after, int $companyId): void
    {
        $beforeRate = $before !== null && is_numeric($before) ? round((float) $before, 2) : null;
        $afterRate = round((float) $after, 2);
        if ($beforeRate !== null && abs($beforeRate - $afterRate) < 0.005) {
            return;
        }

        $description = $beforeRate === null
            ? sprintf('Tipo de cambio: $%.2f', $afterRate)
            : sprintf('Tipo de cambio: $%.2f → $%.2f', $beforeRate, $afterRate);

        ModelAudit::event(self::ACTION, $description, 'setting', $companyId, [
            'key' => self::KEY,
            'before' => $beforeRate,
            'after' => $afterRate,
        ]);

        self::broadcast($afterRate, $companyId);
    }

    /**
     * Manda `{rate}` al canal de cada tienda de la empresa, en UN viaje a la base
     * (regla 12). Solo en Postgres; si Realtime no existe o falla, se traga: el
     * cambio ya quedó guardado y las cajas lo toman al abrir caja o al recargar.
     */
    public static function broadcast(float $rate, int $companyId): void
    {
        if (DB::connection()->getDriverName() !== 'pgsql') {
            return;
        }

        // Valores ya validados (float y entero): se escriben en el SQL porque un
        // bloque DO no recibe parámetros.
        $rateSql = sprintf('%.2F', $rate);
        $prefix = StockBroadcastSql::TOPIC_PREFIX;
        $event = self::EVENT;

        DB::statement(<<<SQL
            do \$tc\$
            begin
                perform realtime.send(
                    jsonb_build_object('rate', {$rateSql}::numeric),
                    '{$event}',
                    '{$prefix}' || s.id::text,
                    true
                )
                from public.stores s
                where s.company_id = {$companyId};
            exception when others then
                null;
            end
            \$tc\$
            SQL);
    }
}
