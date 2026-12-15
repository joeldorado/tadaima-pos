<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\ExchangeRateSetting;
use App\Support\Realtime\RealtimeToken;
use App\Support\Realtime\StockBroadcastSql;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Credenciales para el stock en vivo (Supabase Realtime, 2026-12-03).
 *
 * GET /realtime/token → lo que el cliente (web o app) necesita para escuchar el
 * canal de SU tienda. No consulta la base: cero viajes a Supabase.
 * Sin configurar (faltan las variables) responde `enabled: false` y el cliente
 * sigue como siempre, con el botón «Actualizar».
 */
class RealtimeController extends Controller
{
    public function token(Request $request): JsonResponse
    {
        $user = $request->user();
        $config = config('services.supabase_realtime');
        $url = (string) ($config['url'] ?? '');
        $key = (string) ($config['publishable_key'] ?? '');
        $secret = (string) ($config['jwt_secret'] ?? '');

        if (! $user instanceof User || $url === '' || $key === '' || $secret === '') {
            return $this->success(['enabled' => false]);
        }

        $isAdmin = $user->isAdminRole();
        if (! $isAdmin && $user->store_id === null) {
            // Sin tienda asignada no hay canal que escuchar.
            return $this->success(['enabled' => false]);
        }

        $now = time();
        $issuer = new RealtimeToken($secret);

        return $this->success([
            'enabled' => true,
            'url' => rtrim($url, '/'),
            'apikey' => $key,
            'token' => $issuer->issueFor($user, $now),
            'expires_at' => $now + RealtimeToken::TTL_SECONDS,
            'stock_topic_prefix' => StockBroadcastSql::TOPIC_PREFIX,
            'stock_event' => StockBroadcastSql::EVENT,
            // Mismo canal: aviso del tipo de cambio global (2026-12-14), payload {rate}.
            'exchange_rate_event' => ExchangeRateSetting::EVENT,
            // null = admin: puede escuchar la tienda que tenga activa.
            'store_id' => $isAdmin ? null : (int) $user->store_id,
        ]);
    }
}
