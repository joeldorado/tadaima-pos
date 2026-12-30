<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ChangePasswordRequest;
use App\Http\Requests\LoginRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\UserAccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class AuthController extends Controller
{
    public function __construct(private readonly UserAccessService $access) {}

    /**
     * POST /auth/login
     *
     * Body: { email, password }
     * Returns: { token, user: { id, name, email, store_id, store, roles } }
     *
     * Una cuenta desactivada no entra (2026-12-29). Solo se le avisa a quien puso
     * bien la contraseña; con la contraseña mala el mensaje es el mismo de siempre,
     * exista o no la cuenta.
     */
    public function login(LoginRequest $request): JsonResponse
    {
        $isDeactivated = false;
        // Laravel llama a la función solo cuando la contraseña ya es correcta.
        $isLoggedIn = Auth::attemptWhen(
            $request->only('email', 'password'),
            function (User $user) use (&$isDeactivated): bool {
                $isDeactivated = ! $user->active;

                return ! $isDeactivated;
            },
        );

        if ($isDeactivated) {
            return $this->error('Tu cuenta está desactivada. Habla con tu gerente o con un administrador.', 403);
        }
        if (! $isLoggedIn) {
            return $this->error('Credenciales incorrectas.', 401);
        }

        $user  = Auth::user();
        $token = $user->createToken('pos-token')->plainTextToken;

        $user->load('store');

        return $this->success([
            'token' => $token,
            'user'  => new UserResource($user),
        ], 'Sesión iniciada.');
    }

    /**
     * POST /auth/logout
     * Invalida el token actual.
     */
    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();

        return $this->success(null, 'Sesión cerrada.');
    }

    /**
     * GET /auth/me
     * Retorna el usuario autenticado con su tienda y roles.
     */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user()->load('store');

        return $this->success(new UserResource($user));
    }

    /**
     * POST /auth/password
     * Cambio de contraseña self-service. Requiere la contraseña actual. Cierra sus
     * otras sesiones y conserva la que está usando (2026-12-29).
     */
    public function changePassword(ChangePasswordRequest $request): JsonResponse
    {
        $user = $request->user();
        $this->access->update($user, [
            'password'     => $request->password,  // cast 'hashed' lo encripta (login)
            'password_enc' => $request->password,  // copia reversible al día para el admin
        ], $user);

        return $this->success(null, 'Contraseña actualizada.');
    }
}
