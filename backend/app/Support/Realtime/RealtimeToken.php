<?php

declare(strict_types=1);

namespace App\Support\Realtime;

use App\Models\User;

/**
 * Token corto para escuchar los canales privados de Supabase Realtime.
 *
 * El POS usa Sanctum, no Supabase Auth: Laravel firma (HS256, con el JWT secret
 * del proyecto) un JWT que dice a qué tienda pertenece el usuario. La política
 * de `realtime.messages` (StockBroadcastSql::installPolicy) lee esos claims.
 *
 * Las tablas del POS no tienen permisos para `authenticated` (hardening de
 * 2026-08): este token sirve para ESCUCHAR canales, no para leer datos.
 */
final class RealtimeToken
{
    public const TTL_SECONDS = 3600;

    public function __construct(
        private readonly string $secret,
        private readonly int $ttlSeconds = self::TTL_SECONDS,
    ) {
    }

    /** Claims del token para un usuario del POS. */
    public function claimsFor(User $user, int $now): array
    {
        $isAdmin = $user->isAdminRole();

        return [
            'iss' => 'tadaima-pos',
            'aud' => 'authenticated',
            'role' => 'authenticated',
            'iat' => $now,
            'exp' => $now + $this->ttlSeconds,
            'pos_user_id' => (string) $user->id,
            // String a propósito: la política compara texto contra el nombre del canal.
            'store_id' => $user->store_id !== null ? (string) $user->store_id : null,
            'pos_admin' => $isAdmin,
        ];
    }

    public function issueFor(User $user, ?int $now = null): string
    {
        return $this->sign($this->claimsFor($user, $now ?? time()));
    }

    public function sign(array $claims): string
    {
        $header = self::base64Url(json_encode(['alg' => 'HS256', 'typ' => 'JWT'], JSON_THROW_ON_ERROR));
        $payload = self::base64Url(json_encode($claims, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));
        $signature = self::base64Url(hash_hmac('sha256', "{$header}.{$payload}", $this->secret, true));

        return "{$header}.{$payload}.{$signature}";
    }

    private static function base64Url(string $bytes): string
    {
        return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
    }
}
