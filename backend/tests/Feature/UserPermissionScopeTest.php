<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Permission;
use App\Models\Store;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * En Usuarios y Roles cada quien hace solo lo que le toca (2026-12-29):
 *
 *  - Costos, catálogo, promos y empresa de una cuenta los decide el servidor, salvo
 *    que quien la crea sea administrador. Nadie da un permiso de promos que no tiene.
 *  - Lo que el admin ya dio o quitó a una cuenta no cambia con el uso diario.
 *  - La ficha de un usuario sigue la misma regla de tienda que el listado.
 *  - Crear roles y cambiar sus permisos es solo del administrador.
 *  - «Es de mi tienda» exige tener tienda: dos cuentas sin tienda no son de la misma.
 *
 * El cierre de sesiones al cambiar la contraseña está en PasswordChangeSessionsTest.
 */
class UserPermissionScopeTest extends TestCase
{
    use RefreshDatabase;

    private const SPRITES = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';

    private Company $company;

    private Store $storeA;

    private Store $storeB;

    private User $admin;

    private User $gerenteA;

    private User $cajeroA;

    private User $cajeroB;

    private User $gerenteSinTienda;

    private User $cajeroSinTienda;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('local');

        $this->company = Company::create(['name' => 'Tadaima Test']);
        $this->storeA = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda A', 'active' => true]);
        $this->storeB = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda B', 'active' => true]);

        $this->admin = $this->makeUser('admin@test.com', 'admin', null);
        $this->gerenteA = $this->makeUser('gerente.a@test.com', 'gerente', $this->storeA->id);
        $this->cajeroA = $this->makeUser('cajero.a@test.com', 'cajero', $this->storeA->id);
        $this->cajeroB = $this->makeUser('cajero.b@test.com', 'cajero', $this->storeB->id);
        $this->gerenteSinTienda = $this->makeUser('gerente.x@test.com', 'gerente', null);
        $this->cajeroSinTienda = $this->makeUser('cajero.x@test.com', 'cajero', null);
    }

    // ── Crear una cuenta ──────────────────────────────────────────────────────

    public function test_si_la_crea_un_gerente_los_permisos_y_la_empresa_los_decide_el_servidor(): void
    {
        $otraEmpresa = Company::create(['name' => 'Otra Empresa']);

        $cajero = $this->createUserAs($this->gerenteA, 'cajero', [
            'company_id' => $otraEmpresa->id,
            'can_view_cost' => true, 'can_edit_catalog' => true, 'can_manage_promos' => true,
        ]);

        $this->assertFalse($cajero->can_view_cost);
        $this->assertFalse($cajero->can_edit_catalog);
        $this->assertFalse($cajero->can_manage_promos);
        $this->assertSame($this->company->id, $cajero->company_id);
        $this->assertSame($this->storeA->id, $cajero->store_id);
    }

    /** Promos sale del rol, también cuando el gerente manda lo contrario. */
    public function test_un_gerente_creado_por_otro_nace_con_promos_y_sin_costos(): void
    {
        $gerente = $this->createUserAs($this->gerenteA, 'gerente', [
            'can_view_cost' => true, 'can_manage_promos' => false,
        ]);

        $this->assertTrue($gerente->can_manage_promos);
        $this->assertFalse($gerente->can_view_cost);
    }

    public function test_el_admin_si_los_elige_al_crear(): void
    {
        $otraEmpresa = Company::create(['name' => 'Otra Empresa']);

        $gerente = $this->createUserAs($this->admin, 'gerente', [
            'company_id' => $otraEmpresa->id,
            'can_view_cost' => true, 'can_edit_catalog' => true, 'can_manage_promos' => false,
        ]);

        $this->assertTrue($gerente->can_view_cost);
        $this->assertTrue($gerente->can_edit_catalog);
        $this->assertFalse($gerente->can_manage_promos);
        $this->assertSame($otraEmpresa->id, $gerente->company_id);
    }

    // ── Promos: nadie da un permiso que no tiene (2026-12-30) ─────────────────

    public function test_un_gerente_sin_promos_no_las_da_al_crear_otra_cuenta(): void
    {
        $this->gerenteA->update(['can_manage_promos' => false]);

        $gerente = $this->createUserAs($this->gerenteA, 'gerente', ['can_manage_promos' => true]);

        $this->assertTrue($gerente->hasRole('gerente'));
        $this->assertFalse($gerente->can_manage_promos);
    }

    /** @return array<string, array{bool}> */
    public static function interruptor(): array
    {
        return ['encendido' => [true], 'apagado' => [false]];
    }

    /** Un cajero con el interruptor encendido no lo podía usar: su rol no lo deja. */
    #[DataProvider('interruptor')]
    public function test_un_gerente_sin_promos_no_las_da_al_hacer_gerente_a_un_cajero(bool $cajero): void
    {
        $this->gerenteA->update(['can_manage_promos' => false]);
        $this->cajeroA->update(['can_manage_promos' => $cajero]);

        $this->assignRoleAs($this->gerenteA, $this->cajeroA, 'gerente');

        $this->assertTrue($this->cajeroA->fresh()->hasRole('gerente'));
        $this->assertFalse($this->cajeroA->fresh()->can_manage_promos);
        $this->assertFalse($this->lastRoleLog($this->cajeroA)['can_manage_promos']);
    }

    public function test_quitar_y_volver_a_dar_el_rol_no_regresa_las_promos_que_quito_el_admin(): void
    {
        $otro = $this->makeUser('gerente.a2@test.com', 'gerente', $this->storeA->id);
        $otro->update(['can_manage_promos' => false]);
        $this->gerenteA->update(['can_manage_promos' => false]);

        $this->actingAs($this->gerenteA)
            ->deleteJson("/api/v1/users/{$otro->id}/roles/{$this->roleId('gerente')}")
            ->assertOk();
        $this->assignRoleAs($this->gerenteA, $otro, 'gerente');

        $this->assertFalse($otro->fresh()->can_manage_promos);
    }

    public function test_quien_maneja_promos_las_sigue_dando_con_el_rol(): void
    {
        $this->assignRoleAs($this->gerenteA, $this->cajeroA, 'gerente');
        $this->assignRoleAs($this->admin, $this->cajeroB, 'gerente');

        $this->assertTrue($this->cajeroA->fresh()->can_manage_promos);
        $this->assertTrue($this->cajeroB->fresh()->can_manage_promos);
        $this->assertTrue($this->lastRoleLog($this->cajeroA)['can_manage_promos']);
    }

    // ── Lo que ya tiene cada cuenta se queda igual ────────────────────────────

    /**
     * Editar los datos, volver a guardar el mismo rol (la pantalla lo manda en cada
     * edición) y cambiar la contraseña no dan ni quitan permisos.
     */
    #[DataProvider('interruptor')]
    public function test_los_permisos_que_ya_tiene_una_cuenta_no_cambian_solos(bool $on): void
    {
        $permisos = ['can_view_cost' => $on, 'can_edit_catalog' => $on, 'can_manage_promos' => $on];
        $otro = $this->makeUser('gerente.a2@test.com', 'gerente', $this->storeA->id);
        $otro->update($permisos);

        foreach ([$this->gerenteA, $this->admin] as $actor) {
            // Quien edita tiene lo contrario: tampoco se lo contagia.
            $actor->update(['can_manage_promos' => ! $on]);
            $this->actingAs($actor)
                ->putJson("/api/v1/users/{$otro->id}", ['name' => 'Nombre Nuevo', 'active' => true, 'password' => 'otra-clave-123'])
                ->assertOk();
            $this->assignRoleAs($actor, $otro, 'gerente');

            $this->assertSame($permisos, $otro->fresh()->only(array_keys($permisos)));
            $this->assertSame($on, $this->lastRoleLog($otro)['can_manage_promos']);
        }
    }

    // ── Ver la ficha de un usuario ────────────────────────────────────────────

    /** @return array<string, array{string, string, int}> */
    public static function fichas(): array
    {
        return [
            'admin ve a cualquiera' => ['admin', 'cajeroB', 200],
            'gerente ve a los de su tienda' => ['gerenteA', 'cajeroA', 200],
            'cajero ve a los de su tienda' => ['cajeroA', 'gerenteA', 200],
            'gerente no ve a los de otra tienda' => ['gerenteA', 'cajeroB', 403],
            'gerente no ve a quien no tiene tienda' => ['gerenteA', 'admin', 403],
            'cajero no ve a los de otra tienda' => ['cajeroA', 'cajeroB', 403],
            'sin tienda no ve a otros sin tienda' => ['gerenteSinTienda', 'cajeroSinTienda', 403],
            'sin tienda sí ve la suya' => ['cajeroSinTienda', 'cajeroSinTienda', 200],
        ];
    }

    #[DataProvider('fichas')]
    public function test_la_ficha_sigue_la_regla_de_tienda(string $actor, string $target, int $status): void
    {
        $response = $this->actingAs($this->{$actor})
            ->getJson("/api/v1/users/{$this->{$target}->id}")
            ->assertStatus($status);

        $status === 200
            ? $response->assertJsonPath('data.id', $this->{$target}->id)
            : $response->assertJsonPath('success', false)->assertJsonMissingPath('data');
    }

    /** Lo que no sale en `GET /users` tampoco se abre por su id, y al revés. */
    public function test_la_ficha_y_el_listado_coinciden(): void
    {
        foreach ([$this->admin, $this->gerenteA, $this->cajeroA, $this->gerenteSinTienda] as $actor) {
            $listed = $this->actingAs($actor)->getJson('/api/v1/users')->assertOk()->json('data.*.id');

            foreach (User::whereKeyNot($actor->id)->get() as $target) {
                $this->actingAs($actor)
                    ->getJson("/api/v1/users/{$target->id}")
                    ->assertStatus(in_array($target->id, $listed, true) ? 200 : 403);
            }
        }
    }

    // ── Administrar cuentas ajenas ────────────────────────────────────────────

    /** @return array<string, array{string}> */
    public static function acciones(): array
    {
        return [
            'editar' => ['editar'],
            'desactivar' => ['desactivar'],
            'subir foto' => ['subir foto'],
            'elegir avatar' => ['elegir avatar'],
            'quitar foto' => ['quitar foto'],
        ];
    }

    #[DataProvider('acciones')]
    public function test_un_gerente_administra_solo_a_los_de_su_tienda(string $action): void
    {
        $this->assertCannot($action, $this->gerenteA, $this->cajeroB);
        $this->assertCannot($action, $this->gerenteA, $this->cajeroSinTienda);

        $this->actingAs($this->gerenteA)->perform($action, $this->cajeroA)->assertOk();
    }

    #[DataProvider('acciones')]
    public function test_un_gerente_sin_tienda_no_administra_a_nadie(string $action): void
    {
        $this->assertCannot($action, $this->gerenteSinTienda, $this->cajeroSinTienda);
        $this->assertCannot($action, $this->gerenteSinTienda, $this->cajeroA);
    }

    #[DataProvider('acciones')]
    public function test_un_cajero_no_administra_a_otros(string $action): void
    {
        $this->assertCannot($action, $this->cajeroA, $this->gerenteA);
        $this->assertCannot($action, $this->cajeroA, $this->cajeroB);
    }

    /** Un gerente edita nombre, correo, teléfono y dirección; lo demás no se mueve. */
    public function test_un_gerente_no_cambia_permisos_al_editar(): void
    {
        $this->actingAs($this->gerenteA)
            ->putJson("/api/v1/users/{$this->cajeroA->id}", [
                'name' => 'Nombre Nuevo', 'store_id' => $this->storeB->id, 'active' => false,
                'can_view_cost' => true, 'can_edit_catalog' => true, 'can_manage_promos' => true,
            ])
            ->assertOk();

        $cajero = $this->cajeroA->fresh();
        $this->assertSame('Nombre Nuevo', $cajero->name);
        $this->assertSame($this->storeA->id, $cajero->store_id);
        $this->assertTrue($cajero->active);
        $this->assertFalse($cajero->can_view_cost);
        $this->assertFalse($cajero->can_edit_catalog);
        $this->assertFalse($cajero->can_manage_promos);
    }

    // ── Roles ─────────────────────────────────────────────────────────────────

    public function test_solo_el_admin_crea_roles_y_cambia_sus_permisos(): void
    {
        $permission = Permission::create(['name' => 'ver-reportes']);
        $roleId = $this->roleId('cajero');

        foreach ([$this->gerenteA, $this->cajeroA] as $actor) {
            $this->actingAs($actor)->postJson('/api/v1/roles', ['name' => 'supervisor'])->assertForbidden();
            $this->actingAs($actor)
                ->postJson("/api/v1/roles/{$roleId}/permissions", ['permissions' => [$permission->id]])
                ->assertForbidden();
        }
        $this->assertDatabaseMissing('roles', ['name' => 'supervisor']);
        $this->assertDatabaseCount('role_has_permissions', 0);

        $this->actingAs($this->admin)->postJson('/api/v1/roles', ['name' => 'supervisor'])->assertCreated();
        $this->actingAs($this->admin)
            ->postJson("/api/v1/roles/{$roleId}/permissions", ['permissions' => [$permission->id]])
            ->assertOk();
        $this->assertDatabaseHas('roles', ['name' => 'supervisor']);
        $this->assertDatabaseHas('role_has_permissions', ['role_id' => $roleId, 'permission_id' => $permission->id]);
    }

    // ── Validación ────────────────────────────────────────────────────────────

    /** @return array<string, array{string}> */
    public static function interruptores(): array
    {
        return [
            'activa' => ['active'],
            'costos' => ['can_view_cost'],
            'catálogo' => ['can_edit_catalog'],
            'promos' => ['can_manage_promos'],
        ];
    }

    /** Son sí o no: vacío responde 422 y no se guarda nada. */
    #[DataProvider('interruptores')]
    public function test_un_interruptor_vacio_se_rechaza_al_editar(string $field): void
    {
        $this->actingAs($this->admin)
            ->putJson("/api/v1/users/{$this->cajeroA->id}", ['name' => 'Nombre Nuevo', $field => null])
            ->assertStatus(422)
            ->assertJsonValidationErrors($field);

        $this->assertSame('cajero.a@test.com', $this->cajeroA->fresh()->name);
    }

    #[DataProvider('interruptores')]
    public function test_un_interruptor_vacio_se_rechaza_al_crear(string $field): void
    {
        $this->actingAs($this->admin)
            ->postJson('/api/v1/users', [
                'name' => 'Cuenta Nueva', 'email' => 'nueva@test.com', 'password' => 'password123',
                'store_id' => $this->storeA->id, 'role_id' => $this->roleId('cajero'), $field => null,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors($field);

        $this->assertDatabaseMissing('users', ['email' => 'nueva@test.com']);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    /** @param  array<string, mixed>  $extra */
    private function createUserAs(User $actor, string $roleName, array $extra): User
    {
        $id = $this->actingAs($actor)
            ->postJson('/api/v1/users', [
                'name' => 'Cuenta Nueva', 'email' => 'nueva@test.com', 'password' => 'password123',
                'store_id' => $this->storeA->id, 'role_id' => $this->roleId($roleName), ...$extra,
            ])
            ->assertCreated()
            ->json('data.id');

        return User::findOrFail($id);
    }

    private function assignRoleAs(User $actor, User $target, string $roleName): void
    {
        $this->actingAs($actor)
            ->postJson("/api/v1/users/{$target->id}/roles", ['role_id' => $this->roleId($roleName)])
            ->assertOk();
    }

    /** @return array<string, mixed> lo que quedó en Actividad del último cambio de rol */
    private function lastRoleLog(User $target): array
    {
        $meta = DB::table('system_logs')
            ->where('action', 'user.role_assigned')->where('entity_id', $target->id)
            ->orderByDesc('id')->value('meta');

        return json_decode((string) $meta, true, flags: JSON_THROW_ON_ERROR);
    }

    /** 403 y la cuenta queda idéntica. */
    private function assertCannot(string $action, User $actor, User $target): void
    {
        $before = $target->fresh()->getAttributes();

        $this->actingAs($actor)->perform($action, $target)->assertForbidden();

        $this->assertSame($before, $target->fresh()->getAttributes());
    }

    private function perform(string $action, User $target): TestResponse
    {
        $url = "/api/v1/users/{$target->id}";

        return match ($action) {
            'editar' => $this->putJson($url, ['name' => 'Nombre Nuevo']),
            'desactivar' => $this->deleteJson($url),
            'subir foto' => $this->postJson("{$url}/avatar", ['image' => UploadedFile::fake()->image('foto.jpg')]),
            'elegir avatar' => $this->putJson("{$url}/avatar/external", ['url' => self::SPRITES.'25.png']),
            'quitar foto' => $this->deleteJson("{$url}/avatar"),
        };
    }

    private function makeUser(string $email, string $roleName, ?int $storeId): User
    {
        $user = User::create([
            'name' => $email, 'email' => $email, 'password' => 'password123',
            'company_id' => $this->company->id, 'store_id' => $storeId, 'active' => true,
            'can_manage_promos' => $roleName !== 'cajero', 'avatar_url' => self::SPRITES.'1.png',
        ]);
        DB::table('model_has_roles')->insert([
            'role_id' => $this->roleId($roleName), 'model_type' => User::class, 'model_id' => $user->id,
        ]);

        return $user;
    }

    private function roleId(string $name): int
    {
        return (int) (DB::table('roles')->where('name', $name)->value('id')
            ?? DB::table('roles')->insertGetId([
                'name' => $name, 'guard_name' => 'api', 'created_at' => now(), 'updated_at' => now(),
            ]));
    }
}
