<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\User;
use DomainException;
use Illuminate\Support\Facades\DB;

/**
 * Acceso de las cuentas del POS (2026-12-29). Dos reglas:
 *
 *  - Cambiar el estado de una cuenta cierra todas sus sesiones: la desactivada sale
 *    al momento y la reactivada vuelve a entrar con su contraseña.
 *  - Siempre queda al menos un administrador activo. Sin uno nadie podría reactivar
 *    cuentas ni dar permisos.
 *
 * Que una cuenta inactiva no entre lo revisa `AuthController::login`; que no pase con
 * un token que siguiera vivo, `AppServiceProvider`.
 */
class UserAccessService
{
    /**
     * Guarda los datos de la cuenta y, si cambió `active`, cierra sus sesiones.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws DomainException si desactiva al último administrador activo
     */
    public function update(User $user, array $data): void
    {
        DB::transaction(function () use ($user, $data): void {
            if (! ($data['active'] ?? true)) {
                $this->assertNotLastActiveAdmin($user);
            }

            $user->update($data);

            if ($user->wasChanged('active')) {
                $user->tokens()->delete();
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
}
