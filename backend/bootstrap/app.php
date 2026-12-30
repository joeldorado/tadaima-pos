<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        apiPrefix: 'api/v1',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'auth' => \App\Http\Middleware\Authenticate::class,
        ]);
        // El freno de ráfagas va ANTES de autenticar y de resolver bindings: así
        // un 429 no abre conexión a Supabase (ApiBurstGuard, 2026-11-24).
        $middleware->prependToPriorityList(
            before: \Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests::class,
            prepend: \App\Http\Middleware\ApiBurstGuard::class,
        );
        // Las PCs de las tiendas se comparten: el navegador no guarda en su disco las
        // respuestas del API (2026-12-29).
        $middleware->api(append: [\Illuminate\Http\Middleware\SetCacheHeaders::using('no_store')]);
        // Toca users.last_seen_at en cada request /api/* autenticada (dedupe 30s).
        // Admin/gerente lo lee vía GET /users/online para saber quién está
        // conectado al POS aunque no haya abierto caja todavía.
        if (($_ENV['APP_ENV'] ?? getenv('APP_ENV') ?: null) === 'prodro') {
            // Entorno local LEYENDO prod (ver ReadOnlyDatabase): la sesión de BD
            // queda en solo lectura y no se toca users.last_seen_at.
            $middleware->api(prepend: [\App\Http\Middleware\ReadOnlyDatabase::class]);
        } else {
            $middleware->api(append: [\App\Http\Middleware\TouchLastSeen::class]);
        }
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // No autenticado → 401 JSON (evita redirigir a ruta "login" inexistente)
        $exceptions->render(function (\Illuminate\Auth\AuthenticationException $e, $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return response()->json(['success' => false, 'error' => 'No autenticado.'], 401);
            }
        });

        // Sin permisos → 403 JSON
        $exceptions->render(function (\Illuminate\Auth\Access\AuthorizationException $e, $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return response()->json(['success' => false, 'error' => 'Sin permisos.'], 403);
            }
        });

        // Validación → JSON consistente para todas las rutas /api/*
        $exceptions->render(function (\Illuminate\Validation\ValidationException $e, $request) {
            if ($request->is('api/*')) {
                // TadaimaUS público (api/v1/us/*): el consumidor es el cliente
                // final de la tienda US — mensaje del envelope en inglés (los
                // mensajes por campo ya vienen en inglés del FormRequest).
                $error = $request->is('api/*/us/*')
                    ? 'The submitted data is not valid.'
                    : 'Los datos enviados no son válidos.';
                return response()->json([
                    'success' => false,
                    'error'   => $error,
                    'errors'  => $e->errors(),
                ], 422);
            }
        });

        // Modelo no encontrado → 404 JSON
        $exceptions->render(function (\Illuminate\Database\Eloquent\ModelNotFoundException $e, $request) {
            if ($request->is('api/*')) {
                $model = class_basename($e->getModel());
                return response()->json([
                    'success' => false,
                    'error'   => "{$model} no encontrado.",
                ], 404);
            }
        });

        // Ruta no encontrada → 404 JSON
        $exceptions->render(function (\Symfony\Component\HttpKernel\Exception\NotFoundHttpException $e, $request) {
            if ($request->is('api/*')) {
                return response()->json(['success' => false, 'error' => 'Ruta no encontrada.'], 404);
            }
        });
    })->create();
