<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Store;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * Cambiar la contraseña cierra sesiones (2026-12-29): todas si la cambia el
 * administrador; si la persona cambia la suya, todas menos la que está usando.
 *
 * Igual que en InactiveUserAccessTest, cada petición entra con un token REAL:
 * `actingAs()` se salta el guard de Sanctum, que es justo lo que se prueba.
 */
class PasswordChangeSessionsTest extends TestCase
{
    use RefreshDatabase;

    private const PASSWORD = 'clave-de-prueba';

    private const NEW_PASSWORD = 'clave-nueva-de-prueba';

    private Company $company;

    private Store $store;

    private User $admin;

    private User $gerente;

    private User $cajero;

    protected function setUp(): void
    {
        parent::setUp();

        $this->company = Company::create(['name' => 'Tadaima Test']);
        $this->store = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda A', 'active' => true]);

        $this->admin = $this->makeUser('admin@test.com', 'admin', null);
        $this->gerente = $this->makeUser('gerente@test.com', 'gerente', $this->store->id);
        $this->cajero = $this->makeUser('cajero@test.com', 'cajero', $this->store->id);
    }

    // ── La cambia el administrador ────────────────────────────────────────────

    public function test_si_la_cambia_el_admin_se_cierran_todas_las_sesiones_de_esa_persona(): void
    {
        $caja = $this->tokenFor($this->cajero);
        $telefono = $this->tokenFor($this->cajero);
        $gerente = $this->tokenFor($this->gerente);
        $admin = $this->tokenFor($this->admin);

        $this->usingToken($admin)
            ->putJson("/api/v1/users/{$this->cajero->id}", ['password' => self::NEW_PASSWORD])
            ->assertOk();

        $this->assertSignedOut($caja);
        $this->assertSignedOut($telefono);
        $this->assertSignedIn($gerente);
        $this->assertSignedIn($admin);

        $this->login($this->cajero, self::PASSWORD)->assertUnauthorized();
        $this->assertSignedIn($this->login($this->cajero, self::NEW_PASSWORD)->assertOk()->json('data.token'));
    }

    /** El admin que cambia la suya desde Usuarios tampoco se saca del equipo en el que está. */
    public function test_el_admin_que_cambia_la_suya_desde_usuarios_sigue_dentro_en_ese_equipo(): void
    {
        $este = $this->tokenFor($this->admin);
        $otro = $this->tokenFor($this->admin);

        $this->usingToken($este)
            ->putJson("/api/v1/users/{$this->admin->id}", ['password' => self::NEW_PASSWORD])
            ->assertOk();

        $this->assertSignedIn($este);
        $this->assertSignedOut($otro);
    }

    /** La pantalla de Usuarios guarda sin contraseña cuando no se escribió una nueva. */
    public function test_guardar_sin_contrasena_no_cierra_sesiones(): void
    {
        $caja = $this->tokenFor($this->cajero);

        $this->usingToken($this->tokenFor($this->admin))
            ->putJson("/api/v1/users/{$this->cajero->id}", ['name' => 'Nombre Nuevo', 'password' => ''])
            ->assertOk();

        $this->assertSignedIn($caja);
        $this->login($this->cajero, self::PASSWORD)->assertOk();
    }

    /** El gerente edita datos básicos: la contraseña que mande no cuenta. */
    public function test_un_gerente_no_cambia_contrasenas_ni_cierra_sesiones(): void
    {
        $caja = $this->tokenFor($this->cajero);

        $this->usingToken($this->tokenFor($this->gerente))
            ->putJson("/api/v1/users/{$this->cajero->id}", ['name' => 'Nombre Nuevo', 'password' => self::NEW_PASSWORD])
            ->assertOk();

        $this->assertSignedIn($caja);
        $this->login($this->cajero, self::PASSWORD)->assertOk();
        $this->login($this->cajero, self::NEW_PASSWORD)->assertUnauthorized();
    }

    // ── La persona cambia la suya ─────────────────────────────────────────────

    public function test_quien_cambia_la_suya_sigue_dentro_solo_en_ese_equipo(): void
    {
        $este = $this->tokenFor($this->cajero);
        $telefono = $this->tokenFor($this->cajero);
        $gerente = $this->tokenFor($this->gerente);

        $this->changeOwnPassword($este, self::PASSWORD)->assertOk();

        $this->assertSignedIn($este);
        $this->assertSignedOut($telefono);
        $this->assertSignedIn($gerente);
        $this->login($this->cajero, self::PASSWORD)->assertUnauthorized();
        $this->login($this->cajero, self::NEW_PASSWORD)->assertOk();
    }

    public function test_con_la_contrasena_actual_mal_no_se_cierra_nada(): void
    {
        $este = $this->tokenFor($this->cajero);
        $telefono = $this->tokenFor($this->cajero);

        $this->changeOwnPassword($este, 'no-es-esta')
            ->assertStatus(422)
            ->assertJsonValidationErrors('current_password');

        $this->assertSignedIn($este);
        $this->assertSignedIn($telefono);
        $this->login($this->cajero, self::PASSWORD)->assertOk();
    }

    /** Tope por persona, no por red: en la tienda varios equipos salen por la misma. */
    public function test_cambiar_la_contrasena_tiene_un_tope_de_intentos_por_persona(): void
    {
        $cajero = $this->tokenFor($this->cajero);
        $gerente = $this->tokenFor($this->gerente);

        for ($i = 0; $i < 5; $i++) {
            $this->changeOwnPassword($cajero, 'no-es-esta')->assertStatus(422);
        }

        $this->changeOwnPassword($cajero, self::PASSWORD)
            ->assertStatus(429)
            ->assertJsonPath('success', false)
            ->assertJsonPath('error', 'Demasiados intentos. Espera un minuto y vuelve a probar.');
        $this->assertSignedIn($cajero);
        $this->changeOwnPassword($gerente, self::PASSWORD)->assertOk();

        $this->travel(61)->seconds();
        $this->changeOwnPassword($cajero, self::PASSWORD)->assertOk();
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private function assertSignedIn(string $token): void
    {
        $this->usingToken($token)->getJson('/api/v1/auth/me')->assertOk();
    }

    private function assertSignedOut(string $token): void
    {
        $this->usingToken($token)->getJson('/api/v1/auth/me')->assertUnauthorized();
    }

    private function changeOwnPassword(string $token, string $currentPassword): TestResponse
    {
        return $this->usingToken($token)->postJson('/api/v1/auth/password', [
            'current_password' => $currentPassword,
            'password' => self::NEW_PASSWORD,
        ]);
    }

    private function login(User $user, string $password): TestResponse
    {
        return $this->freshRequest()->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => $password]);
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
