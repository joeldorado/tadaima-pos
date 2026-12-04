<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Inventory;
use App\Models\Product;
use App\Models\Store;
use App\Models\Warehouse;
use App\Support\Realtime\StockBroadcastSql;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * Trigger del stock en vivo (2026-12-03). Solo corre en Postgres
 * (`phpunit.pgsql.xml`): instala el trigger contra un `realtime.send` de mentira
 * que guarda lo que se habría mandado. Todo queda dentro de la transacción del
 * test (el DDL de Postgres es transaccional), así que no ensucia la base local.
 */
class StockBroadcastTriggerTest extends TestCase
{
    use RefreshDatabase;

    private Store $storeA;
    private Store $storeB;
    private Warehouse $exhibicionA;
    private Warehouse $bodegaA;
    private Warehouse $exhibicionB;
    private Product $product;

    protected function setUp(): void
    {
        parent::setUp();

        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('El trigger de Realtime solo existe en Postgres.');
        }

        $company = Company::create(['name' => 'Tadaima Test']);
        $this->storeA = Store::create(['company_id' => $company->id, 'name' => 'Tienda A', 'active' => true]);
        $this->storeB = Store::create(['company_id' => $company->id, 'name' => 'Tienda B', 'active' => true]);
        $this->exhibicionA = $this->warehouse($company, $this->storeA, 'store');
        $this->bodegaA = $this->warehouse($company, $this->storeA, 'bodega');
        $this->exhibicionB = $this->warehouse($company, $this->storeB, 'store');
        $this->product = Product::create([
            'company_id' => $company->id, 'name' => 'Figura', 'sku' => 'FIG-1', 'cost' => 10, 'active' => true,
        ]);

        DB::statement('create schema if not exists realtime');
        DB::statement('create table realtime.fake_sent (payload jsonb, event text, topic text, private boolean)');
        $this->installFakeSend('insert into realtime.fake_sent values (payload, event, topic, private);');

        foreach (StockBroadcastSql::install() as $sql) {
            DB::statement($sql);
        }
    }

    public function test_cambiar_el_stock_avisa_al_canal_privado_de_la_tienda(): void
    {
        Inventory::create(['product_id' => $this->product->id, 'warehouse_id' => $this->bodegaA->id, 'quantity' => 4]);
        $inventory = Inventory::create(['product_id' => $this->product->id, 'warehouse_id' => $this->exhibicionA->id, 'quantity' => 3]);
        DB::table('realtime.fake_sent')->delete();

        $inventory->decrement('quantity', 3);

        $sent = DB::table('realtime.fake_sent')->get();
        $this->assertCount(1, $sent);
        $this->assertSame('stock:store:' . $this->storeA->id, $sent[0]->topic);
        $this->assertSame('stock', $sent[0]->event);
        $this->assertTrue((bool) $sent[0]->private);
        $payload = json_decode($sent[0]->payload, true);
        $this->assertSame($this->product->id, $payload['product_id']);
        $this->assertSame($this->storeA->id, $payload['store_id']);
        $this->assertEquals(0, $payload['exhibicion']);
        $this->assertEquals(4, $payload['bodega']);
    }

    public function test_cada_tienda_recibe_solo_lo_suyo(): void
    {
        Inventory::create(['product_id' => $this->product->id, 'warehouse_id' => $this->exhibicionA->id, 'quantity' => 3]);
        DB::table('realtime.fake_sent')->delete();

        Inventory::create(['product_id' => $this->product->id, 'warehouse_id' => $this->exhibicionB->id, 'quantity' => 7]);

        $sent = DB::table('realtime.fake_sent')->get();
        $this->assertCount(1, $sent);
        $this->assertSame('stock:store:' . $this->storeB->id, $sent[0]->topic);
        $this->assertEquals(7, json_decode($sent[0]->payload, true)['exhibicion']);
    }

    public function test_guardar_sin_cambiar_la_cantidad_no_avisa(): void
    {
        $inventory = Inventory::create(['product_id' => $this->product->id, 'warehouse_id' => $this->exhibicionA->id, 'quantity' => 3]);
        DB::table('realtime.fake_sent')->delete();

        DB::table('inventory')->where('id', $inventory->id)->update(['updated_at' => now()->addMinute()]);

        $this->assertSame(0, DB::table('realtime.fake_sent')->count());
    }

    public function test_borrar_la_fila_avisa_con_lo_que_queda(): void
    {
        $inventory = Inventory::create(['product_id' => $this->product->id, 'warehouse_id' => $this->exhibicionA->id, 'quantity' => 3]);
        DB::table('realtime.fake_sent')->delete();

        DB::table('inventory')->where('id', $inventory->id)->delete();

        $sent = DB::table('realtime.fake_sent')->get();
        $this->assertCount(1, $sent);
        $this->assertEquals(0, json_decode($sent[0]->payload, true)['exhibicion']);
    }

    public function test_si_el_aviso_falla_el_stock_se_guarda_igual(): void
    {
        $inventory = Inventory::create(['product_id' => $this->product->id, 'warehouse_id' => $this->exhibicionA->id, 'quantity' => 3]);
        $this->installFakeSend("raise exception 'realtime caido';");

        $inventory->decrement('quantity', 1);

        $this->assertEquals(2, (float) DB::table('inventory')->where('id', $inventory->id)->value('quantity'));
    }

    private function installFakeSend(string $body): void
    {
        DB::statement(<<<SQL
            create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
            returns void language plpgsql as \$\$
            begin
                {$body}
            end;
            \$\$
        SQL);
    }

    private function warehouse(Company $company, Store $store, string $type): Warehouse
    {
        return Warehouse::create([
            'company_id' => $company->id, 'store_id' => $store->id,
            'name' => "{$type} {$store->name}", 'type' => $type, 'active' => true,
        ]);
    }
}
