<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Store;
use App\Models\User;
use App\Services\UserAccessService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * Anti-escalada en gestión de usuarios (2026-06-27). El cambio de Rubén abrió
 * a los gerentes la gestión de usuarios de su tienda; el backend store() y
 * assignRole() no tenían gate → un no-admin podía crear/promover a ADMIN por
 * API directa. Ahora: admin libre; gerente solo su tienda y NUNCA rol admin;
 * cajero no crea usuarios.
 */
class UserManagementEscalationTest extends TestCase
{
    use RefreshDatabase;

    private Company $company;
    private Store $storeA;
    private Store $storeB;
    private User $admin;
    private User $gerenteA;
    private User $cajeroA;
    private int $adminRoleId;
    private int $cajeroRoleId;

    protected function setUp(): void
    {
        parent::setUp();

        $this->company = Company::create(['name' => 'Tadaima Test']);
        $this->storeA = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda A', 'active' => true]);
        $this->storeB = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda B', 'active' => true]);

        $this->adminRoleId = $this->roleId('admin');
        $this->cajeroRoleId = $this->roleId('cajero');
        $this->roleId('gerente');

        $this->admin = $this->makeUser('admin@test.com', 'admin', null);
        $this->gerenteA = $this->makeUser('gerente.a@test.com', 'gerente', $this->storeA->id);
        $this->cajeroA = $this->makeUser('cajero.a@test.com', 'cajero', $this->storeA->id);
    }

    // ── store() ───────────────────────────────────────────────────────────────

    public function test_gerente_no_puede_crear_un_admin(): void
    {
        $this->actingAs($this->gerenteA)
            ->postJson('/api/v1/users', [
                'name' => 'Hacker', 'email' => 'hacker@test.com', 'password' => 'password123',
                'store_id' => $this->storeA->id, 'role_id' => $this->adminRoleId,
            ])
            ->assertForbidden();

        $this->assertDatabaseMissing('users', ['email' => 'hacker@test.com']);
    }

    public function test_gerente_crea_cajero_de_su_tienda(): void
    {
        $this->actingAs($this->gerenteA)
            ->postJson('/api/v1/users', [
                'name' => 'Nuevo Cajero', 'email' => 'cajero.nuevo@test.com', 'password' => 'password123',
                'store_id' => $this->storeA->id, 'role_id' => $this->cajeroRoleId,
            ])
            ->assertCreated();
    }

    public function test_gerente_no_crea_usuario_de_otra_tienda(): void
    {
        $this->actingAs($this->gerenteA)
            ->postJson('/api/v1/users', [
                'name' => 'Ajeno', 'email' => 'ajeno@test.com', 'password' => 'password123',
                'store_id' => $this->storeB->id, 'role_id' => $this->cajeroRoleId,
            ])
            ->assertForbidden();
    }

    public function test_cajero_no_puede_crear_usuarios(): void
    {
        $this->actingAs($this->cajeroA)
            ->postJson('/api/v1/users', [
                'name' => 'X', 'email' => 'x@test.com', 'password' => 'password123',
                'store_id' => $this->storeA->id, 'role_id' => $this->cajeroRoleId,
            ])
            ->assertForbidden();
    }

    public function test_admin_si_puede_crear_admin(): void
    {
        $this->actingAs($this->admin)
            ->postJson('/api/v1/users', [
                'name' => 'Otro Admin', 'email' => 'admin2@test.com', 'password' => 'password123',
                'role_id' => $this->adminRoleId,
            ])
            ->assertCreated();
    }

    // ── assignRole() ────────────────────────────────────────────────────────────

    public function test_gerente_no_puede_promover_a_admin(): void
    {
        $target = $this->makeUser('target@test.com', 'cajero', $this->storeA->id);

        $this->actingAs($this->gerenteA)
            ->postJson("/api/v1/users/{$target->id}/roles", ['role_id' => $this->adminRoleId])
            ->assertForbidden();
    }

    public function test_gerente_cambia_rol_de_cajero_de_su_tienda(): void
    {
        $target = $this->makeUser('target2@test.com', 'cajero', $this->storeA->id);

        $this->actingAs($this->gerenteA)
            ->postJson("/api/v1/users/{$target->id}/roles", ['role_id' => $this->roleId('gerente')])
            ->assertOk();
    }

    public function test_gerente_no_cambia_rol_de_otra_tienda(): void
    {
        $target = $this->makeUser('targetB@test.com', 'cajero', $this->storeB->id);

        $this->actingAs($this->gerenteA)
            ->postJson("/api/v1/users/{$target->id}/roles", ['role_id' => $this->cajeroRoleId])
            ->assertForbidden();
    }

    // ── Siempre queda un administrador activo (2026-12-29) ─────────────────────

    public function test_admin_no_desactiva_su_propia_cuenta_al_editarla(): void
    {
        $this->makeUser('admin2@test.com', 'admin', null);
        $this->admin->createToken('pos-token');

        $this->actingAs($this->admin)
            ->putJson("/api/v1/users/{$this->admin->id}", ['name' => 'Otro Nombre', 'active' => false])
            ->assertStatus(422)
            ->assertJsonPath('error', 'No puedes desactivar tu propio usuario.');

        $fresh = $this->admin->fresh();
        $this->assertTrue($fresh->active);
        $this->assertSame('admin@test.com', $fresh->name);
        $this->assertSame(1, $fresh->tokens()->count());
    }

    /** La pantalla manda `active: true` aunque solo cambies tu nombre. */
    public function test_admin_edita_su_propia_cuenta_como_siempre(): void
    {
        $this->actingAs($this->admin)
            ->putJson("/api/v1/users/{$this->admin->id}", ['name' => 'Otro Nombre', 'active' => true])
            ->assertOk()
            ->assertJsonPath('data.name', 'Otro Nombre');
    }

    public function test_el_ultimo_admin_activo_no_se_queda_sin_su_rol(): void
    {
        // Otro administrador, pero desactivado: no cuenta.
        $this->makeUser('admin.baja@test.com', 'admin', null)->update(['active' => false]);

        $this->actingAs($this->admin)
            ->postJson("/api/v1/users/{$this->admin->id}/roles", ['role_id' => $this->cajeroRoleId])
            ->assertStatus(422)
            ->assertJsonPath('error', 'Debe quedar al menos un administrador activo.');
        $this->actingAs($this->admin)
            ->deleteJson("/api/v1/users/{$this->admin->id}/roles/{$this->adminRoleId}")
            ->assertStatus(422);

        $this->assertSame(['admin'], $this->admin->fresh()->roles);
        $this->assertDatabaseMissing('system_logs', ['action' => 'user.role_removed']);
    }

    public function test_con_otro_admin_activo_si_puede_cambiar_de_rol(): void
    {
        $this->makeUser('admin2@test.com', 'admin', null);

        $this->actingAs($this->admin)
            ->postJson("/api/v1/users/{$this->admin->id}/roles", ['role_id' => $this->cajeroRoleId])
            ->assertOk()
            ->assertJsonPath('data.roles', ['cajero']);
    }

    public function test_un_admin_ya_desactivado_si_puede_perder_su_rol(): void
    {
        $baja = $this->makeUser('admin.baja@test.com', 'admin', null);
        $baja->update(['active' => false]);

        $this->actingAs($this->admin)
            ->deleteJson("/api/v1/users/{$baja->id}/roles/{$this->adminRoleId}")
            ->assertOk()
            ->assertJsonPath('data.roles', []);
    }

    /** El servicio se niega por sí solo, sin depender de lo que revise el controlador. */
    public function test_el_servicio_no_desactiva_al_ultimo_admin_activo(): void
    {
        $this->admin->createToken('pos-token');
        $access = app(UserAccessService::class);
        $attempts = [
            'eliminar' => fn () => $access->deactivate($this->admin),
            'editar' => fn () => $access->update($this->admin, ['name' => 'Otro Nombre', 'active' => false]),
        ];

        foreach ($attempts as $path => $turnOff) {
            try {
                $turnOff();
                $this->fail("Debió negarse a desactivar al último administrador activo ({$path}).");
            } catch (\DomainException $e) {
                $this->assertSame('Debe quedar al menos un administrador activo.', $e->getMessage());
            }
        }

        $fresh = $this->admin->fresh();
        $this->assertTrue($fresh->active);
        $this->assertSame('admin@test.com', $fresh->name);
        $this->assertSame(1, $fresh->tokens()->count());
    }

    /** Otra petición pudo cambiar la cuenta después de leerla: manda lo que dice la base. */
    public function test_el_ultimo_admin_se_revisa_con_lo_que_dice_la_base(): void
    {
        $readBefore = User::findOrFail($this->cajeroA->id);
        $this->assertFalse($readBefore->isAdminRole()); // su rol de antes queda en memoria
        DB::table('model_has_roles')->where('model_id', $readBefore->id)->update(['role_id' => $this->adminRoleId]);
        DB::table('users')->where('id', $this->admin->id)->update(['active' => false]);

        try {
            app(UserAccessService::class)->deactivate($readBefore);
            $this->fail('Debió negarse: ya es el único administrador activo.');
        } catch (\DomainException $e) {
            $this->assertSame('Debe quedar al menos un administrador activo.', $e->getMessage());
        }

        $this->assertTrue($readBefore->fresh()->active);
    }

    // ── removeRole(): mismo permiso que asignar ────────────────────────────────

    public function test_quitar_un_rol_pide_el_mismo_permiso_que_asignarlo(): void
    {
        $cajeroB = $this->makeUser('cajero.b@test.com', 'cajero', $this->storeB->id);

        foreach ([[$this->cajeroA, $this->admin, 'admin'], [$this->gerenteA, $this->admin, 'admin'], [$this->gerenteA, $cajeroB, 'cajero']] as [$actor, $target, $role]) {
            $this->actingAs($actor)
                ->deleteJson("/api/v1/users/{$target->id}/roles/{$this->roleId($role)}")
                ->assertForbidden();
            $this->assertSame([$role], $target->fresh()->roles);
        }

        $this->actingAs($this->gerenteA)
            ->deleteJson("/api/v1/users/{$this->cajeroA->id}/roles/{$this->cajeroRoleId}")
            ->assertOk()
            ->assertJsonPath('data.roles', []);
    }

    // ── Renombrar roles: el permiso sale del nombre ────────────────────────────

    public function test_solo_un_admin_renombra_roles(): void
    {
        foreach ([$this->cajeroA, $this->gerenteA] as $actor) {
            $this->actingAs($actor)
                ->putJson("/api/v1/roles/{$this->cajeroRoleId}", ['name' => 'otro'])
                ->assertForbidden();
        }
        $this->assertDatabaseHas('roles', ['id' => $this->cajeroRoleId, 'name' => 'cajero']);

        $almacen = $this->roleId('almacen');
        $this->actingAs($this->admin)
            ->putJson("/api/v1/roles/{$almacen}", ['name' => 'bodega'])
            ->assertOk()
            ->assertJsonPath('data.name', 'bodega');
    }

    public function test_el_rol_de_administrador_no_cambia_de_nombre(): void
    {
        $this->actingAs($this->admin)
            ->putJson("/api/v1/roles/{$this->adminRoleId}", ['name' => 'jefe'])
            ->assertStatus(422);

        $this->assertDatabaseHas('roles', ['id' => $this->adminRoleId, 'name' => 'admin']);
    }

    // ── Helpers ─────────────────────────────────────────────────────────────────

    private function roleId(string $name): int
    {
        return DB::table('roles')->where('name', $name)->value('id')
            ?? DB::table('roles')->insertGetId([
                'name' => $name, 'guard_name' => 'api',
                'created_at' => now(), 'updated_at' => now(),
            ]);
    }

    private function makeUser(string $email, string $roleName, ?int $storeId): User
    {
        $user = User::create([
            'name' => $email, 'email' => $email, 'password' => bcrypt('password'),
            'company_id' => $this->company->id, 'store_id' => $storeId, 'active' => true,
        ]);

        DB::table('model_has_roles')->insert([
            'role_id' => $this->roleId($roleName), 'model_type' => User::class, 'model_id' => $user->id,
        ]);

        return $user;
    }
}
