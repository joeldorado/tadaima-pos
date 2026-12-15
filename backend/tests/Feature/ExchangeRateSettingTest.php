<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Store;
use App\Models\SystemLog;
use App\Models\SystemSetting;
use App\Models\User;
use App\Support\ExchangeRateSetting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * Tipo de cambio (2026-12-14, autorizado por Pier): cualquier rol lo actualiza desde
 * Caja, con rango válido, registro en Actividad y aviso en vivo a todas las tiendas.
 */
class ExchangeRateSettingTest extends TestCase
{
    use RefreshDatabase;

    private Company $company;
    private Store $storeA;
    private Store $storeB;

    protected function setUp(): void
    {
        parent::setUp();

        $this->company = Company::create(['name' => 'Tadaima Test']);
        $this->storeA = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda A', 'active' => true]);
        $this->storeB = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda B', 'active' => true]);
    }

    public function test_cajero_actualiza_el_tipo_de_cambio_y_queda_en_actividad(): void
    {
        $this->setRate('17.50');
        $cajero = $this->makeUser('caj@test.com', 'cajero', $this->storeA->id);

        $this->actingAs($cajero)
            ->putJson('/api/v1/settings/exchange_rate', ['value' => '18.2'])
            ->assertOk()
            ->assertJsonPath('data.value', '18.20');

        $this->assertSame('18.20', $this->currentRate());

        $log = SystemLog::where('action', ExchangeRateSetting::ACTION)->sole();
        $this->assertSame($cajero->id, $log->user_id);
        $this->assertSame('Tipo de cambio: $17.50 → $18.20', $log->description);
        $this->assertEquals(17.5, $log->meta['before']);
        $this->assertEquals(18.2, $log->meta['after']);
    }

    public function test_gerente_tambien_puede(): void
    {
        $gerente = $this->makeUser('ger@test.com', 'gerente', $this->storeB->id);

        $this->actingAs($gerente)
            ->putJson('/api/v1/settings/exchange_rate', ['value' => '19'])
            ->assertOk();

        $this->assertSame('19.00', $this->currentRate());
        $log = SystemLog::where('action', ExchangeRateSetting::ACTION)->sole();
        $this->assertSame('Tipo de cambio: $19.00', $log->description);
    }

    public function test_fuera_de_rango_o_no_numerico_no_se_guarda(): void
    {
        $this->setRate('17.50');
        $cajero = $this->makeUser('caj@test.com', 'cajero', $this->storeA->id);

        foreach (['1820', '0', '-3', 'abc', ''] as $bad) {
            $this->actingAs($cajero)
                ->putJson('/api/v1/settings/exchange_rate', ['value' => $bad])
                ->assertStatus(422);
        }

        $this->assertSame('17.50', $this->currentRate());
        $this->assertSame(0, SystemLog::where('action', ExchangeRateSetting::ACTION)->count());
    }

    public function test_mismo_valor_no_deja_registro(): void
    {
        $this->setRate('17.50');
        $cajero = $this->makeUser('caj@test.com', 'cajero', $this->storeA->id);

        $this->actingAs($cajero)
            ->putJson('/api/v1/settings/exchange_rate', ['value' => '17.5'])
            ->assertOk();

        $this->assertSame(0, SystemLog::where('action', ExchangeRateSetting::ACTION)->count());
    }

    public function test_guardado_en_lote_de_configuracion_usa_las_mismas_reglas(): void
    {
        $this->setRate('17.50');
        $admin = $this->makeUser('adm@test.com', 'admin', null);

        $this->actingAs($admin)
            ->putJson('/api/v1/settings', ['app_name' => 'Tadaima', 'exchange_rate' => '99'])
            ->assertStatus(422);
        $this->assertSame('17.50', $this->currentRate());

        $this->actingAs($admin)
            ->putJson('/api/v1/settings', ['app_name' => 'Tadaima', 'exchange_rate' => '18.456'])
            ->assertOk()
            ->assertJsonPath('data.exchange_rate', '18.46');

        $this->assertSame(1, SystemLog::where('action', ExchangeRateSetting::ACTION)->count());
    }

    public function test_aviso_en_vivo_a_cada_tienda_de_la_empresa(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('Realtime solo existe en Postgres.');
        }

        $otherCompany = Company::create(['name' => 'Otra']);
        $otherStore = Store::create(['company_id' => $otherCompany->id, 'name' => 'Ajena', 'active' => true]);

        DB::statement('create schema if not exists realtime');
        DB::statement('create table realtime.fake_sent (payload jsonb, event text, topic text, private boolean)');
        $this->installFakeSend('insert into realtime.fake_sent values (payload, event, topic, private);');

        $cajero = $this->makeUser('caj@test.com', 'cajero', $this->storeA->id);
        $this->actingAs($cajero)
            ->putJson('/api/v1/settings/exchange_rate', ['value' => '18.75'])
            ->assertOk();

        $sent = DB::table('realtime.fake_sent')->orderBy('topic')->get();
        $topics = $sent->pluck('topic')->sort()->values()->all();
        $expected = collect([$this->storeA->id, $this->storeB->id])
            ->map(fn ($id) => 'stock:store:' . $id)->sort()->values()->all();
        $this->assertSame($expected, $topics);
        $this->assertNotContains('stock:store:' . $otherStore->id, $topics);
        $this->assertSame('exchange_rate', $sent[0]->event);
        $this->assertTrue((bool) $sent[0]->private);
        $this->assertEquals(18.75, json_decode($sent[0]->payload, true)['rate']);
    }

    public function test_si_el_aviso_falla_el_tipo_de_cambio_se_guarda_igual(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('Realtime solo existe en Postgres.');
        }

        DB::statement('create schema if not exists realtime');
        $this->installFakeSend("raise exception 'realtime caido';");

        $cajero = $this->makeUser('caj@test.com', 'cajero', $this->storeA->id);
        $this->actingAs($cajero)
            ->putJson('/api/v1/settings/exchange_rate', ['value' => '18.10'])
            ->assertOk();

        $this->assertSame('18.10', $this->currentRate());
        $this->assertSame(1, SystemLog::where('action', ExchangeRateSetting::ACTION)->count());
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

    private function setRate(string $value): void
    {
        SystemSetting::updateOrCreate(
            ['company_id' => $this->company->id, 'key' => 'exchange_rate'],
            ['value' => $value]
        );
    }

    private function currentRate(): ?string
    {
        return SystemSetting::where('company_id', $this->company->id)->where('key', 'exchange_rate')->value('value');
    }

    private function makeUser(string $email, string $roleName, ?int $storeId): User
    {
        $user = User::create([
            'name' => $email, 'email' => $email, 'password' => bcrypt('password'),
            'company_id' => $this->company->id, 'store_id' => $storeId, 'active' => true,
        ]);

        $roleId = DB::table('roles')->where('name', $roleName)->value('id')
            ?? DB::table('roles')->insertGetId([
                'name' => $roleName, 'guard_name' => 'api',
                'created_at' => now(), 'updated_at' => now(),
            ]);

        DB::table('model_has_roles')->insert([
            'role_id' => $roleId, 'model_type' => User::class, 'model_id' => $user->id,
        ]);

        return $user;
    }
}
