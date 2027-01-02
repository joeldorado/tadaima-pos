<?php

declare(strict_types=1);

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/**
 * Consulta la vista de socios del dashboard en Supabase (vista_socios_dashboard_2).
 *
 * Reutiliza las credenciales de TadaimaMemberService (services.tadaima_loyalty).
 * Lectura paginada con filtros, perfil individual y lista de sucursales.
 */
class TadaimaSociosDashboardService
{
    private const TIMEOUT = 6;

    // ─── Lista paginada ──────────────────────────────────────────────────────

    /**
     * @param  array{search?: string, status?: string, sucursal_id?: string, proximos_vencer?: bool, page?: int, limit?: int}  $params
     * @return array{data: list<array<string, mixed>>, total: int}
     */
    public function list(array $params): array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $page  = max(1, (int) ($params['page'] ?? 1));
        $limit = min(100, max(1, (int) ($params['limit'] ?? 50)));
        $from  = ($page - 1) * $limit;
        $to    = $from + $limit - 1;

        $query = [
            'select' => '*',
            'order'  => 'nombre.asc,apellidos.asc',
        ];

        if (! empty($params['status'])) {
            $query['estatus_membresia_actual'] = 'eq.' . $params['status'];
        }

        if (! empty($params['sucursal_id'])) {
            $query['sucursal_id'] = 'eq.' . $params['sucursal_id'];
        }

        if (! empty($params['proximos_vencer'])) {
            $now    = now()->toIso8601String();
            $in30   = now()->addDays(30)->toIso8601String();
            $query['fecha_vencimiento_membresia'] = 'gte.' . $now;
            $query['and'] = '(fecha_vencimiento_membresia.lte.' . $in30 . ')';
        }

        if (! empty($params['search'])) {
            $term = $params['search'];
            $query['or'] = "(nombre.ilike.*{$term}*,apellidos.ilike.*{$term}*,email.ilike.*{$term}*,id_socio.ilike.*{$term}*,telefono.ilike.*{$term}*)";
        }

        $response = $this->get(
            "{$url}/rest/v1/vista_socios_dashboard_2",
            $this->headers($key, true),
            $query,
            $from,
            $to,
        );

        $total = 0;
        $contentRange = $response->header('Content-Range');
        if ($contentRange && preg_match('/\/(\d+|\*)$/', $contentRange, $m)) {
            $total = $m[1] === '*' ? 0 : (int) $m[1];
        }

        return [
            'data'  => $response->json() ?? [],
            'total' => $total,
        ];
    }

    // ─── Perfil individual ───────────────────────────────────────────────────

    /** @return array<string, mixed>|null */
    public function getById(string $id): ?array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = $this->get("{$url}/rest/v1/vista_socios_dashboard_2", $this->headers($key), [
            'select' => '*',
            'id'     => 'eq.' . $id,
        ]);

        $rows = $response->json();

        return ! empty($rows[0]) ? $rows[0] : null;
    }

    /** @return array<string, mixed>|null */
    public function getByVisualId(string $visualId): ?array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = $this->get("{$url}/rest/v1/vista_socios_dashboard_2", $this->headers($key), [
            'select'   => '*',
            'id_socio' => 'eq.' . $visualId,
        ]);

        $rows = $response->json();

        return ! empty($rows[0]) ? $rows[0] : null;
    }

    // ─── Sucursales (para dropdown de filtros) ───────────────────────────────

    /** @return list<array{id: string, nombre: string}> */
    public function sucursales(): array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = $this->get("{$url}/rest/v1/sucursales", $this->headers($key), [
            'select' => 'id,nombre',
            'activo' => 'eq.true',
            'order'  => 'nombre.asc',
        ]);

        return $response->json() ?? [];
    }

    // ─── Acciones de membresía (RPCs) ────────────────────────────────────────

    /**
     * @param  'activar'|'renovar'|'suspender'|'reactivar'  $accion
     * @return array<string, mixed>
     */
    public function procesarMembresia(string $socioId, string $accion, ?string $operadoPor = null): array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = Http::withHeaders($this->headers($key))
            ->timeout(self::TIMEOUT)
            ->post("{$url}/rest/v1/rpc/procesar_membresia", [
                'p_socio_id' => $socioId,
                'p_accion'   => $accion,
                'p_contexto_cliente' => [
                    'plataforma'  => 'pos_web',
                    'operado_por' => $operadoPor,
                    'fecha'       => now()->toIso8601String(),
                ],
            ]);

        if (! $response->successful()) {
            Log::warning('Supabase procesar_membresia error', [
                'socio_id' => $socioId,
                'accion'   => $accion,
                'status'   => $response->status(),
                'body'     => $response->body(),
            ]);
            throw new RuntimeException($response->json('message') ?? 'Error al procesar la membresía.');
        }

        return $response->json() ?? [];
    }

    /**
     * @return array{success: bool, message: string}
     */
    public function canjearCodigo(string $socioId, string $codigo, ?string $operadoPor = null): array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = Http::withHeaders($this->headers($key))
            ->timeout(self::TIMEOUT)
            ->post("{$url}/rest/v1/rpc/canjear_codigo_acceso", [
                'p_user_id' => $socioId,
                'p_code'    => $codigo,
                'p_contexto_cliente' => [
                    'plataforma'  => 'pos_web',
                    'operado_por' => $operadoPor,
                    'fecha_local' => now()->toIso8601String(),
                ],
            ]);

        if (! $response->successful()) {
            Log::warning('Supabase canjear_codigo_acceso error', [
                'socio_id' => $socioId,
                'code'     => $codigo,
                'status'   => $response->status(),
                'body'     => $response->body(),
            ]);
            throw new RuntimeException($response->json('message') ?? 'Error al canjear el código.');
        }

        return $response->json() ?? ['success' => true, 'message' => 'Código canjeado.'];
    }

    // ─── Crear / editar socio ───────────────────────────────────────────────

    /**
     * Crea un socio nuevo vía la Edge Function `create-user` (crea auth.users +
     * usuarios). Si $activar = true, también activa su membresía con
     * procesarMembresia('activar') para que aparezca en la vista de socios con
     * descuento y pueda entrar al app de clientes.
     *
     * @return array<string, mixed>  Respuesta de la Edge Function (user_id, email, password).
     */
    public function createSocio(array $data, string $creadoPor, bool $activar = false): array
    {
        $body = [
            'nombre'      => $data['nombre'],
            'apellidos'   => $data['apellidos'] ?? '',
            'rol'         => 'socio',
            'sucursal_id' => $data['sucursal_id'] ?? null,
        ];

        $result = $this->callEdgeFunction('create-user', $body);

        $userId = $result['user_id'] ?? null;
        if (! $userId) {
            throw new RuntimeException('La Edge Function no devolvió user_id.');
        }

        // Actualizar campos extra que la Edge Function no maneja.
        $extras = array_filter([
            'telefono' => $data['telefono'] ?? null,
        ], fn ($v) => $v !== null);

        if ($extras !== []) {
            $this->updateUsuario((string) $userId, $extras);
        }

        if ($activar) {
            $this->procesarMembresia((string) $userId, 'activar', $creadoPor);
        }

        return $result;
    }

    /**
     * Actualiza datos de un socio en la tabla `usuarios` de Supabase.
     *
     * @return array<string, mixed>
     */
    public function updateSocio(string $id, array $fields, string $modificadoPor): array
    {
        $allowed = ['nombre', 'apellidos', 'email', 'telefono', 'sucursal_id', 'activo'];
        $payload = array_intersect_key($fields, array_flip($allowed));

        if ($payload === []) {
            throw new RuntimeException('No hay campos válidos para actualizar.');
        }

        return $this->updateUsuario($id, $payload);
    }

    /** @return array<string, mixed> */
    private function updateUsuario(string $id, array $fields): array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = Http::withHeaders(array_merge($this->headers($key), ['Prefer' => 'return=representation']))
            ->timeout(self::TIMEOUT)
            ->patch("{$url}/rest/v1/usuarios?id=eq.{$id}", $fields);

        if (! $response->successful()) {
            Log::warning('Supabase update usuario error', [
                'id'     => $id,
                'status' => $response->status(),
                'body'   => mb_substr($response->body(), 0, 500),
            ]);
            throw new RuntimeException($response->json('message') ?? 'Error al actualizar el socio.');
        }

        return $response->json()[0] ?? [];
    }

    // ─── Banners ─────────────────────────────────────────────────────────────

    /** @return list<array<string, mixed>> */
    public function bannersList(): array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = $this->get("{$url}/rest/v1/banners", $this->headers($key), [
            'select' => '*',
            'order'  => 'orden.asc',
        ]);

        return $response->json() ?? [];
    }

    /** @return array<string, mixed> */
    public function createBanner(string $titulo, int $orden, ?string $accionNavegacion, string $imagenUrl, string $creadoPor): array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = Http::withHeaders(array_merge($this->headers($key), ['Prefer' => 'return=representation']))
            ->timeout(self::TIMEOUT)
            ->post("{$url}/rest/v1/banners", [
                'titulo'             => $titulo,
                'orden'              => $orden,
                'imagen_url'         => $imagenUrl,
                'accion_navegacion'  => $accionNavegacion,
                'activo'             => true,
                'creado_por'         => $creadoPor,
            ]);

        if (! $response->successful()) {
            Log::warning('Supabase create banner error', ['status' => $response->status(), 'body' => $response->body()]);
            throw new RuntimeException('Error al crear el banner.');
        }

        $rows = $response->json();

        return is_array($rows) && isset($rows[0]) ? $rows[0] : ($rows ?? []);
    }

    /** @return array<string, mixed> */
    public function updateBanner(string $id, array $fields): array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = Http::withHeaders(array_merge($this->headers($key), ['Prefer' => 'return=representation']))
            ->timeout(self::TIMEOUT)
            ->patch("{$url}/rest/v1/banners?id=eq.{$id}", $fields);

        if (! $response->successful()) {
            Log::warning('Supabase update banner error', ['id' => $id, 'status' => $response->status()]);
            throw new RuntimeException('Error al actualizar el banner.');
        }

        return $response->json()[0] ?? [];
    }

    public function deleteBanner(string $id): void
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = Http::withHeaders($this->headers($key))
            ->timeout(self::TIMEOUT)
            ->delete("{$url}/rest/v1/banners?id=eq.{$id}");

        if (! $response->successful()) {
            Log::warning('Supabase delete banner error', ['id' => $id, 'status' => $response->status()]);
            throw new RuntimeException('Error al eliminar el banner.');
        }
    }

    public function uploadBannerImage(string $fileName, string $fileContent, string $mimeType): string
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $path = "banners/{$fileName}";

        $response = Http::withHeaders([
            'apikey'        => $key,
            'Authorization' => 'Bearer ' . $key,
            'Content-Type'  => $mimeType,
        ])->timeout(15)->withBody($fileContent, $mimeType)
          ->post("{$url}/storage/v1/object/banners_beneficios/{$path}");

        if (! $response->successful()) {
            Log::warning('Supabase banner upload error', ['status' => $response->status()]);
            throw new RuntimeException('Error al subir la imagen del banner.');
        }

        return "{$url}/storage/v1/object/public/banners_beneficios/{$path}";
    }

    public function deleteBannerImage(string $imagenUrl): void
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $parts = explode('/banners_beneficios/', $imagenUrl, 2);
        if (count($parts) < 2) {
            return;
        }

        Http::withHeaders($this->headers($key))
            ->timeout(self::TIMEOUT)
            ->delete("{$url}/storage/v1/object/banners_beneficios/{$parts[1]}");
    }

    // ─── Staff ───────────────────────────────────────────────────────────────

    /** @return list<array<string, mixed>> */
    public function staffList(): array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = $this->get("{$url}/rest/v1/staff", $this->headers($key), [
            'select' => '*, usuarios(*)',
            'order'  => 'created_at.desc',
        ]);

        return $response->json() ?? [];
    }

    /** @return array<string, mixed> */
    public function callEdgeFunction(string $functionName, array $body): array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = Http::withHeaders([
            'apikey'        => $key,
            'Authorization' => 'Bearer ' . $key,
            'Content-Type'  => 'application/json',
        ])->timeout(10)
          ->post("{$url}/functions/v1/{$functionName}", $body);

        if (! $response->successful()) {
            Log::warning("Supabase edge function {$functionName} error", [
                'status' => $response->status(),
                'body'   => mb_substr($response->body(), 0, 500),
            ]);
            throw new RuntimeException($response->json('error') ?? $response->json('message') ?? "Error en {$functionName}.");
        }

        return $response->json() ?? [];
    }

    // ─── Notificaciones ──────────────────────────────────────────────────────

    /** @return list<array<string, mixed>> */
    public function notificacionesList(): array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = $this->get("{$url}/rest/v1/notificaciones", $this->headers($key), [
            'select' => '*',
            'order'  => 'created_at.desc',
        ]);

        return $response->json() ?? [];
    }

    /** @return array<string, mixed> */
    public function createNotificacion(array $data): array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = Http::withHeaders(array_merge($this->headers($key), ['Prefer' => 'return=representation']))
            ->timeout(self::TIMEOUT)
            ->post("{$url}/rest/v1/notificaciones", $data);

        if (! $response->successful()) {
            Log::warning('Supabase create notificacion error', ['status' => $response->status()]);
            throw new RuntimeException('Error al crear la notificación.');
        }

        $rows = $response->json();

        return is_array($rows) && isset($rows[0]) ? $rows[0] : ($rows ?? []);
    }

    /** @return array<string, mixed> */
    public function updateNotificacion(string $id, array $fields): array
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = Http::withHeaders(array_merge($this->headers($key), ['Prefer' => 'return=representation']))
            ->timeout(self::TIMEOUT)
            ->patch("{$url}/rest/v1/notificaciones?id=eq.{$id}", $fields);

        if (! $response->successful()) {
            throw new RuntimeException('Error al actualizar la notificación.');
        }

        return $response->json()[0] ?? [];
    }

    public function deleteNotificacion(string $id): void
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $response = Http::withHeaders($this->headers($key))
            ->timeout(self::TIMEOUT)
            ->delete("{$url}/rest/v1/notificaciones?id=eq.{$id}");

        if (! $response->successful()) {
            throw new RuntimeException('Error al eliminar la notificación.');
        }
    }

    public function uploadNotificacionImage(string $fileName, string $fileContent, string $mimeType): string
    {
        [$url, $key] = $this->config();
        $this->requireConfig($url, $key);

        $path = "notificaciones/{$fileName}";

        $response = Http::withHeaders([
            'apikey'        => $key,
            'Authorization' => 'Bearer ' . $key,
            'Content-Type'  => $mimeType,
        ])->timeout(15)->withBody($fileContent, $mimeType)
          ->post("{$url}/storage/v1/object/notificaciones/{$path}");

        if (! $response->successful()) {
            throw new RuntimeException('Error al subir la imagen de la notificación.');
        }

        return "{$url}/storage/v1/object/public/notificaciones/{$path}";
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private function get(string $url, array $headers, array $query, ?int $from = null, ?int $to = null): \Illuminate\Http\Client\Response
    {
        $request = Http::withHeaders($headers)->timeout(self::TIMEOUT);

        if ($from !== null && $to !== null) {
            $request = $request->withHeaders(['Range' => "{$from}-{$to}"]);
        }

        $response = $request->get($url, $query);

        if (! $response->successful() && $response->status() !== 206) {
            Log::warning('Supabase dashboard query error', [
                'url'    => $url,
                'status' => $response->status(),
                'body'   => mb_substr($response->body(), 0, 500),
            ]);
            throw new RuntimeException('Error al consultar el sistema de socios.');
        }

        return $response;
    }

    private function requireConfig(string $url, string $key): void
    {
        if ($url === '' || $key === '') {
            throw new RuntimeException('Configuración de Supabase de socios no disponible.');
        }
    }

    /** @return array{0: string, 1: string} */
    private function config(): array
    {
        return [
            rtrim((string) config('services.tadaima_loyalty.url'), '/'),
            (string) config('services.tadaima_loyalty.service_key'),
        ];
    }

    /** @return array<string, string> */
    private function headers(string $key, bool $withCount = false): array
    {
        $h = ['apikey' => $key, 'Authorization' => 'Bearer ' . $key];
        if ($withCount) {
            $h['Prefer'] = 'count=exact';
        }

        return $h;
    }
}
