<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Store;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * Stock en vivo (2026-12-03): GET /realtime/token entrega un JWT que solo deja
 * escuchar el canal de la tienda del usuario. La política de Supabase confía en
 * los claims `store_id` y `pos_admin`, así que aquí se cuida qué dice cada rol.
 */
class RealtimeTokenTest extends TestCase
{
    use RefreshDatabase;

    private const SECRET = 'secreto-de-prueba-de-al-menos-32-caracteres';

    private Company $company;
    private Store $storeA;
    private Store $storeB;

    protected function setUp(): void
    {
        parent::setUp();

        $this->company = Company::create(['name' => 'Tadaima Test']);
        $this->storeA = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda A', 'active' => true]);
        $this->storeB = Store::create(['company_id' => $this->company->id, 'name' => 'Tienda B', 'active' => true]);

        config(['services.supabase_realtime' => [
            'url' => 'https://ejemplo.supabase.co/',
            'publishable_key' => 'sb_publishable_prueba',
            'jwt_secret' => self::SECRET,
        ]]);
    }

    public function test_sin_configurar_responde_apagado(): void
    {
        config(['services.supabase_realtime.jwt_secret' => null]);
        $cajero = $this->makeUser('caj@test.com', 'cajero', $this->storeA->id);

        $this->actingAs($cajero)->getJson('/api/v1/realtime/token')
            ->assertOk()
            ->assertExactJson(['success' => true, 'data' => ['enabled' => false]]);
    }

    public function test_requiere_sesion(): void
    {
        $this->getJson('/api/v1/realtime/token')->assertStatus(401);
    }

    public function test_cajero_recibe_token_firmado_solo_para_su_tienda(): void
    {
        $cajero = $this->makeUser('caj@test.com', 'cajero', $this->storeA->id);

        $data = $this->actingAs($cajero)->getJson('/api/v1/realtime/token')->assertOk()->json('data');

        $this->assertTrue($data['enabled']);
        $this->assertSame('https://ejemplo.supabase.co', $data['url']);
        $this->assertSame('sb_publishable_prueba', $data['apikey']);
        $this->assertSame('stock:store:', $data['stock_topic_prefix']);
        $this->assertSame($this->storeA->id, $data['store_id']);

        $claims = $this->verifiedClaims($data['token']);
        $this->assertSame('authenticated', $claims['role']);
        $this->assertSame((string) $this->storeA->id, $claims['store_id']);
        $this->assertFalse($claims['pos_admin']);
        $this->assertSame((string) $cajero->id, $claims['pos_user_id']);
        $this->assertSame($data['expires_at'], $claims['exp']);
        $this->assertSame(3600, $claims['exp'] - $claims['iat']);
    }

    public function test_gerente_de_otra_tienda_no_obtiene_el_canal_ajeno(): void
    {
        $gerenteB = $this->makeUser('gerB@test.com', 'gerente', $this->storeB->id);

        // Aunque pida otra tienda por query, el token sale con la suya.
        $data = $this->actingAs($gerenteB)
            ->getJson('/api/v1/realtime/token?store_id=' . $this->storeA->id)
            ->assertOk()->json('data');

        $claims = $this->verifiedClaims($data['token']);
        $this->assertSame((string) $this->storeB->id, $claims['store_id']);
        $this->assertFalse($claims['pos_admin']);
        $this->assertSame($this->storeB->id, $data['store_id']);
    }

    public function test_admin_puede_escuchar_cualquier_tienda(): void
    {
        $admin = $this->makeUser('admin@test.com', 'admin', null);

        $data = $this->actingAs($admin)->getJson('/api/v1/realtime/token')->assertOk()->json('data');

        $this->assertNull($data['store_id']);
        $claims = $this->verifiedClaims($data['token']);
        $this->assertTrue($claims['pos_admin']);
        $this->assertNull($claims['store_id']);
    }

    public function test_usuario_sin_tienda_no_recibe_token(): void
    {
        $cajero = $this->makeUser('sintienda@test.com', 'cajero', null);

        $this->actingAs($cajero)->getJson('/api/v1/realtime/token')
            ->assertOk()
            ->assertExactJson(['success' => true, 'data' => ['enabled' => false]]);
    }

    public function test_no_consulta_la_base_al_emitir(): void
    {
        $cajero = $this->makeUser('caj@test.com', 'cajero', $this->storeA->id);
        $this->actingAs($cajero);

        $queries = 0;
        DB::listen(function ($query) use (&$queries): void {
            if (! str_contains($query->sql, 'last_seen_at')) {
                $queries++;
            }
        });

        $this->getJson('/api/v1/realtime/token')->assertOk();

        // Lo único permitido: leer los roles del usuario (ya lo hace cualquier petición).
        $this->assertLessThanOrEqual(1, $queries, 'El token no debe sumar viajes a la base.');
    }

    /** Verifica la firma HS256 y devuelve los claims. */
    private function verifiedClaims(string $jwt): array
    {
        [$header, $payload, $signature] = explode('.', $jwt);
        $expected = rtrim(strtr(base64_encode(hash_hmac('sha256', "{$header}.{$payload}", self::SECRET, true)), '+/', '-_'), '=');
        $this->assertSame($expected, $signature, 'La firma del token no coincide.');
        $this->assertSame(['alg' => 'HS256', 'typ' => 'JWT'], json_decode(base64_decode(strtr($header, '-_', '+/')), true));

        return json_decode(base64_decode(strtr($payload, '-_', '+/')), true);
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
