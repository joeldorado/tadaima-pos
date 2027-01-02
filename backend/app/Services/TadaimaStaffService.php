<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class TadaimaStaffService
{
    private string $baseUrl;
    private string $serviceKey;

    public function __construct()
    {
        $config = config('services.tadaima_loyalty');
        $this->baseUrl = rtrim($config['url'] ?? '', '/');
        $this->serviceKey = $config['service_key'] ?? '';
    }

    /**
     * List staff members with filters.
     */
    public function list(array $filters = []): array
    {
        $query = $this->client()
            ->from('usuarios')
            ->select('*, staff!inner(*, sucursales(nombre))');

        if (!empty($filters['search'])) {
            $term = '%' . $filters['search'] . '%';
            $query = $query->or->ilike('nombre', $term)->ilike('apellidos', $term);
        }

        if (!empty($filters['rol'])) {
            $query = $query->eq('staff.rol', $filters['rol']);
        } else {
            $query = $query->in('staff.rol', ['gerente', 'cajero']);
        }

        if (!empty($filters['sucursal_id'])) {
            $query = $query->eq('staff.sucursal_asignada_id', $filters['sucursal_id']);
        }

        $response = Http::withHeaders($this->headers())
            ->timeout(6)
            ->get("{$this->baseUrl}/rest/v1/usuarios", array_filter([
                'select' => '*, staff!inner(*, sucursales(nombre))',
                'order' => 'nombre.asc',
                'staff.rol' => empty($filters['rol'])
                    ? 'in.(gerente,cajero)'
                    : "eq.{$filters['rol']}",
                'or' => !empty($filters['search'])
                    ? "(nombre.ilike.%{$filters['search']}%,apellidos.ilike.%{$filters['search']}%)"
                    : null,
                'staff.sucursal_asignada_id' => !empty($filters['sucursal_id'])
                    ? "eq.{$filters['sucursal_id']}"
                    : null,
            ]));

        if ($response->failed()) {
            Log::error('TadaimaStaff::list failed', [
                'status' => $response->status(),
                'body' => $response->body(),
            ]);
            throw new \RuntimeException('Error al consultar el personal');
        }

        return $response->json();
    }

    /**
     * Get sucursales list.
     */
    public function sucursales(): array
    {
        $response = Http::withHeaders($this->headers())
            ->timeout(6)
            ->get("{$this->baseUrl}/rest/v1/sucursales", [
                'select' => 'id,nombre',
                'activo' => 'eq.true',
                'order' => 'nombre.asc',
            ]);

        if ($response->failed()) {
            Log::error('TadaimaStaff::sucursales failed', [
                'status' => $response->status(),
                'body' => $response->body(),
            ]);
            throw new \RuntimeException('Error al consultar sucursales');
        }

        return $response->json();
    }

    /**
     * Create a new staff member via edge function.
     */
    public function create(array $data): array
    {
        $response = Http::withHeaders($this->edgeFunctionHeaders())
            ->timeout(10)
            ->post("{$this->baseUrl}/functions/v1/create-user", [
                'nombre' => $data['nombre'],
                'apellidos' => $data['apellidos'],
                'rol' => $data['rol'],
                'sucursal_id' => $data['sucursal_id'],
            ]);

        if ($response->failed()) {
            Log::error('TadaimaStaff::create failed', [
                'status' => $response->status(),
                'body' => $response->body(),
            ]);
            $msg = $response->json('error') ?? $response->json('message') ?? 'Error al crear usuario';
            throw new \RuntimeException($msg);
        }

        return $response->json();
    }

    /**
     * Update a staff member via edge function.
     */
    public function update(string $userId, array $data): array
    {
        $response = Http::withHeaders($this->edgeFunctionHeaders())
            ->timeout(10)
            ->post("{$this->baseUrl}/functions/v1/update-user", array_filter([
                'user_id' => $userId,
                'nombre' => $data['nombre'] ?? null,
                'apellidos' => $data['apellidos'] ?? null,
                'rol' => $data['rol'] ?? null,
                'sucursal_id' => $data['sucursal_id'] ?? null,
                'activo' => $data['activo'] ?? null,
            ]));

        if ($response->failed()) {
            Log::error('TadaimaStaff::update failed', [
                'status' => $response->status(),
                'body' => $response->body(),
            ]);
            $msg = $response->json('error') ?? $response->json('message') ?? 'Error al actualizar usuario';
            throw new \RuntimeException($msg);
        }

        return $response->json();
    }

    /**
     * Suspend or reactivate a staff member.
     */
    public function toggleStatus(string $userId, bool $activo): array
    {
        return $this->update($userId, ['activo' => $activo]);
    }

    /**
     * Reset a staff member's password via edge function.
     */
    public function resetPassword(string $userId): array
    {
        $response = Http::withHeaders($this->edgeFunctionHeaders())
            ->timeout(10)
            ->post("{$this->baseUrl}/functions/v1/reset-password", [
                'user_id' => $userId,
            ]);

        if ($response->failed()) {
            Log::error('TadaimaStaff::resetPassword failed', [
                'status' => $response->status(),
                'body' => $response->body(),
            ]);
            $msg = $response->json('error') ?? $response->json('message') ?? 'Error al resetear contraseña';
            throw new \RuntimeException($msg);
        }

        return $response->json();
    }

    private function headers(): array
    {
        return [
            'apikey' => $this->serviceKey,
            'Authorization' => "Bearer {$this->serviceKey}",
            'Content-Type' => 'application/json',
        ];
    }

    private function edgeFunctionHeaders(): array
    {
        return [
            'Authorization' => "Bearer {$this->serviceKey}",
            'Content-Type' => 'application/json',
        ];
    }
}
