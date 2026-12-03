<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class CheckoutQuoteRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'items' => ['required', 'array', 'list', 'min:1', 'max:50'],
            'items.*' => ['required', 'array:kind,filename,selected,addonIds'],
            'items.*.kind' => ['required', Rule::in(['packages', 'products'])],
            'items.*.filename' => ['required', 'string', 'max:255'],
            'items.*.selected' => ['required', 'integer', 'min:0', 'max:49'],
            'items.*.addonIds' => ['sometimes', 'array', 'list', 'max:100'],
            'items.*.addonIds.*' => ['required', 'integer', 'min:1'],
            'promo_code' => ['nullable', 'string', 'max:150'],
        ];
    }
}
