<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdateInventoryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'quantity' => ['required', 'numeric', 'min:0'],
            'notes'    => ['nullable', 'string', 'max:500'],
            // Stock que mostraba la pantalla al abrir: si ya es otro, 422
            // STOCK_CHANGED. Opcional: la app móvil no lo manda (2026-12-07).
            'expected' => ['nullable', 'numeric'],
        ];
    }
}
