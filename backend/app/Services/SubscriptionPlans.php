<?php

namespace App\Services;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class SubscriptionPlans
{
    public function save(object $checkout, array $cart, ?int $resumeId = null): void
    {
        $resume = $resumeId ? DB::table('subscriptions')->where('id', $resumeId)->where('user_id', $checkout->user_id)->lockForUpdate()->first() : null;
        if ($resumeId && (! $resume || $resume->checkout_request_id || $resume->status !== 'pending' || ! in_array($resume->item_key, array_map(fn (array $item): string => $item['kind'].':'.$item['filename'], $cart), true))) {
            throw ValidationException::withMessages(['resume_subscription_id' => 'This pending plan cannot be updated. Return to Subscriptions and try again.']);
        }
        $parts = collect(json_decode($checkout->items, true, flags: JSON_THROW_ON_ERROR))->groupBy('key');
        $billing = json_decode($checkout->billing, true, flags: JSON_THROW_ON_ERROR);
        foreach ($cart as $item) {
            $key = $item['kind'].':'.$item['filename'];
            $components = $parts->get($key, collect());
            $plan = $components->firstWhere('is_addon', false);
            if (! $plan) {
                continue;
            }
            $start = CarbonImmutable::now('UTC');
            $end = $this->expiration($start, (int) $plan['duration']['value'], $plan['duration']['unit']);
            $fields = [
                'status' => 'pending', 'starts_at' => $start, 'expires_at' => $end,
                'checkout_request_id' => $checkout->id, 'user_id' => $checkout->user_id, 'item_key' => $key,
                'name' => $plan['name'], 'business_name' => $billing['business_name'] ?? $billing['name'],
                'source_item' => json_encode($item, JSON_THROW_ON_ERROR), 'components' => $components->toJson(),
                'duration_value' => $plan['duration']['value'], 'duration_unit' => $plan['duration']['unit'],
                'currency' => $checkout->currency,
                'total' => number_format($components->sum(fn (array $part): int => (int) round((float) $part['total'] * 100)) / 100, 2, '.', ''),
                'updated_at' => now(),
            ];
            $draft = DB::table('subscriptions')->where('user_id', $checkout->user_id)->where('item_key', $key)->whereNull('checkout_request_id')->where('status', 'pending')->lockForUpdate()->first();
            $target = $resume && $resume->item_key === $key ? $resume : $draft;
            if ($target) {
                DB::table('subscriptions')->where('id', $target->id)->update($fields);
            } else {
                DB::table('subscriptions')->insert($fields + ['auto_renewal' => false, 'created_at' => now()]);
            }
        }
    }

    public function expiration(CarbonImmutable $start, int $value, string $unit): CarbonImmutable
    {
        $end = match ($unit) {
            'day' => $start->addDays($value), 'week' => $start->addWeeks($value),
            'month' => $start->addMonthsNoOverflow($value), 'year' => $start->addYearsNoOverflow($value),
        };
        if ($end->year > 9999) {
            throw ValidationException::withMessages(['items' => 'This plan duration is too long. Choose a shorter duration.']);
        }

        return $end;
    }

    public function draft(int $userId, array $cart): void
    {
        DB::transaction(function () use ($userId, $cart): void {
            DB::table('users')->where('id', $userId)->lockForUpdate()->first();
            $quote = app(CheckoutQuote::class)->calculate($cart, null);
            $parts = collect($quote['items'])->groupBy('key');
            foreach ($cart as $item) {
                $key = $item['kind'].':'.$item['filename'];
                $components = $parts->get($key, collect());
                $plan = $components->firstWhere('is_addon', false);
                if (! $plan) {
                    continue;
                }
                $existing = DB::table('subscriptions')->where('user_id', $userId)->whereNull('checkout_request_id')->where('item_key', $key)->where('status', 'pending')->first();
                $fields = [
                    'user_id' => $userId, 'item_key' => $key, 'name' => $plan['name'],
                    'source_item' => json_encode($item, JSON_THROW_ON_ERROR), 'components' => $components->toJson(),
                    'duration_value' => $plan['duration']['value'], 'duration_unit' => $plan['duration']['unit'],
                    'currency' => $quote['currency'],
                    'total' => number_format($components->sum(fn (array $part): int => (int) round((float) $part['total'] * 100)) / 100, 2, '.', ''),
                    'updated_at' => now(),
                ];
                if ($existing) {
                    DB::table('subscriptions')->where('id', $existing->id)->update($fields);
                } else {
                    DB::table('subscriptions')->insert($fields + ['status' => 'pending', 'created_at' => now()]);
                }
            }
        });
    }
}
