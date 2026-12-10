<?php

namespace App\Http\Requests;

use Illuminate\Validation\Rule;

class SaveCheckoutRequest extends CheckoutQuoteRequest
{
    public function rules(): array
    {
        return parent::rules() + [
            'resume_subscription_id' => ['nullable', 'integer', 'min:1', 'prohibits:renewal'],
            'customer_id' => ['sometimes', 'required', 'integer', 'min:1', 'prohibits:resume_subscription_id,renewal'],
            'request_key' => ['required', 'uuid'],
            'renewal_version' => ['required_with:renewal', 'string', 'size:64'],
            'payment_method' => ['required', Rule::in(['Bank Transfer', 'Direct Pay', 'PayPal'])],
            'billing' => ['required', 'array:name,email,phone,address,city,state,postal_code,country,business_name'],
            'billing.business_name' => ['nullable', 'string', 'max:150'],
            'billing.name' => ['required', 'string', 'max:150'],
            'billing.email' => ['required', 'email', 'max:254'],
            'billing.phone' => ['required', 'string', 'max:30'],
            'billing.address' => ['required', 'string', 'max:1000'],
            'billing.city' => ['required', 'string', 'max:100'],
            'billing.state' => ['nullable', 'string', 'max:100'],
            'billing.postal_code' => ['required', 'string', 'max:20'],
            'billing.country' => ['required', 'string', 'max:100'],
        ];
    }
}
