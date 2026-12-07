<?php

declare(strict_types=1);

namespace App\Exceptions;

/**
 * El stock de un producto en un almacén ya no es el que la pantalla mostraba
 * cuando el usuario empezó a editar (una venta, un traslado recibido u otro
 * ajuste lo movieron mientras tanto). Guardar su número pisaría ese cambio.
 *
 * Los controllers responden 422 con `errors.code = STOCK_CHANGED` y el stock
 * actual, para que la pantalla lo recargue y el usuario decida (2026-12-07).
 */
class StockChangedException extends \DomainException
{
    public const CODE = 'STOCK_CHANGED';

    public function __construct(
        public readonly float $current,
        public readonly float $expected,
        string $where,
    ) {
        parent::__construct(sprintf(
            'El stock de %s cambió mientras lo editabas: ahora hay %s (tú veías %s). Revisa y vuelve a guardar.',
            $where,
            self::plain($current),
            self::plain($expected),
        ));
    }

    /**
     * @return array{code: list<string>, current: list<float>}
     */
    public function errors(): array
    {
        return ['code' => [self::CODE], 'current' => [$this->current]];
    }

    /** 2.0 → "2", 2.5 → "2.5". */
    private static function plain(float $qty): string
    {
        return rtrim(rtrim(number_format($qty, 2, '.', ''), '0'), '.');
    }
}
