<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Carbon\CarbonInterval;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Sleep;
use Tests\TestCase;

/**
 * Un login fallido tarda por lo menos `auth.timebox_duration`, exista o no la cuenta
 * (2026-12-29). La espera se simula: no se mide el reloj.
 */
class LoginMinimumTimeTest extends TestCase
{
    use RefreshDatabase;

    /** El mínimo que trae Laravel; el del POS va arriba de lo que tarda bcrypt. */
    private const LARAVEL_DEFAULT_MICROSECONDS = 200_000;

    protected function setUp(): void
    {
        parent::setUp();

        User::create(['name' => 'Cajera', 'email' => 'cajera@test.com', 'password' => 'clave-de-prueba', 'active' => true]);
        Sleep::fake();
    }

    public function test_un_login_fallido_espera_exista_o_no_la_cuenta(): void
    {
        foreach (['cajera@test.com', 'nadie@test.com'] as $email) {
            $this->postJson('/api/v1/auth/login', ['email' => $email, 'password' => 'otra-clave'])
                ->assertUnauthorized();
        }

        Sleep::assertSleptTimes(2);
        Sleep::assertSlept(
            fn (CarbonInterval $wait): bool => $wait->totalMicroseconds > self::LARAVEL_DEFAULT_MICROSECONDS,
            times: 2,
        );
    }

    public function test_el_login_correcto_no_espera(): void
    {
        $this->postJson('/api/v1/auth/login', ['email' => 'cajera@test.com', 'password' => 'clave-de-prueba'])
            ->assertOk();

        Sleep::assertNeverSlept();
    }
}
