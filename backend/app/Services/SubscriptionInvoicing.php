<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class SubscriptionInvoicing
{
    public function ensure(int $subscriptionId, int $actor): object
    {
        return DB::transaction(function () use ($subscriptionId, $actor): object {
            $subscription = DB::table('subscriptions')->where('id', $subscriptionId)->lockForUpdate()->firstOrFail();
            if ($subscription->invoice_id) {
                return DB::table('invoices')->where('id', $subscription->invoice_id)->firstOrFail();
            }
            abort_unless($subscription->checkout_request_id && $subscription->status !== 'pending' && $subscription->status !== 'cancelled', 422, 'Complete and save checkout before recording a payment.');
            $checkout = DB::table('checkout_requests')->where('id', $subscription->checkout_request_id)->firstOrFail();
            $billing = json_decode($checkout->billing, true, flags: JSON_THROW_ON_ERROR);
            $parts = json_decode($subscription->components, true, flags: JSON_THROW_ON_ERROR);
            $invoice = app(InvoiceNumbering::class)->create([
                'request_id' => (string) Str::uuid(), 'customer_name' => $subscription->business_name ?: $billing['name'],
                'customer_email' => $billing['email'] ?? null, 'customer_phone' => $billing['phone'] ?? null,
                'customer_address' => implode(', ', array_filter(array_map(fn (string $key): string => $billing[$key] ?? '', ['address', 'city', 'state', 'postal_code', 'country']))),
                'issued_on' => now('Asia/Kolkata')->toDateString(),
                'items' => array_map(fn (array $part): array => ['description' => $part['name'], 'quantity' => 1, 'unit_price' => $part['total']], $parts),
                'notes' => 'Subscription: '.$subscription->name.'. Amounts include applicable taxes and checkout discounts.',
            ], $actor);
            DB::table('subscriptions')->where('id', $subscription->id)->update(['invoice_id' => $invoice->id, 'updated_at' => now()]);

            return $invoice;
        }, 3);
    }
}
