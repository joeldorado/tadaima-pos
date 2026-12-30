<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\User;
use DomainException;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Acceso de las cuentas del POS (2026-12-29). Dos reglas:
 *
 *  - Cambiar el estado o la contraseña de una cuenta cierra sus sesiones: la
 *    desactivada sale al momento y las demás vuelven a entrar con su contraseña.
 *    Quien cambia su propia contraseña se queda en el equipo que está usando.
 *  - Siempre queda al menos un administrador activo. Sin uno nadie podría reactivar
 *    cuentas ni dar permisos.
 *
 * Que una cuenta inactiva no entre lo revisa `AuthController::login`; que no pase con
 * un token que siguiera vivo, `AppServiceProvider`.
 */
class UserAccessService
{
    /**
     * Guarda los datos de la cuenta y, si cambió `active` o la contraseña, cierra sus
     * sesiones.
     *
     * @param  array<string, mixed>  $data
     * @param  User|null  $actor  quien hace el cambio; si es la misma persona, conserva la sesión que usa
     *
     * @throws DomainException si desactiva al último administrador activo
     */
    public function update(User $user, array $data, ?User $actor = null): void
    {
        DB::transaction(function () use ($user, $data, $actor): void {
            if (! ($data['active'] ?? true)) {
                $this->assertNotLastActiveAdmin($user);
            }

            $user->update($data);

            if ($user->wasChanged(['active', 'password'])) {
                $this->closeSessions($user, $actor);
            }
        });
    }

    /**
     * Desactiva la cuenta y cierra sus sesiones, aunque ya estuviera inactiva.
     *
     * @throws DomainException si es el último administrador activo
     */
    public function deactivate(User $user): void
    {
        DB::transaction(function () use ($user): void {
            $this->assertNotLastActiveAdmin($user);

            $user->update(['active' => false]);
            $user->tokens()->delete();
        });
    }

    /**
     * Va dentro de la transacción que le quita a `$user` su acceso de administrador
     * (desactivarlo o cambiarle el rol), antes de guardar.
     *
     * @throws DomainException si `$user` es el único administrador activo
     */
    public function assertNotLastActiveAdmin(User $user): void
    {
        // Candado primero: si dos administradores se quitan el acceso a la vez, el
        // segundo espera aquí y lee el cambio del primero ya guardado. Por eso decide
        // con lo que hay en la base y no con lo que `$user` traía en memoria.
        $adminRoleIds = DB::table('roles')
            ->whereIn('name', User::ADMIN_ROLES)
            ->orderBy('id')
            ->lockForUpdate()
            ->pluck('id');

        $activeAdminIds = User::query()
            ->where('active', true)
            ->whereIn('id', DB::table('model_has_roles')
                ->select('model_id')
                ->where('model_type', User::class)
                ->whereIn('role_id', $adminRoleIds))
            ->pluck('id');

        if ($activeAdminIds->all() === [$user->id]) {
            throw new DomainException('Debe quedar al menos un administrador activo.');
        }
    }

    /** Cierra las sesiones de `$user`; si `$actor` es la misma persona, menos la que está usando. */
    private function closeSessions(User $user, ?User $actor): void
    {
        $current = $actor?->is($user) ? $actor->currentAccessToken() : null;

        $user->tokens()
            ->when($current instanceof PersonalAccessToken, fn ($query) => $query->whereKeyNot($current->getKey()))
            ->delete();
    }
}
