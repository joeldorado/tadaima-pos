<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Store;
use App\Models\UsCustomer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Acceso de una cuenta desactivada (2026-12-29): no entra, sus sesiones se
 * cierran al desactivarla y un token que siguiera vivo responde 401. Reactivarla
 * la deja entrar otra vez, con su contraseña.
 *
 * Aquí cada petición entra con un token REAL: `actingAs()` se salta el guard de
 * Sanctum, que es justo lo que se prueba.
 */
class InactiveUserAccessTest extends TestCase
{
    use RefreshDatabase;

    private const PASSWORD = 'clave-de-prueba';

    private Company $company;
    private Store $storeA;
    private Store $storeB;
    private User $admin;
    private User $gerenteA;
    private User $cajeroA;

    protected function setUp(): void
    {
        parent::setUp();

        $this->company = Company::create(['name' => 'Tadaima Test']);
        $this->storeA = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda A', 'active' => true]);
        $this->storeB = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda B', 'active' => true]);

        $this->admin = $this->makeUser('admin@test.com', 'admin', null);
        $this->gerenteA = $this->makeUser('gerente.a@test.com', 'gerente', $this->storeA->id);
        $this->cajeroA = $this->makeUser('cajero.a@test.com', 'cajero', $this->storeA->id);
    }

    // ── Entrar ────────────────────────────────────────────────────────────────

    public function test_cuenta_activa_entra_como_siempre(): void
    {
        $this->login($this->cajeroA->email, self::PASSWORD)
            ->assertOk()
            ->assertJsonPath('data.user.id', $this->cajeroA->id);

        $this->assertSame(1, $this->cajeroA->tokens()->count());
    }

    public function test_cuenta_desactivada_con_su_contrasena_no_entra_y_se_le_dice_por_que(): void
    {
        $this->turnOff($this->cajeroA);

        $response = $this->login($this->cajeroA->email, self::PASSWORD)
            ->assertForbidden()
            ->assertJsonPath('success', false)
            ->assertJsonMissingPath('data');

        $this->assertStringContainsString('desactivada', $response->json('error'));
        $this->assertSame(0, $this->cajeroA->tokens()->count());
    }

    /** Con la contraseña mala no se distingue si la cuenta existe ni si está activa. */
    public function test_con_la_contrasena_mala_el_mensaje_es_el_de_siempre(): void
    {
        $this->turnOff($this->cajeroA);

        $deactivated = $this->login($this->cajeroA->email, 'otra-clave')->assertUnauthorized();
        $active = $this->login($this->gerenteA->email, 'otra-clave')->assertUnauthorized();
        $unknown = $this->login('nadie@test.com', 'otra-clave')->assertUnauthorized();

        $this->assertSame('Credenciales incorrectas.', $deactivated->json('error'));
        $this->assertSame($active->json(), $deactivated->json());
        $this->assertSame($unknown->json(), $deactivated->json());
    }

    // ── Desactivar cierra sus sesiones ────────────────────────────────────────

    public function test_eliminar_cierra_todas_sus_sesiones_y_solo_las_suyas(): void
    {
        $caja = $this->tokenFor($this->cajeroA);
        $telefono = $this->tokenFor($this->cajeroA);
        $gerente = $this->tokenFor($this->gerenteA);
        $this->usingToken($caja)->getJson('/api/v1/auth/me')->assertOk();

        $this->usingToken($this->tokenFor($this->admin))
            ->deleteJson("/api/v1/users/{$this->cajeroA->id}")
            ->assertOk();

        $this->assertFalse($this->cajeroA->fresh()->active);
        $this->assertSame(0, $this->cajeroA->tokens()->count());
        $this->usingToken($caja)->getJson('/api/v1/auth/me')->assertUnauthorized();
        $this->usingToken($telefono)->getJson('/api/v1/auth/me')->assertUnauthorized();
        $this->usingToken($gerente)->getJson('/api/v1/auth/me')->assertOk();
    }

    public function test_desactivar_desde_la_edicion_cierra_todas_sus_sesiones(): void
    {
        $token = $this->tokenFor($this->cajeroA);

        $this->usingToken($this->tokenFor($this->admin))
            ->putJson("/api/v1/users/{$this->cajeroA->id}", ['active' => false])
            ->assertOk()
            ->assertJsonPath('data.active', false);

        $this->assertSame(0, $this->cajeroA->tokens()->count());
        $this->usingToken($token)->getJson('/api/v1/auth/me')->assertUnauthorized();
    }

    /** La pantalla de Usuarios manda `active` en cada guardado, cambie o no. */
    public function test_editar_otros_datos_no_le_cierra_la_sesion(): void
    {
        $token = $this->tokenFor($this->cajeroA);

        $this->usingToken($this->tokenFor($this->admin))
            ->putJson("/api/v1/users/{$this->cajeroA->id}", ['name' => 'Nombre Nuevo', 'active' => true])
            ->assertOk();

        $this->usingToken($token)->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('data.name', 'Nombre Nuevo');
    }

    /** Las cuentas que ya estaban inactivas se limpian con el mismo botón. */
    public function test_eliminar_una_cuenta_ya_inactiva_tambien_borra_sus_tokens(): void
    {
        $this->tokenFor($this->cajeroA);
        $this->turnOff($this->cajeroA);

        $this->usingToken($this->tokenFor($this->admin))
            ->deleteJson("/api/v1/users/{$this->cajeroA->id}")
            ->assertOk();

        $this->assertSame(0, $this->cajeroA->tokens()->count());
    }

    // ── Un token que siguiera vivo ────────────────────────────────────────────

    public function test_token_vivo_de_una_cuenta_inactiva_responde_401(): void
    {
        $token = $this->tokenFor($this->cajeroA);
        $this->turnOff($this->cajeroA);

        $this->usingToken($token)->getJson('/api/v1/auth/me')
            ->assertUnauthorized()
            ->assertExactJson(['success' => false, 'error' => 'No autenticado.']);
        $this->usingToken($token)->postJson('/api/v1/cash/open', ['opening_cash' => 100])->assertUnauthorized();

        $this->assertNull($this->cajeroA->tokens()->value('last_used_at'));
        $this->assertDatabaseCount('cash_register_sessions', 0);
    }

    /** Cada consulta es un viaje a la base (AGENTS.md, reglas 12 y 13). */
    public function test_revisar_si_la_cuenta_esta_activa_no_agrega_consultas(): void
    {
        $this->freezeSecond(); // al cambiar de segundo, Sanctum escribe last_used_at: una consulta más
        $token = $this->tokenFor($this->cajeroA);
        $this->usingToken($token)->getJson('/api/v1/auth/me')->assertOk(); // deja escrito last_seen_at

        $withCheck = $this->queriesForMe($token);

        $check = Sanctum::$accessTokenAuthenticationCallback;
        $this->assertNotNull($check);
        try {
            Sanctum::$accessTokenAuthenticationCallback = null;
            $withoutCheck = $this->queriesForMe($token);
        } finally {
            Sanctum::$accessTokenAuthenticationCallback = $check;
        }

        $this->assertSame($withoutCheck, $withCheck);
    }

    public function test_los_clientes_de_la_tienda_us_entran_igual(): void
    {
        $token = UsCustomer::factory()->create()->createToken('us-customer')->plainTextToken;

        $this->usingToken($token)->getJson('/api/v1/us/account/me')->assertOk();
        $this->usingToken($token)->getJson('/api/v1/auth/me')->assertUnauthorized();
    }

    // ── Reactivar ─────────────────────────────────────────────────────────────

    public function test_reactivar_deja_entrar_otra_vez_sin_revivir_sesiones_viejas(): void
    {
        $old = $this->tokenFor($this->cajeroA);
        $this->turnOff($this->cajeroA);

        $this->usingToken($this->tokenFor($this->admin))
            ->putJson("/api/v1/users/{$this->cajeroA->id}", ['active' => true])
            ->assertOk()
            ->assertJsonPath('data.active', true);

        $new = $this->login($this->cajeroA->email, self::PASSWORD)->assertOk()->json('data.token');
        $this->usingToken($new)->getJson('/api/v1/auth/me')->assertOk();
        $this->usingToken($old)->getJson('/api/v1/auth/me')->assertUnauthorized();
    }

    // ── Quién puede desactivar a quién ────────────────────────────────────────

    public function test_gerente_desactiva_a_un_cajero_de_su_tienda_y_le_cierra_la_sesion(): void
    {
        $token = $this->tokenFor($this->cajeroA);

        $this->usingToken($this->tokenFor($this->gerenteA))
            ->deleteJson("/api/v1/users/{$this->cajeroA->id}")
            ->assertOk();

        $this->usingToken($token)->getJson('/api/v1/auth/me')->assertUnauthorized();
    }

    public function test_gerente_no_desactiva_a_alguien_de_otra_tienda(): void
    {
        $cajeroB = $this->makeUser('cajero.b@test.com', 'cajero', $this->storeB->id);

        $this->assertCannotTurnOff($this->gerenteA, $cajeroB);
    }

    public function test_gerente_no_desactiva_a_un_administrador(): void
    {
        $adminDeTiendaA = $this->makeUser('admin.a@test.com', 'admin', $this->storeA->id);

        $this->assertCannotTurnOff($this->gerenteA, $adminDeTiendaA);
    }

    public function test_cajero_no_desactiva_a_nadie(): void
    {
        $companero = $this->makeUser('cajero.a2@test.com', 'cajero', $this->storeA->id);

        $this->assertCannotTurnOff($this->cajeroA, $companero);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    /** 403 por las dos vías, la cuenta sigue activa y su sesión sigue abierta. */
    private function assertCannotTurnOff(User $actor, User $target): void
    {
        $targetToken = $this->tokenFor($target);
        $actorToken = $this->tokenFor($actor);

        $this->usingToken($actorToken)->deleteJson("/api/v1/users/{$target->id}")->assertForbidden();
        $this->usingToken($actorToken)->putJson("/api/v1/users/{$target->id}", ['active' => false])->assertForbidden();

        $this->assertTrue($target->fresh()->active);
        $this->usingToken($targetToken)->getJson('/api/v1/auth/me')->assertOk();
    }

    private function login(string $email, string $password): TestResponse
    {
        return $this->freshRequest()->postJson('/api/v1/auth/login', ['email' => $email, 'password' => $password]);
    }

    private function tokenFor(User $user): string
    {
        return $user->createToken('pos-token')->plainTextToken;
    }

    private function usingToken(string $token): static
    {
        return $this->freshRequest()->withToken($token);
    }

    /**
     * En producción cada petición arranca de cero. Dentro de una prueba, en cambio,
     * los guards recuerdan al usuario de la petición anterior.
     */
    private function freshRequest(): static
    {
        $this->app['auth']->forgetGuards();
        $this->app['auth']->shouldUse('web');
        $this->flushSession();

        return $this->withoutToken();
    }

    private function queriesForMe(string $token): int
    {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->usingToken($token)->getJson('/api/v1/auth/me')->assertOk();
        DB::disableQueryLog();

        return count(DB::getQueryLog());
    }

    /** Apaga la cuenta directo en la base: así quedaron las de antes de este cambio. */
    private function turnOff(User $user): void
    {
        DB::table('users')->where('id', $user->id)->update(['active' => false]);
    }

    private function makeUser(string $email, string $roleName, ?int $storeId): User
    {
        $user = User::create([
            'name' => $email, 'email' => $email, 'password' => self::PASSWORD,
            'company_id' => $this->company->id, 'store_id' => $storeId, 'active' => true,
        ]);
        $roleId = DB::table('roles')->where('name', $roleName)->value('id')
            ?? DB::table('roles')->insertGetId([
                'name' => $roleName, 'guard_name' => 'api', 'created_at' => now(), 'updated_at' => now(),
            ]);
        DB::table('model_has_roles')->insert([
            'role_id' => $roleId, 'model_type' => User::class, 'model_id' => $user->id,
        ]);

        return $user;
    }
}
