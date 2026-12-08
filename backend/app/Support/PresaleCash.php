<?php

declare(strict_types=1);

namespace App\Support;

use App\Models\PaymentMethod;

/**
 * Efectivo recibido en un cobro de preventa: dólares, pesos y cambio
 * (2026-12-07, pedido de Joel).
 *
 * Caja cobra en Efectivo con dólares y pesos juntos (calculadora de dólares).
 * Los dólares son del TICKET: Caja los manda en un solo bloque del cobro (la
 * venta si la mesa la tiene; si no, la liquidación del folio; si no, el anticipo
 * de la preventa nueva) y aquí se guardan en el pago en efectivo de ese bloque,
 * con el mismo criterio que `sales` en `CheckoutService::checkout` (0 → NULL).
 *
 * Reglas: dólares solo con un pago en Efectivo, nunca en Mixto, y siempre con
 * su tipo de cambio (el corte los convierte con él). Todo es opcional: la app
 * móvil no manda estos campos y su cobro queda igual.
 */
final class PresaleCash
{
    /** Columnas de `pre_sale_order_payments` (mismas que en `sales`). */
    public const COLUMNS = ['cash_received_usd', 'exchange_rate', 'cash_received', 'change_amount'];

    /**
     * Reglas de validación del bloque. `$prefix` es donde viven (vacío en los
     * endpoints de preventa, `liquidation.` / `new_order.` en el cobro mixto).
     *
     * @return array<string, array<int, mixed>>
     */
    public static function rules(string $prefix = ''): array
    {
        return [
            "{$prefix}cash_received_usd" => ['nullable', 'numeric', 'min:0', 'max:100000'],
            "{$prefix}exchange_rate"     => ['nullable', 'numeric', 'min:0', 'max:1000'],
            "{$prefix}cash_received"     => ['nullable', 'numeric', 'min:0', 'max:10000000'],
            "{$prefix}change_amount"     => ['nullable', 'numeric', 'min:0', 'max:10000000'],
        ];
    }

    /**
     * Pega el efectivo recibido al pago en efectivo del cobro. Devuelve los
     * pagos con las 4 columnas en ese renglón (los demás no cambian).
     *
     * @param  array<string, mixed>  $data  bloque validado (lee solo self::COLUMNS)
     * @param  list<array<string, mixed>>  $rows  pagos ya normalizados por PresalePayments
     * @return list<array<string, mixed>>
     *
     * @throws \DomainException
     */
    public static function attach(array $data, array $rows): array
    {
        $usd      = self::positive($data['cash_received_usd'] ?? null);
        $received = self::positive($data['cash_received'] ?? null);
        if ($usd === null && $received === null) {
            return $rows;
        }

        $rate = self::positive($data['exchange_rate'] ?? null);
        if ($usd !== null && $rate === null) {
            throw new \DomainException('Falta el tipo de cambio de los dólares recibidos.');
        }
        if ($usd !== null && $rows === []) {
            throw new \DomainException('Los dólares van con un cobro: este bloque no cobra nada.');
        }
        if ($usd !== null && count($rows) > 1) {
            throw new \DomainException('Los dólares se reciben en Efectivo, no en Mixto.');
        }

        $cashIndex = self::cashRowIndex($rows);
        if ($cashIndex === null) {
            if ($usd !== null) {
                throw new \DomainException('Los dólares solo se reciben con pago en Efectivo.');
            }

            // Pesos recibidos sin pago en efectivo: no hay cajón que cuadrar.
            return $rows;
        }

        return array_map(
            static fn (array $row, int $i): array => $i === $cashIndex
                ? [
                    ...$row,
                    'cash_received_usd' => $usd !== null ? round($usd, 2) : null,
                    'exchange_rate'     => $usd !== null ? $rate : null,
                    'cash_received'     => $received !== null ? round($received, 2) : null,
                    'change_amount'     => $received !== null
                        ? round(max(0.0, (float) ($data['change_amount'] ?? 0)), 2)
                        : null,
                ]
                : $row,
            $rows,
            array_keys($rows),
        );
    }

    /**
     * Las 4 columnas de un renglón (NULL si no las trae), para el `create`.
     *
     * @param  array<string, mixed>  $row
     * @return array<string, float|null>
     */
    public static function columns(array $row): array
    {
        $out = [];
        foreach (self::COLUMNS as $column) {
            $out[$column] = isset($row[$column]) ? (float) $row[$column] : null;
        }

        return $out;
    }

    /** @param  list<array<string, mixed>>  $rows */
    private static function cashRowIndex(array $rows): ?int
    {
        $methods = PaymentMethod::whereIn('id', array_filter(array_column($rows, 'payment_method_id')))
            ->get()
            ->keyBy('id');

        foreach ($rows as $i => $row) {
            if ($methods->get($row['payment_method_id'] ?? null)?->isCashLike() ?? false) {
                return $i;
            }
        }

        return null;
    }

    private static function positive(mixed $value): ?float
    {
        if ($value === null || $value === '' || ! is_numeric($value)) {
            return null;
        }
        $n = round((float) $value, 4);

        return $n > 0 ? $n : null;
    }
}
