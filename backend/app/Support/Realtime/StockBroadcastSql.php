<?php

declare(strict_types=1);

namespace App\Support\Realtime;

/**
 * SQL del aviso de stock en vivo (Supabase Realtime, 2026-12-03).
 *
 * Un trigger en `inventory` manda, dentro de la MISMA transacción que cambia el
 * stock, un mensaje al canal privado de la tienda: `stock:store:{id}`, evento
 * `stock`, con el total de Exhibición y de Bodega del producto en esa tienda.
 * Caja lo recibe y actualiza su lista sin recargar.
 *
 * Por qué trigger y no una llamada desde PHP: no agrega viajes de red a la venta
 * (regla 12 de AGENTS.md), si la venta hace rollback el mensaje no sale, y cubre
 * todo lo que mueve stock (ventas, traslados, ajustes, paquetes, imports, SQL a mano).
 *
 * Vive aquí, y no dentro de la migración, para que el test de Postgres pueda
 * instalarlo contra un `realtime.send` de mentira.
 */
final class StockBroadcastSql
{
    public const FUNCTION = 'tadaima_broadcast_stock';
    public const TRIGGER = 'tadaima_inventory_broadcast_stock';
    public const POLICY = 'tadaima_pos_stock_read';
    public const TOPIC_PREFIX = 'stock:store:';
    public const EVENT = 'stock';

    /** @return list<string> */
    public static function install(): array
    {
        $function = self::FUNCTION;
        $trigger = self::TRIGGER;
        $prefix = self::TOPIC_PREFIX;
        $event = self::EVENT;

        return [
            <<<SQL
            create or replace function public.{$function}() returns trigger
            language plpgsql
            set search_path = ''
            as \$fn\$
            declare
                v_product_id bigint;
                v_warehouse_id bigint;
                v_store_id bigint;
                v_exhibicion numeric;
                v_bodega numeric;
            begin
                if tg_op = 'DELETE' then
                    v_product_id := old.product_id;
                    v_warehouse_id := old.warehouse_id;
                else
                    v_product_id := new.product_id;
                    v_warehouse_id := new.warehouse_id;
                end if;

                -- Un UPDATE que no cambia la cantidad (p. ej. updated_at) no avisa.
                if tg_op = 'UPDATE' and new.quantity is not distinct from old.quantity then
                    return null;
                end if;

                -- El aviso NUNCA debe tumbar el cambio de stock: cualquier falla
                -- (Realtime apagado, permisos, esquema ausente) se traga aquí.
                begin
                    select w.store_id into v_store_id
                    from public.warehouses w
                    where w.id = v_warehouse_id;

                    if v_store_id is null then
                        return null;
                    end if;

                    select
                        coalesce(sum(i.quantity) filter (where w.type = 'store'), 0),
                        coalesce(sum(i.quantity) filter (where w.type = 'bodega'), 0)
                    into v_exhibicion, v_bodega
                    from public.inventory i
                    join public.warehouses w on w.id = i.warehouse_id
                    where i.product_id = v_product_id
                      and w.store_id = v_store_id
                      and w.active;

                    perform realtime.send(
                        jsonb_build_object(
                            'product_id', v_product_id,
                            'store_id', v_store_id,
                            'exhibicion', v_exhibicion,
                            'bodega', v_bodega
                        ),
                        '{$event}',
                        '{$prefix}' || v_store_id::text,
                        true
                    );
                exception when others then
                    null;
                end;

                return null;
            end;
            \$fn\$
            SQL,
            "drop trigger if exists {$trigger} on public.inventory",
            <<<SQL
            create trigger {$trigger}
            after insert or update or delete on public.inventory
            for each row execute function public.{$function}()
            SQL,
        ];
    }

    /**
     * Quién puede ESCUCHAR cada canal. Sin esta política nadie entra a un canal
     * privado. No hay política de INSERT: ningún cliente puede mandar mensajes.
     *
     * El token lo firma Laravel (`RealtimeToken`): `store_id` = la tienda del
     * usuario y `pos_admin` = true solo para admins (escuchan cualquier tienda).
     *
     * @return list<string>
     */
    public static function installPolicy(): array
    {
        $policy = self::POLICY;
        $prefix = self::TOPIC_PREFIX;
        $claims = "(nullif(current_setting('request.jwt.claims', true), ''))::jsonb";

        return [
            "drop policy if exists {$policy} on realtime.messages",
            <<<SQL
            create policy {$policy} on realtime.messages
            for select to authenticated
            using (
                realtime.messages.extension = 'broadcast'
                and (select realtime.topic()) like '{$prefix}%'
                and (
                    (select realtime.topic()) = '{$prefix}' || coalesce({$claims} ->> 'store_id', '-')
                    or coalesce({$claims} ->> 'pos_admin', 'false') = 'true'
                )
            )
            SQL,
        ];
    }

    /** @return list<string> */
    public static function uninstall(): array
    {
        return [
            'drop trigger if exists ' . self::TRIGGER . ' on public.inventory',
            'drop function if exists public.' . self::FUNCTION . '()',
        ];
    }

    /** @return list<string> */
    public static function uninstallPolicy(): array
    {
        return ['drop policy if exists ' . self::POLICY . ' on realtime.messages'];
    }
}
