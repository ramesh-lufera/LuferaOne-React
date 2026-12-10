<?php

namespace App\Services;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class SubscriptionRenewals
{
    public function subscription(User $actor, int $id, bool $lock = false): object
    {
        $query = DB::table('subscriptions')->where('id', $id)
            ->when(! app(RoleAccess::class)->allows($actor, 'subscriptions'), fn ($query) => $query->where('user_id', $actor->id));
        $subscription = $query->when($lock, fn ($query) => $query->lockForUpdate())->first();
        abort_unless($subscription, 404);

        return $subscription;
    }

    public function pending(int $subscriptionId): ?object
    {
        return DB::table('checkout_requests')->where('renewal_subscription_id', $subscriptionId)
            ->whereIn('status', ['unpaid', 'paid'])->whereNull('renewal_applied_at')->latest('id')->first();
    }

    public function version(object $subscription): string
    {
        return hash('sha256', json_encode([$subscription->id, $subscription->expires_at], JSON_THROW_ON_ERROR));
    }

    public function quote(object $subscription, array $selection, ?string $promoCode): array
    {
        abort_unless($subscription->status === 'active' && $subscription->checkout_request_id, 422, 'Only an existing active or expired plan can be renewed.');
        $source = json_decode($subscription->source_item, true, flags: JSON_THROW_ON_ERROR);
        abort_unless(in_array($source['kind'] ?? null, ['packages', 'products'], true), 422, 'This plan is no longer available for renewal.');
        $catalog = DB::table($source['kind'])->where('page_slug', $source['filename'])->first();
        abort_unless($catalog, 422, 'This plan is no longer available for renewal.');
        $terms = $source['kind'] === 'packages'
            ? json_decode($catalog->durations, true, flags: JSON_THROW_ON_ERROR)
            : [['value' => $catalog->duration_value, 'unit' => $catalog->duration_unit, 'preview_price' => $catalog->preview_price]];
        $index = collect($terms)->search(fn (array $term): bool => (int) $term['value'] === (int) $selection['value'] && $term['unit'] === $selection['unit']);
        abort_if($index === false, 422, 'This duration is no longer available for renewal. Choose another duration.');
        $item = ['kind' => $source['kind'], 'filename' => $source['filename'], 'selected' => $index, 'addonIds' => []];
        $quote = app(CheckoutQuote::class)->calculate([$item], $promoCode);
        $quote['items'][0]['preview_price'] = $terms[$index]['preview_price'] ?? null;
        $checkout = DB::table('checkout_requests')->find($subscription->checkout_request_id);

        return [
            'quote' => $quote,
            'renewal' => [
                'name' => $subscription->name, 'term' => $quote['items'][0]['duration'],
                'preview_price' => $quote['items'][0]['preview_price'], 'version' => $this->version($subscription),
                'expires_at' => $this->expiration($subscription, $quote['items'][0]['duration'])->toDateString(),
                'billing' => json_decode($checkout->billing ?? '{}', true, flags: JSON_THROW_ON_ERROR),
                'payment_method' => $checkout->payment_method ?? 'Bank Transfer',
            ],
        ];
    }

    public function invoice(object $checkout, int $actor): object
    {
        $billing = json_decode($checkout->billing, true, flags: JSON_THROW_ON_ERROR);
        $parts = json_decode($checkout->items, true, flags: JSON_THROW_ON_ERROR);

        return app(InvoiceNumbering::class)->create([
            'request_id' => (string) Str::uuid(), 'customer_name' => ($billing['business_name'] ?? null) ?: $billing['name'],
            'customer_email' => $billing['email'], 'customer_phone' => $billing['phone'],
            'customer_address' => implode(', ', array_filter([$billing['address'], $billing['city'], $billing['state'] ?? null, $billing['postal_code'], $billing['country']])),
            'issued_on' => now('Asia/Kolkata')->toDateString(),
            'items' => [['description' => $parts[0]['name'].' renewal', 'quantity' => 1, 'unit_price' => $checkout->total]],
        ], $actor);
    }

    private function summary(object $checkout): array
    {
        $summary = ['reference' => $checkout->reference, 'status' => $checkout->status, 'payment_method' => $checkout->payment_method,
            'total' => number_format((float) $checkout->total, 2, '.', ''), 'currency' => $checkout->currency];
        $summary['renewal_applied'] = (bool) $checkout->renewal_applied_at;
        if ($checkout->renewal_invoice_id) {
            $invoice = DB::table('invoices')->find($checkout->renewal_invoice_id);
            $paid = DB::table('payments')->where('invoice_id', $invoice->id)->sum('amount_cents');
            $summary += ['invoice_id' => $invoice->id, 'invoice_number' => $invoice->invoice_number,
                'balance_cents' => max(0, (int) $invoice->total_cents - (int) $paid)];
        }

        return $summary;
    }

    public function savedCart(object $subscription, object $checkout): array
    {
        $items = json_decode($checkout->items, true, flags: JSON_THROW_ON_ERROR);
        $term = $items[0]['duration'];

        return [
            'checkout' => $this->summary($checkout),
            'quote' => ['items' => $items, 'currency' => $checkout->currency, 'subtotal' => $checkout->subtotal,
                'discount' => $checkout->discount, 'tax' => $checkout->tax, 'total' => $checkout->total, 'promo_code' => $checkout->promo_code],
            'renewal' => ['name' => $subscription->name, 'term' => $term,
                'preview_price' => $items[0]['preview_price'] ?? null, 'version' => $this->version($subscription),
                'expires_at' => $checkout->renewal_applied_at ? CarbonImmutable::parse($subscription->expires_at, 'UTC')->toDateString() : $this->expiration($subscription, $term)->toDateString(),
                'billing' => json_decode($checkout->billing, true, flags: JSON_THROW_ON_ERROR), 'payment_method' => $checkout->payment_method],
        ];
    }

    public function completePayment(object $checkout, object $invoice): void
    {
        if ($checkout->status === 'paid' || DB::table('payments')->where('invoice_id', $invoice->id)->sum('amount_cents') < $invoice->total_cents) {
            return;
        }
        DB::table('checkout_requests')->where('id', $checkout->id)->update(['status' => 'paid', 'updated_at' => now()]);
    }

    public function apply(object $subscription, object $checkout): void
    {
        if ($checkout->renewal_applied_at) {
            return;
        }
        abort_unless($subscription->status === 'active', 422, 'This subscription is no longer eligible for renewal.');
        $term = json_decode($checkout->items, true, flags: JSON_THROW_ON_ERROR)[0]['duration'];
        DB::table('subscriptions')->where('id', $subscription->id)->update([
            'duration_value' => $term['value'], 'duration_unit' => $term['unit'],
            'expires_at' => $this->expiration($subscription, $term), 'updated_at' => now(),
        ]);
        DB::table('checkout_requests')->where('id', $checkout->id)->update([
            'renewal_applied_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function expiration(object $subscription, array $term): CarbonImmutable
    {
        $start = CarbonImmutable::now('UTC');
        if ($subscription->expires_at) {
            $start = $start->max(CarbonImmutable::parse($subscription->expires_at, 'UTC'));
        }

        return app(SubscriptionPlans::class)->expiration($start, (int) $term['value'], $term['unit']);
    }
}
