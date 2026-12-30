<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Company;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Las PCs de las tiendas se comparten (2026-12-29): el navegador no debe guardar en
 * disco las respuestas del API de quien usó la PC antes.
 */
class ApiResponsesNotStoredTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();

        $company = Company::create(['name' => 'Tadaima Test']);
        $this->admin = User::create([
            'name' => 'Admin', 'email' => 'admin@test.com', 'password' => bcrypt('password'),
            'company_id' => $company->id, 'active' => true,
        ]);
        $adminRoleId = DB::table('roles')->insertGetId([
            'name' => 'admin', 'guard_name' => 'web', 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('model_has_roles')->insert([
            'role_id' => $adminRoleId, 'model_type' => User::class, 'model_id' => $this->admin->id,
        ]);
    }

    /** @return array<string, array{string}> */
    public static function readEndpoints(): array
    {
        return [
            'sesión'            => ['/api/v1/auth/me'],
            'lista de usuarios' => ['/api/v1/users'],
            'productos'         => ['/api/v1/products'],
            'archivo (CSV)'     => ['/api/v1/activity/export'],
        ];
    }

    #[DataProvider('readEndpoints')]
    public function test_browser_is_told_not_to_store_api_responses(string $uri): void
    {
        $response = $this->actingAs($this->admin)->getJson($uri)->assertOk();

        $this->assertNotStored($response);
    }

    private function assertNotStored(TestResponse $response): void
    {
        $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
    }
}
