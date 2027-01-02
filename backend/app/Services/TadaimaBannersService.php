<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class TadaimaBannersService
{
    private string $baseUrl;
    private string $serviceKey;

    public function __construct()
    {
        $config = config('services.tadaima_loyalty');
        $this->baseUrl = rtrim($config['url'] ?? '', '/');
        $this->serviceKey = $config['service_key'] ?? '';
    }

    public function list(): array
    {
        $response = Http::withHeaders($this->headers())
            ->timeout(6)
            ->get("{$this->baseUrl}/rest/v1/banners", [
                'select' => '*',
                'order' => 'orden.asc',
            ]);

        if ($response->failed()) {
            Log::error('TadaimaBanners::list failed', ['status' => $response->status()]);
            throw new \RuntimeException('Error al consultar banners');
        }

        return $response->json();
    }

    public function create(array $data, ?string $imageContent = null, ?string $imageName = null): array
    {
        $imageUrl = null;

        if ($imageContent && $imageName) {
            $imageUrl = $this->uploadImage($imageContent, $imageName, 'banners_beneficios');
        }

        $response = Http::withHeaders($this->headers())
            ->timeout(6)
            ->post("{$this->baseUrl}/rest/v1/banners", [
                'titulo' => $data['titulo'],
                'orden' => $data['orden'] ?? 0,
                'imagen_url' => $imageUrl ?? '',
                'activo' => true,
                'accion_navegacion' => $data['accion_navegacion'] ?? null,
            ]);

        if ($response->failed()) {
            Log::error('TadaimaBanners::create failed', ['status' => $response->status(), 'body' => $response->body()]);
            throw new \RuntimeException('Error al crear banner');
        }

        return $response->json() ?? ['success' => true];
    }

    public function update(string $id, array $data): array
    {
        $response = Http::withHeaders($this->headers())
            ->timeout(6)
            ->patch("{$this->baseUrl}/rest/v1/banners?id=eq.{$id}", array_filter([
                'titulo' => $data['titulo'] ?? null,
                'orden' => $data['orden'] ?? null,
                'accion_navegacion' => $data['accion_navegacion'] ?? null,
            ]));

        if ($response->failed()) {
            Log::error('TadaimaBanners::update failed', ['status' => $response->status()]);
            throw new \RuntimeException('Error al actualizar banner');
        }

        return $response->json() ?? ['success' => true];
    }

    public function delete(string $id, ?string $imageUrl = null): void
    {
        if ($imageUrl) {
            $this->deleteImage($imageUrl, 'banners_beneficios');
        }

        $response = Http::withHeaders($this->headers())
            ->timeout(6)
            ->delete("{$this->baseUrl}/rest/v1/banners?id=eq.{$id}");

        if ($response->failed()) {
            Log::error('TadaimaBanners::delete failed', ['status' => $response->status()]);
            throw new \RuntimeException('Error al eliminar banner');
        }
    }

    // ── Storage helpers ──

    private function uploadImage(string $base64Content, string $fileName, string $bucket): string
    {
        $ext = pathinfo($fileName, PATHINFO_EXTENSION) ?: 'jpg';
        $path = 'banners/' . time() . '_' . $fileName;

        $response = Http::withHeaders([
            'apikey' => $this->serviceKey,
            'Authorization' => "Bearer {$this->serviceKey}",
            'Content-Type' => "image/{$ext}",
        ])
            ->withBody(base64_decode($base64Content), "image/{$ext}")
            ->timeout(15)
            ->post("{$this->baseUrl}/storage/v1/object/{$bucket}/{$path}");

        if ($response->failed()) {
            Log::error('TadaimaBanners::uploadImage failed', ['status' => $response->status()]);
            throw new \RuntimeException('Error al subir imagen');
        }

        return "{$this->baseUrl}/storage/v1/object/public/{$bucket}/{$path}";
    }

    private function deleteImage(string $imageUrl, string $bucket): void
    {
        $parts = explode("/{$bucket}/", $imageUrl);
        $path = $parts[1] ?? null;

        if (! $path) {
            return;
        }

        try {
            Http::withHeaders($this->headers())
                ->timeout(6)
                ->delete("{$this->baseUrl}/storage/v1/object/{$bucket}", [
                    'prefixes' => [$path],
                ]);
        } catch (\Throwable $e) {
            Log::warning('TadaimaBanners::deleteImage failed', ['error' => $e->getMessage()]);
        }
    }

    private function headers(): array
    {
        return [
            'apikey' => $this->serviceKey,
            'Authorization' => "Bearer {$this->serviceKey}",
            'Content-Type' => 'application/json',
        ];
    }
}
