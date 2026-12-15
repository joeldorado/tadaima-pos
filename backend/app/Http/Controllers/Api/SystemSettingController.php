<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SystemSetting;
use App\Support\ExchangeRateSetting;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SystemSettingController extends Controller
{
    /**
     * Llaves que cualquier rol puede escribir (2026-12-14). Todo lo demás es solo
     * admin, salvo `catalog_*` (admin o `can_edit_catalog`). Antes cualquier usuario
     * autenticado escribía cualquier llave: un cajero podía darse permisos de precio
     * (`price_permissions`) o prender `maintenance_mode` desde el API.
     *  - `exchange_rate`: autorizado por Pier; sus reglas viven en ExchangeRateSetting.
     */
    private const OPEN_KEYS = [ExchangeRateSetting::KEY];

    /**
     * GET /settings
     * Returns all settings for the authenticated user's company as a key→value map.
     */
    public function index(Request $request): JsonResponse
    {
        $companyId = $request->user()->company_id;

        $settings = SystemSetting::where('company_id', $companyId)
            ->orderBy('key')
            ->get()
            ->mapWithKeys(fn ($s) => [$s->key => $s->value]);

        return $this->success($settings);
    }

    /**
     * GET /settings/{key}
     * Returns a single setting by key.
     */
    public function show(Request $request, string $key): JsonResponse
    {
        $companyId = $request->user()->company_id;

        $setting = SystemSetting::where('company_id', $companyId)
            ->where('key', $key)
            ->first();

        if (!$setting) {
            return $this->error("Configuración '{$key}' no encontrada.", 404);
        }

        return $this->success(['key' => $setting->key, 'value' => $setting->value]);
    }

    /**
     * PUT /settings/{key}
     * Upserts a single setting.
     *
     * Body: { "value": "..." }
     */
    public function update(Request $request, string $key): JsonResponse
    {
        $request->validate([
            'value' => ['present', 'nullable', 'string', 'max:5000'],
        ]);

        if ($resp = $this->writeGateError([$key])) {
            return $resp;
        }

        $companyId = $request->user()->company_id;
        $value     = $request->input('value');

        // Tipo de cambio (2026-12-14, autorizado por Pier): cualquier rol lo cambia,
        // pero con rango válido, registro en Actividad y aviso en vivo a todas las cajas.
        $isRate = $key === ExchangeRateSetting::KEY;
        $before = null;
        if ($isRate) {
            if ($error = ExchangeRateSetting::validationError($value)) {
                return $this->error($error, 422, ['value' => [$error]]);
            }
            $value  = ExchangeRateSetting::normalize($value);
            $before = $this->currentValue($companyId, $key);
        }

        $setting = SystemSetting::updateOrCreate(
            ['company_id' => $companyId, 'key' => $key],
            ['value'      => $value]
        );

        if ($isRate) {
            ExchangeRateSetting::afterChange($before, (string) $value, (int) $companyId);
        }

        return $this->success(['key' => $setting->key, 'value' => $setting->value], 'Configuración guardada.');
    }

    /**
     * PUT /settings
     * Batch upsert — accepts a flat key→value object.
     *
     * Body: { "app_name": "Tadaima", "currency": "MXN", ... }
     */
    public function batchUpdate(Request $request): JsonResponse
    {
        $companyId = $request->user()->company_id;
        $payload   = $request->all();

        // Strip any non-scalar values
        $payload = array_filter($payload, fn ($v) => is_null($v) || is_scalar($v));

        if (empty($payload)) {
            return $this->error('El body no puede estar vacío.', 422);
        }

        // Todo el lote o nada: una sola llave sin permiso rechaza el lote completo.
        if ($resp = $this->writeGateError(array_keys($payload))) {
            return $resp;
        }

        // Tipo de cambio: mismas reglas que el endpoint de una clave.
        $rateBefore = null;
        $touchesRate = array_key_exists(ExchangeRateSetting::KEY, $payload);
        if ($touchesRate) {
            if ($error = ExchangeRateSetting::validationError($payload[ExchangeRateSetting::KEY])) {
                return $this->error($error, 422, [ExchangeRateSetting::KEY => [$error]]);
            }
            $payload[ExchangeRateSetting::KEY] = ExchangeRateSetting::normalize($payload[ExchangeRateSetting::KEY]);
            $rateBefore = $this->currentValue($companyId, ExchangeRateSetting::KEY);
        }

        // Espejo del límite del endpoint single-key (max:5000).
        foreach ($payload as $key => $value) {
            if (is_string($value) && strlen($value) > 5000) {
                return $this->error("El valor de '{$key}' excede el máximo de 5000 caracteres.", 422);
            }
        }

        foreach ($payload as $key => $value) {
            SystemSetting::updateOrCreate(
                ['company_id' => $companyId, 'key' => (string) $key],
                ['value'      => $value !== null ? (string) $value : null]
            );
        }

        if ($touchesRate) {
            ExchangeRateSetting::afterChange($rateBefore, (string) $payload[ExchangeRateSetting::KEY], (int) $companyId);
        }

        // Return full updated settings map
        $all = SystemSetting::where('company_id', $companyId)
            ->orderBy('key')
            ->get()
            ->mapWithKeys(fn ($s) => [$s->key => $s->value]);

        return $this->success($all, count($payload) . ' configuración(es) guardada(s).');
    }

    /**
     * Quién escribe qué: `catalog_*` → admin o can_edit_catalog (Catálogo v3);
     * OPEN_KEYS → cualquier rol; el resto → solo admin (403).
     *
     * @param  array<int|string>  $keys
     */
    private function writeGateError(array $keys): ?JsonResponse
    {
        $keys = array_map('strval', $keys);

        $touchesCatalog = false;
        $touchesAdminOnly = false;
        foreach ($keys as $key) {
            if (str_starts_with($key, 'catalog_')) {
                $touchesCatalog = true;
            } elseif (! in_array($key, self::OPEN_KEYS, true)) {
                $touchesAdminOnly = true;
            }
        }

        if ($touchesAdminOnly && ($resp = $this->adminOnlyError())) {
            return $resp;
        }

        return $touchesCatalog ? $this->catalogEditError() : null;
    }

    private function currentValue(int $companyId, string $key): ?string
    {
        return SystemSetting::where('company_id', $companyId)->where('key', $key)->value('value');
    }
}
