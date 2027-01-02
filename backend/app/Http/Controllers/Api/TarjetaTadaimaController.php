<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\TadaimaSociosDashboardService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

/**
 * Módulo "Tarjeta Tadaima" — gestión de socios, banners, staff y notificaciones
 * del sistema de lealtad (Supabase externo).
 *
 * Fase 1: Socios (lectura + acciones de membresía).
 */
class TarjetaTadaimaController extends Controller
{
    public function __construct(
        private readonly TadaimaSociosDashboardService $socios,
    ) {
    }

    // ─── Socios ──────────────────────────────────────────────────────────────

    /** GET /tarjeta-tadaima/socios */
    public function sociosList(Request $request): JsonResponse
    {
        $this->adminOrManagerOnly($request);

        try {
            $result = $this->socios->list([
                'search'           => $request->query('search'),
                'status'           => $request->query('status'),
                'sucursal_id'      => $request->query('sucursal_id'),
                'proximos_vencer'  => $request->boolean('proximos_vencer'),
                'page'             => (int) $request->query('page', '1'),
                'limit'            => (int) $request->query('limit', '50'),
            ]);

            return $this->success([
                'data'       => $result['data'],
                'pagination' => [
                    'total'        => $result['total'],
                    'per_page'     => (int) $request->query('limit', '50'),
                    'current_page' => (int) $request->query('page', '1'),
                ],
            ]);
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 502);
        }
    }

    /** GET /tarjeta-tadaima/socios/{id} */
    public function socioProfile(Request $request, string $id): JsonResponse
    {
        $this->adminOrManagerOnly($request);

        try {
            $socio = $this->socios->getById($id);

            if ($socio === null) {
                return $this->error('Socio no encontrado.', 404);
            }

            return $this->success($socio);
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 502);
        }
    }

    /** GET /tarjeta-tadaima/socios/by-code/{code} */
    public function socioByCode(Request $request, string $code): JsonResponse
    {
        $this->adminOrManagerOnly($request);

        try {
            $socio = $this->socios->getByVisualId(strtoupper(trim($code)));

            if ($socio === null) {
                return $this->error('Socio no encontrado.', 404);
            }

            return $this->success($socio);
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 502);
        }
    }

    /** GET /tarjeta-tadaima/sucursales */
    public function sucursales(Request $request): JsonResponse
    {
        $this->adminOrManagerOnly($request);

        try {
            return $this->success($this->socios->sucursales());
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 502);
        }
    }

    // ─── Crear / editar socio ───────────────────────────────────────────────

    /** POST /tarjeta-tadaima/socios */
    public function sociosCreate(Request $request): JsonResponse
    {
        $this->adminOrManagerOnly($request);

        $data = $request->validate([
            'nombre'             => ['required', 'string', 'max:200'],
            'apellidos'          => ['nullable', 'string', 'max:200'],
            'email'              => ['nullable', 'email', 'max:200'],
            'telefono'           => ['nullable', 'string', 'max:30'],
            'sucursal_id'        => ['nullable', 'string', 'max:100'],
            'activar_membresia'  => ['nullable', 'boolean'],
        ]);

        try {
            $user = $request->user();
            $activar = (bool) ($data['activar_membresia'] ?? false);
            $socio = $this->socios->createSocio($data, $user->name ?? $user->email, $activar);

            return $this->success($socio, 'Socio creado.', 201);
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    /** PUT /tarjeta-tadaima/socios/{id} */
    public function sociosUpdate(Request $request, string $id): JsonResponse
    {
        $this->adminOrManagerOnly($request);

        $data = $request->validate([
            'nombre'      => ['sometimes', 'string', 'max:200'],
            'apellidos'   => ['sometimes', 'string', 'max:200'],
            'email'       => ['sometimes', 'nullable', 'email', 'max:200'],
            'telefono'    => ['sometimes', 'nullable', 'string', 'max:30'],
            'sucursal_id' => ['sometimes', 'nullable', 'string', 'max:100'],
            'activo'      => ['sometimes', 'boolean'],
        ]);

        try {
            $user = $request->user();
            $socio = $this->socios->updateSocio($id, $data, $user->name ?? $user->email);

            return $this->success($socio, 'Socio actualizado.');
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    // ─── Acciones de membresía ───────────────────────────────────────────────

    /** POST /tarjeta-tadaima/socios/{id}/membresia */
    public function procesarMembresia(Request $request, string $id): JsonResponse
    {
        $this->adminOnly($request);

        $data = $request->validate([
            'accion' => ['required', 'string', 'in:activar,renovar,suspender,reactivar'],
        ]);

        try {
            $user = $request->user();
            $result = $this->socios->procesarMembresia($id, $data['accion'], $user->name ?? $user->email);

            return $this->success($result, 'Membresía procesada.');
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    /** POST /tarjeta-tadaima/socios/{id}/canjear-codigo */
    public function canjearCodigo(Request $request, string $id): JsonResponse
    {
        $this->adminOrManagerOnly($request);

        $data = $request->validate([
            'codigo' => ['required', 'string', 'max:100'],
        ]);

        try {
            $user = $request->user();
            $result = $this->socios->canjearCodigo($id, $data['codigo'], $user->name ?? $user->email);

            return $this->success($result, $result['message'] ?? 'Código canjeado.');
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    // ─── Banners (solo admin) ───────────────────────────────────────────────

    /** GET /tarjeta-tadaima/banners */
    public function bannersList(Request $request): JsonResponse
    {
        $this->adminOnly($request);

        try {
            return $this->success($this->socios->bannersList());
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 502);
        }
    }

    /** POST /tarjeta-tadaima/banners */
    public function bannersCreate(Request $request): JsonResponse
    {
        $this->adminOnly($request);

        $data = $request->validate([
            'titulo' => ['required', 'string', 'max:200'],
            'orden'  => ['required', 'integer', 'min:0'],
            'enlace' => ['nullable', 'string', 'max:500'],
            'imagen' => ['required', 'file', 'mimes:png,jpg,jpeg', 'max:5120'],
        ]);

        try {
            $file     = $request->file('imagen');
            $fileName = time() . '_' . preg_replace('/[^a-zA-Z0-9._-]/', '', $file->getClientOriginalName());
            $imageUrl = $this->socios->uploadBannerImage($fileName, $file->get(), $file->getMimeType());

            $banner = $this->socios->createBanner(
                $data['titulo'],
                (int) $data['orden'],
                $data['enlace'] ?? null,
                $imageUrl,
                $request->user()->id,
            );

            return $this->success($banner, 'Banner creado.', 201);
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    /** PUT /tarjeta-tadaima/banners/{id} */
    public function bannersUpdate(Request $request, string $id): JsonResponse
    {
        $this->adminOnly($request);

        $data = $request->validate([
            'titulo' => ['required', 'string', 'max:200'],
            'orden'  => ['required', 'integer', 'min:0'],
            'enlace' => ['nullable', 'string', 'max:500'],
        ]);

        try {
            $banner = $this->socios->updateBanner($id, [
                'titulo'            => $data['titulo'],
                'orden'             => (int) $data['orden'],
                'accion_navegacion' => $data['enlace'] ?? null,
            ]);

            return $this->success($banner, 'Banner actualizado.');
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    /** DELETE /tarjeta-tadaima/banners/{id} */
    public function bannersDelete(Request $request, string $id): JsonResponse
    {
        $this->adminOnly($request);

        try {
            $this->socios->deleteBanner($id);

            return $this->success(null, 'Banner eliminado.');
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    // ─── Staff (solo admin) ─────────────────────────────────────────────────

    /** GET /tarjeta-tadaima/staff */
    public function staffList(Request $request): JsonResponse
    {
        $this->adminOnly($request);

        try {
            return $this->success($this->socios->staffList());
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 502);
        }
    }

    /** POST /tarjeta-tadaima/staff */
    public function staffCreate(Request $request): JsonResponse
    {
        $this->adminOnly($request);

        $data = $request->validate([
            'email'    => ['required', 'email', 'max:200'],
            'password' => ['required', 'string', 'min:6', 'max:100'],
            'nombre'   => ['required', 'string', 'max:100'],
            'rol'      => ['required', 'string', 'in:admin,gerente,cajero'],
        ]);

        try {
            $result = $this->socios->callEdgeFunction('create-user', $data);

            return $this->success($result, 'Usuario de staff creado.', 201);
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    /** PUT /tarjeta-tadaima/staff/{id} */
    public function staffUpdate(Request $request, string $id): JsonResponse
    {
        $this->adminOnly($request);

        $data = $request->validate([
            'nombre' => ['sometimes', 'string', 'max:100'],
            'rol'    => ['sometimes', 'string', 'in:admin,gerente,cajero'],
            'activo' => ['sometimes', 'boolean'],
        ]);

        try {
            $result = $this->socios->callEdgeFunction('update-user', array_merge($data, ['user_id' => $id]));

            return $this->success($result, 'Staff actualizado.');
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    /** POST /tarjeta-tadaima/staff/{id}/reset-password */
    public function staffResetPassword(Request $request, string $id): JsonResponse
    {
        $this->adminOnly($request);

        $data = $request->validate([
            'password' => ['required', 'string', 'min:6', 'max:100'],
        ]);

        try {
            $result = $this->socios->callEdgeFunction('reset-password', [
                'user_id'  => $id,
                'password' => $data['password'],
            ]);

            return $this->success($result, 'Contraseña restablecida.');
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    // ─── Notificaciones (solo admin) ─────────────────────────────────────────

    /** GET /tarjeta-tadaima/notificaciones */
    public function notificacionesList(Request $request): JsonResponse
    {
        $this->adminOnly($request);

        try {
            return $this->success($this->socios->notificacionesList());
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 502);
        }
    }

    /** POST /tarjeta-tadaima/notificaciones */
    public function notificacionesCreate(Request $request): JsonResponse
    {
        $this->adminOnly($request);

        $data = $request->validate([
            'titulo'  => ['required', 'string', 'max:200'],
            'mensaje' => ['required', 'string', 'max:2000'],
            'tipo'    => ['required', 'string', 'in:general,promo,alerta,info'],
            'imagen'  => ['nullable', 'file', 'mimes:png,jpg,jpeg', 'max:5120'],
        ]);

        try {
            $imageUrl = null;
            if ($request->hasFile('imagen')) {
                $file     = $request->file('imagen');
                $fileName = time() . '_' . preg_replace('/[^a-zA-Z0-9._-]/', '', $file->getClientOriginalName());
                $imageUrl = $this->socios->uploadNotificacionImage($fileName, $file->get(), $file->getMimeType());
            }

            $notif = $this->socios->createNotificacion([
                'titulo'    => $data['titulo'],
                'mensaje'   => $data['mensaje'],
                'tipo'      => $data['tipo'],
                'imagen_url' => $imageUrl,
                'creado_por' => $request->user()->id,
            ]);

            return $this->success($notif, 'Notificación creada.', 201);
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    /** PUT /tarjeta-tadaima/notificaciones/{id} */
    public function notificacionesUpdate(Request $request, string $id): JsonResponse
    {
        $this->adminOnly($request);

        $data = $request->validate([
            'titulo'  => ['required', 'string', 'max:200'],
            'mensaje' => ['required', 'string', 'max:2000'],
            'tipo'    => ['required', 'string', 'in:general,promo,alerta,info'],
        ]);

        try {
            $notif = $this->socios->updateNotificacion($id, $data);

            return $this->success($notif, 'Notificación actualizada.');
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    /** DELETE /tarjeta-tadaima/notificaciones/{id} */
    public function notificacionesDelete(Request $request, string $id): JsonResponse
    {
        $this->adminOnly($request);

        try {
            $this->socios->deleteNotificacion($id);

            return $this->success(null, 'Notificación eliminada.');
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    /** POST /tarjeta-tadaima/notificaciones/{id}/send */
    public function notificacionesSend(Request $request, string $id): JsonResponse
    {
        $this->adminOnly($request);

        try {
            $result = $this->socios->callEdgeFunction('send-notification', [
                'notification_id' => $id,
            ]);

            return $this->success($result, 'Notificación enviada.');
        } catch (RuntimeException $e) {
            return $this->error($e->getMessage(), 422);
        }
    }

    // ─── Auth helpers ────────────────────────────────────────────────────────

    private function adminOnly(Request $request): void
    {
        $user = $request->user();
        if (! $user || ! $user->isAdminRole()) {
            abort(403, 'Solo administradores.');
        }
    }

    private function adminOrManagerOnly(Request $request): void
    {
        $user = $request->user();
        if (! $user || (! $user->isAdminRole() && ! $user->hasRole(['gerente', 'manager']))) {
            abort(403, 'Acceso denegado.');
        }
    }
}
