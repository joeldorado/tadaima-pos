<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Store;
use App\Models\SystemSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Quién escribe en /settings (2026-12-14). Antes cualquier usuario autenticado
 * escribía cualquier llave que no fuera catalog_*: un cajero podía darse permisos
 * de precio (`price_permissions`) o prender `maintenance_mode` desde el API.
 * Ahora: `exchange_rate` cualquier rol, `catalog_*` admin o can_edit_catalog,
 * todo lo demás solo admin.
 */
class SettingsWriteGateTest extends TestCase
{
    use RefreshDatabase;

    private Company $company;
    private Store $store;

    protected function setUp(): void
    {
        parent::setUp();

        $this->company = Company::create(['name' => 'Tadaima Test']);
        $this->store = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda A', 'active' => true]);
    }

    /** @return array<string, array{string, string}> */
    public static function nonAdminAndAdminOnlyKey(): array
    {
        return [
            'cajero · price_permissions' => ['cajero', 'price_permissions'],
            'cajero · maintenance_mode' => ['cajero', 'maintenance_mode'],
            'gerente · price_permissions' => ['gerente', 'price_permissions'],
            'gerente · maintenance_mode' => ['gerente', 'maintenance_mode'],
        ];
    }

    #[DataProvider('nonAdminAndAdminOnlyKey')]
    public function test_no_admin_no_escribe_llaves_de_admin_una_por_una(string $role, string $key): void
    {
        $this->setKv($key, 'original');
        $user = $this->makeUser("{$role}@test.com", $role);

        $this->actingAs($user)
            ->putJson("/api/v1/settings/{$key}", ['value' => 'hackeado'])
            ->assertForbidden();

        $this->assertSame('original', $this->kv($key));
    }

    #[DataProvider('nonAdminAndAdminOnlyKey')]
    public function test_no_admin_no_escribe_llaves_de_admin_en_lote(string $role, string $key): void
    {
        $this->setKv($key, 'original');
        $user = $this->makeUser("{$role}@test.com", $role);

        $this->actingAs($user)
            ->putJson('/api/v1/settings', [$key => 'hackeado'])
            ->assertForbidden();

        $this->assertSame('original', $this->kv($key));
    }

    public function test_lote_con_una_llave_de_admin_se_rechaza_completo(): void
    {
        $this->setKv('exchange_rate', '17.50');
        $cajero = $this->makeUser('caj@test.com', 'cajero');

        // exchange_rate sí se permite, pero colado con price_permissions no pasa nada del lote.
        $this->actingAs($cajero)
            ->putJson('/api/v1/settings', ['exchange_rate' => '19', 'price_permissions' => '{}'])
            ->assertForbidden();

        $this->assertSame('17.50', $this->kv('exchange_rate'));
        $this->assertNull($this->kv('price_permissions'));
    }

    public function test_admin_escribe_llaves_de_admin(): void
    {
        $admin = $this->makeUser('admin@test.com', 'admin');

        $this->actingAs($admin)
            ->putJson('/api/v1/settings/price_permissions', ['value' => '{"gerente":["1"]}'])
            ->assertOk();
        $this->assertSame('{"gerente":["1"]}', $this->kv('price_permissions'));

        $this->actingAs($admin)
            ->putJson('/api/v1/settings', ['maintenance_mode' => '1', 'app_name' => 'Tadaima'])
            ->assertOk();
        $this->assertSame('1', $this->kv('maintenance_mode'));
        $this->assertSame('Tadaima', $this->kv('app_name'));
    }

    public function test_cajero_si_escribe_el_tipo_de_cambio(): void
    {
        $cajero = $this->makeUser('caj@test.com', 'cajero');

        $this->actingAs($cajero)
            ->putJson('/api/v1/settings/exchange_rate', ['value' => '18.40'])
            ->assertOk();
        $this->assertSame('18.40', $this->kv('exchange_rate'));

        $this->actingAs($cajero)
            ->putJson('/api/v1/settings', ['exchange_rate' => '18.5'])
            ->assertOk();
        $this->assertSame('18.50', $this->kv('exchange_rate'));
    }

    public function test_gerente_con_can_edit_catalog_escribe_catalog_pero_no_llaves_de_admin(): void
    {
        $gerente = $this->makeUser('ger@test.com', 'gerente');
        $gerente->forceFill(['can_edit_catalog' => true])->save();

        $this->actingAs($gerente)
            ->putJson('/api/v1/settings', ['catalog_theme' => 'navidad'])
            ->assertOk();
        $this->assertSame('navidad', $this->kv('catalog_theme'));

        $this->actingAs($gerente)
            ->putJson('/api/v1/settings', ['catalog_theme' => 'muertos', 'maintenance_mode' => '1'])
            ->assertForbidden();
        $this->assertSame('navidad', $this->kv('catalog_theme'));
        $this->assertNull($this->kv('maintenance_mode'));
    }

    // ── Helpers ──────────────────────────────────────────────────────────────

    private function setKv(string $key, string $value): void
    {
        SystemSetting::updateOrCreate(
            ['company_id' => $this->company->id, 'key' => $key],
            ['value' => $value]
        );
    }

    private function kv(string $key): ?string
    {
        return SystemSetting::where('company_id', $this->company->id)->where('key', $key)->value('value');
    }

    private function makeUser(string $email, string $roleName): User
    {
        $user = User::create([
            'name' => $email, 'email' => $email, 'password' => bcrypt('password'),
            'company_id' => $this->company->id, 'store_id' => $this->store->id, 'active' => true,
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
