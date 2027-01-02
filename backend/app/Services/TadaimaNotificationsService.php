<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;

class TadaimaNotificationsService
{
    private string $url;
    private string $key;

    public function __construct()
    {
        $this->url = rtrim(config('services.tadaima_loyalty.url'), '/');
        $this->key = config('services.tadaima_loyalty.service_key');
    }

    public function list(): array
    {
        $response = Http::withHeaders([
            'apikey'        => $this->key,
            'Authorization' => "Bearer {$this->key}",
        ])->get("{$this->url}/rest/v1/notificaciones", [
            'select'   => '*',
            'order'    => 'created_at.desc',
        ]);

        if (! $response->successful()) {
            abort(502, 'Error al consultar notificaciones: ' . $response->body());
        }

        return $response->json();
    }

    public function getById(string $id): ?array
    {
        $response = Http::withHeaders([
            'apikey'        => $this->key,
            'Authorization' => "Bearer {$this->key}",
        ])->get("{$this->url}/rest/v1/notificaciones", [
            'select' => '*',
            'id'     => "eq.{$id}",
        ]);

        if (! $response->successful()) {
            abort(502, 'Error al consultar notificación: ' . $response->body());
        }

        $data = $response->json();

        return $data[0] ?? null;
    }

    /**
     * Upload image to the `notificaciones` bucket and return the public URL.
     */
    public function uploadImage(string $fileName, string $mimeType, string $contents): string
    {
        $timestamp = (int) (microtime(true) * 1000);
        $ext = pathinfo($fileName, PATHINFO_EXTENSION) ?: 'jpg';
        $path = "{$timestamp}.{$ext}";

        $response = Http::withHeaders([
            'apikey'        => $this->key,
            'Authorization' => "Bearer {$this->key}",
            'Content-Type'  => $mimeType,
            'x-upsert'     => 'true',
        ])->withBody($contents, $mimeType)
          ->post("{$this->url}/storage/v1/object/notificaciones/{$path}");

        if (! $response->successful()) {
            abort(502, 'Error al subir imagen: ' . $response->body());
        }

        return "{$this->url}/storage/v1/object/public/notificaciones/{$path}";
    }

    /**
     * Delete an image from the `notificaciones` bucket by its public URL.
     */
    public function deleteImage(string $publicUrl): void
    {
        $prefix = "/storage/v1/object/public/notificaciones/";
        $pos = strpos($publicUrl, $prefix);

        if ($pos === false) {
            return;
        }

        $fileName = substr($publicUrl, $pos + strlen($prefix));

        Http::withHeaders([
            'apikey'        => $this->key,
            'Authorization' => "Bearer {$this->key}",
        ])->delete("{$this->url}/storage/v1/object/notificaciones", [
            'prefixes' => [$fileName],
        ]);
    }

    /**
     * Send a new notification via the edge function (creates + pushes).
     */
    public function send(string $titulo, string $descripcion, ?string $imagenUrl): array
    {
        $response = Http::withHeaders([
            'Authorization' => "Bearer {$this->key}",
        ])->post("{$this->url}/functions/v1/send-notification", array_filter([
            'titulo'      => $titulo,
            'descripcion' => $descripcion,
            'imagen_url'  => $imagenUrl,
        ]));

        if (! $response->successful()) {
            abort(502, 'Error al enviar notificación: ' . $response->body());
        }

        return $response->json() ?? [];
    }

    /**
     * Update an existing notification (direct table update, no push).
     */
    public function update(string $id, string $titulo, string $descripcion, ?string $imagenUrl): void
    {
        $body = [
            'titulo'      => $titulo,
            'descripcion' => $descripcion,
        ];

        if ($imagenUrl !== null) {
            $body['imagen_url'] = $imagenUrl;
        }

        $response = Http::withHeaders([
            'apikey'        => $this->key,
            'Authorization' => "Bearer {$this->key}",
            'Content-Type'  => 'application/json',
            'Prefer'        => 'return=minimal',
        ])->patch("{$this->url}/rest/v1/notificaciones?id=eq.{$id}", $body);

        if (! $response->successful()) {
            abort(502, 'Error al actualizar notificación: ' . $response->body());
        }
    }

    /**
     * Delete a notification (does NOT clean up its image, matching Flutter behavior).
     */
    public function delete(string $id): void
    {
        $response = Http::withHeaders([
            'apikey'        => $this->key,
            'Authorization' => "Bearer {$this->key}",
        ])->delete("{$this->url}/rest/v1/notificaciones?id=eq.{$id}");

        if (! $response->successful()) {
            abort(502, 'Error al eliminar notificación: ' . $response->body());
        }
    }
}
