<?php

namespace App\Services;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class SubscriptionUpgrades
{
    public function options(object $subscription): array
    {
        $hasPendingUpgrade = DB::table('subscription_upgrades as u')->join('subscriptions as s', 's.id', '=', 'u.to_subscription_id')
            ->where('u.from_subscription_id', $subscription->id)->where('s.status', 'pending')->exists();
        abort_unless(($subscription->status === 'active' || ($subscription->status === 'inactive' && $hasPendingUpgrade)) && $subscription->starts_at && $subscription->expires_at && CarbonImmutable::parse($subscription->expires_at, 'UTC')->isFuture(), 422, 'Only active, unexpired plans can be upgraded.');
        $source = json_decode($subscription->source_item, true, flags: JSON_THROW_ON_ERROR);
        $kind = $source['kind'];
        abort_unless(in_array($kind, ['packages', 'products'], true), 422);
        $current = DB::table($kind)->where('page_slug', $source['filename'])->first();
        abort_unless($current, 422, 'The current plan is no longer in the catalog. Contact support to upgrade.');
        $parts = json_decode($subscription->components, true, flags: JSON_THROW_ON_ERROR);
        $base = collect($parts)->firstWhere('is_addon', false);
        $currentPrice = (int) round((float) ($base['base_amount'] ?? $base['total'] ?? $subscription->total) * 100);
        $currentTerms = $kind === 'packages' ? json_decode($current->durations, true, flags: JSON_THROW_ON_ERROR) : [['value' => $current->duration_value, 'unit' => $current->duration_unit]];
        foreach ($currentTerms as $index => $term) {
            if ((int) $term['value'] === (int) $subscription->duration_value && $term['unit'] === $subscription->duration_unit) {
                $currentQuote = app(CheckoutQuote::class)->calculate([['kind' => $kind, 'filename' => $current->page_slug, 'selected' => $index]], null);
                $currentPrice = (int) round((float) $currentQuote['items'][0]['base_amount'] * 100);
                break;
            }
        }
        $credit = $this->credit($subscription);
        $options = [];
        foreach (DB::table($kind)->where('category_id', $current->category_id)->where('id', '!=', $current->id)->get() as $plan) {
            $terms = $kind === 'packages' ? json_decode($plan->durations, true, flags: JSON_THROW_ON_ERROR) : [['value' => $plan->duration_value, 'unit' => $plan->duration_unit, 'price' => $plan->price]];
            foreach ($terms as $index => $term) {
                if ((int) $term['value'] !== (int) $subscription->duration_value || $term['unit'] !== $subscription->duration_unit) {
                    continue;
                }
                $item = ['kind' => $kind, 'filename' => $plan->page_slug, 'selected' => $index, 'addonIds' => []];
                $quote = app(CheckoutQuote::class)->calculate([$item], null);
                $price = (int) round((float) $quote['items'][0]['base_amount'] * 100);
                if ($price <= $currentPrice) {
                    continue;
                }
                $total = (int) round((float) $quote['total'] * 100);
                $appliedCredit = min($total, $credit['credit_cents']);
                $options[] = [
                    'id' => $plan->id, 'name' => $plan->name, 'features' => json_decode($plan->inclusions, true, flags: JSON_THROW_ON_ERROR),
                    'price_cents' => $price, 'tax_cents' => (int) round((float) $quote['tax'] * 100), 'tax' => $quote['items'][0]['tax'],
                    'total_cents' => $total, 'credit_cents' => $appliedCredit, 'amount_due_cents' => $total - $appliedCredit,
                    'item' => $item, 'quote' => $quote,
                ];
                break;
            }
        }
        usort($options, fn (array $a, array $b): int => $a['price_cents'] <=> $b['price_cents']);
        $pending = DB::table('subscription_upgrades as u')->join('subscriptions as s', 's.id', '=', 'u.to_subscription_id')
            ->where('u.from_subscription_id', $subscription->id)->where('s.status', 'pending')->first(['s.id', 's.invoice_id', 's.name', 'u.from_subscription_id', 'u.target_plan_id', 'u.total_cents', 'u.credit_cents', 'u.unused_days', 's.checkout_request_id', 's.expires_at']);
        if ($pending) {
            $pending->paid_cents = (int) DB::table('payments')->where('invoice_id', $pending->invoice_id)->sum('amount_cents');
            $pending->can_cancel = $pending->paid_cents === 0;
            $invoiceTotal = (int) DB::table('invoices')->where('id', $pending->invoice_id)->value('total_cents');
            $pendingParts = json_decode(DB::table('checkout_requests')->where('id', $pending->checkout_request_id)->value('items'), true, flags: JSON_THROW_ON_ERROR);
            $tax = $pendingParts[0]['tax'] ?? null;
            $rate = (float) ($tax['rate'] ?? 0);
            $originalTax = (int) round((int) $pending->total_cents * $rate / (100 + $rate));
            foreach ($options as &$option) {
                if ((int) $option['id'] === (int) $pending->target_plan_id) {
                    $option = array_replace($option, [
                        'total_cents' => (int) $pending->total_cents, 'credit_cents' => (int) $pending->credit_cents,
                        'price_cents' => (int) $pending->total_cents - $originalTax, 'tax_cents' => $originalTax, 'tax' => $tax,
                        'amount_due_cents' => max(0, $invoiceTotal - $pending->paid_cents),
                    ]);
                }
            }
            unset($option);
            $credit['unused_days'] = (int) $pending->unused_days;
        }

        return ['current' => ['id' => $subscription->id, 'name' => $subscription->name, 'price_cents' => $currentPrice,
            'features' => json_decode($current->inclusions, true, flags: JSON_THROW_ON_ERROR),
            'duration_value' => $subscription->duration_value, 'duration_unit' => $subscription->duration_unit],
            'funding' => $credit['funding'], 'unused_days' => $credit['unused_days'], 'total_days' => $credit['total_days'], 'credit_basis_cents' => $credit['purchase_cents'], 'purchase_value_cents' => $credit['purchase_value_cents'], 'expires_at' => $pending ? CarbonImmutable::parse($pending->expires_at, 'UTC')->toIso8601String() : app(SubscriptionPlans::class)->expiration(CarbonImmutable::now('UTC'), (int) $subscription->duration_value, $subscription->duration_unit)->toIso8601String(),
            'plans' => $options, 'pending_upgrade' => $pending];
    }

    private function periodDays(object $subscription): int
    {
        $start = CarbonImmutable::parse($subscription->starts_at, 'UTC')->setTimezone('Asia/Kolkata')->startOfDay()->getTimestamp();
        $end = CarbonImmutable::parse($subscription->expires_at, 'UTC')->setTimezone('Asia/Kolkata')->startOfDay()->getTimestamp();

        return intdiv(max(0, $end - $start), 86400);
    }

    private function prorate(int $value, int $days, int $totalDays): int
    {
        $days = max(0, min($totalDays, $days));

        return $totalDays > 0 ? intdiv($value, $totalDays) * $days
            + intdiv(($value % $totalDays) * $days + intdiv($totalDays, 2), $totalDays) : 0;
    }

    private function purchaseValue(object $subscription): int
    {
        $upgrade = DB::table('subscription_upgrades')->where('to_subscription_id', $subscription->id)->first();

        return max(0, (int) ($upgrade->total_cents ?? round((float) $subscription->total * 100)));
    }

    private function funding(object $subscription, array $seen = []): array
    {
        if (isset($seen[$subscription->id])) {
            return ['paid_cents' => 0, 'carried_credit_cents' => 0, 'total_cents' => 0];
        }
        $seen[$subscription->id] = true;
        $paid = $subscription->invoice_id ? (int) DB::table('payments')->where('invoice_id', $subscription->invoice_id)->sum('amount_cents') : 0;
        $upgrade = DB::table('subscription_upgrades')->where('to_subscription_id', $subscription->id)->first();
        $carried = 0;
        if ($upgrade) {
            $source = DB::table('subscriptions')->find($upgrade->from_subscription_id);
            if ($source && $source->starts_at && $source->expires_at) {
                $carried = min((int) $upgrade->credit_cents, $this->prorate($this->funding($source, $seen)['total_cents'], (int) $upgrade->unused_days, $this->periodDays($source)));
            }
        }

        return ['paid_cents' => max(0, $paid), 'carried_credit_cents' => $carried,
            'total_cents' => min($this->purchaseValue($subscription), max(0, $paid) + $carried)];
    }

    private function credit(object $subscription): array
    {
        $totalDays = $this->periodDays($subscription);
        $end = CarbonImmutable::parse($subscription->expires_at, 'UTC')->setTimezone('Asia/Kolkata')->startOfDay()->getTimestamp();
        $today = CarbonImmutable::now('Asia/Kolkata')->startOfDay()->getTimestamp();
        $unusedDays = min($totalDays, intdiv(max(0, $end - $today), 86400));
        $funding = $this->funding($subscription);
        $funded = $funding['total_cents'];

        return ['funding' => $funding, 'unused_days' => $unusedDays, 'total_days' => $totalDays, 'purchase_cents' => $funded,
            'purchase_value_cents' => $this->purchaseValue($subscription), 'credit_cents' => $this->prorate($funded, $unusedDays, $totalDays)];
    }

    public function orderSummary(object $subscription): ?array
    {
        $upgrade = DB::table('subscription_upgrades')->where('to_subscription_id', $subscription->id)->first();
        if (! $upgrade) {
            return null;
        }
        $quote = $upgrade->quote_snapshot ? json_decode($upgrade->quote_snapshot, true, flags: JSON_THROW_ON_ERROR) : null;
        if (! $quote) {
            $part = json_decode($subscription->components, true, flags: JSON_THROW_ON_ERROR)[0];
            $rate = (float) ($part['tax']['rate'] ?? 0);
            $tax = (int) round($upgrade->total_cents * $rate / (100 + $rate));
            $part['base_amount'] = number_format(($upgrade->total_cents - $tax) / 100, 2, '.', '');
            $part['tax_amount'] = number_format($tax / 100, 2, '.', '');
            $part['total'] = number_format($upgrade->total_cents / 100, 2, '.', '');
            $quote = ['items' => [$part], 'tax' => $part['tax_amount']];
        }

        return ['from_subscription_id' => $upgrade->from_subscription_id,
            'from_name' => DB::table('subscriptions')->where('id', $upgrade->from_subscription_id)->value('name') ?? 'Previous plan',
            'original_components' => $quote['items'], 'total_cents' => (int) $upgrade->total_cents,
            'tax_cents' => (int) round((float) $quote['tax'] * 100), 'credit_cents' => (int) $upgrade->credit_cents];
    }

    public function create(object $subscription, int $target, string $key, int $actor): object
    {
        return DB::transaction(function () use ($subscription, $target, $key, $actor): object {
            $subscription = DB::table('subscriptions')->where('id', $subscription->id)->lockForUpdate()->firstOrFail();
            $existing = DB::table('subscription_upgrades')->where('actor_id', $actor)->where('request_key', $key)->first();
            if ($existing) {
                abort_unless((int) $existing->from_subscription_id === (int) $subscription->id && (int) $existing->target_plan_id === $target, 409, 'This upgrade reference was already used for another plan.');

                $record = DB::table('subscriptions')->find($existing->to_subscription_id);
                abort_unless($record && in_array($record->status, ['pending', 'active'], true), 409, 'This upgrade was cancelled or rejected. Start a new upgrade.');

                return $record;
            }
            $options = $this->options($subscription);
            abort_if($options['pending_upgrade'], 409, 'An upgrade is already pending for this subscription. Open its invoice to complete payment.');
            $plan = collect($options['plans'])->firstWhere('id', $target);
            abort_unless($plan, 422, 'Choose a higher plan in the same category and billing period.');
            $checkout = DB::table('checkout_requests')->find($subscription->checkout_request_id);
            abort_unless($checkout, 422, 'Billing details are unavailable. Contact support.');
            $quote = $plan['quote'];
            $part = $quote['items'][0];
            $netTax = $plan['total_cents'] > 0 ? (int) round($plan['tax_cents'] * $plan['amount_due_cents'] / $plan['total_cents']) : 0;
            $part['base_amount'] = number_format(($plan['amount_due_cents'] - $netTax) / 100, 2, '.', '');
            $part['tax_amount'] = number_format($netTax / 100, 2, '.', '');
            $part['total'] = number_format($plan['amount_due_cents'] / 100, 2, '.', '');
            $checkoutId = DB::table('checkout_requests')->insertGetId([
                'reference' => (string) Str::uuid(), 'user_id' => $subscription->user_id, 'request_key' => (string) Str::uuid(),
                'request_hash' => hash('sha256', $key), 'billing' => $checkout->billing, 'payment_method' => $checkout->payment_method,
                'status' => 'unpaid', 'currency' => $subscription->currency, 'subtotal' => $quote['total'],
                'discount' => number_format($plan['credit_cents'] / 100, 2, '.', ''), 'tax' => $part['tax_amount'], 'total' => $part['total'],
                'items' => json_encode([$part], JSON_THROW_ON_ERROR), 'created_at' => now(), 'updated_at' => now(),
            ]);
            app(SubscriptionPlans::class)->save(DB::table('checkout_requests')->find($checkoutId), [$plan['item']]);
            $new = DB::table('subscriptions')->where('checkout_request_id', $checkoutId)->firstOrFail();
            DB::table('subscription_upgrades')->insert([
                'from_subscription_id' => $subscription->id, 'to_subscription_id' => $new->id, 'target_plan_id' => $target,
                'actor_id' => $actor, 'request_key' => $key, 'total_cents' => $plan['total_cents'], 'credit_cents' => $plan['credit_cents'],
                'quote_snapshot' => json_encode($quote, JSON_THROW_ON_ERROR), 'unused_days' => $options['unused_days'], 'created_at' => now(), 'updated_at' => now(),
            ]);
            $invoice = app(SubscriptionInvoicing::class)->ensure($new->id, $actor);
            DB::table('invoices')->where('id', $invoice->id)->update(['notes' => 'Upgrade from '.$subscription->name.'. Unused-plan credit: INR '.number_format($plan['credit_cents'] / 100, 2, '.', '').' ('.$options['unused_days'].' unused days).']);

            DB::table('subscriptions')->where('id', $subscription->id)->update(['status' => 'inactive', 'auto_renewal' => false, 'updated_at' => now()]);

            $this->completePayment($new->id, $actor);

            return DB::table('subscriptions')->find($new->id);
        }, 3);
    }

    public function completePayment(int $subscriptionId, int $actor): bool
    {
        return DB::transaction(function () use ($subscriptionId, $actor): bool {
            $subscription = DB::table('subscriptions')->where('id', $subscriptionId)->lockForUpdate()->firstOrFail();
            if (! DB::table('subscription_upgrades')->where('to_subscription_id', $subscriptionId)->exists()) {
                return false;
            }
            if ($subscription->status === 'active') {
                return true;
            }
            if ($subscription->status !== 'pending' || $subscription->approval_status === 'rejected') {
                return false;
            }
            $invoice = DB::table('invoices')->where('id', $subscription->invoice_id)->lockForUpdate()->firstOrFail();
            $paid = (int) DB::table('payments')->where('invoice_id', $invoice->id)->lockForUpdate()->get(['amount_cents'])->sum('amount_cents');
            if ($paid < (int) $invoice->total_cents) {
                return false;
            }
            $this->activate($subscription);
            $start = CarbonImmutable::now('UTC');
            DB::table('subscriptions')->where('id', $subscriptionId)->update([
                'status' => 'active', 'approval_status' => 'approved', 'reviewed_by' => $actor, 'reviewed_at' => now(),
                'starts_at' => $start, 'expires_at' => app(SubscriptionPlans::class)->expiration($start, (int) $subscription->duration_value, $subscription->duration_unit),
                'updated_at' => now(),
            ]);

            return true;
        }, 3);
    }

    public function cancel(object $subscription): void
    {
        if (! DB::table('subscription_upgrades')->where('to_subscription_id', $subscription->id)->exists()) {
            return;
        }
        DB::table('invoices')->where('id', $subscription->invoice_id)->lockForUpdate()->firstOrFail();
        $paid = (int) DB::table('payments')->where('invoice_id', $subscription->invoice_id)->lockForUpdate()->get(['amount_cents'])->sum('amount_cents');
        abort_unless($paid === 0, 422, 'This upgrade has recorded payments. Contact an administrator before cancelling it.');
        $upgrade = DB::table('subscription_upgrades')->where('to_subscription_id', $subscription->id)->first();
        $original = DB::table('subscriptions')->where('id', $upgrade->from_subscription_id)->lockForUpdate()->firstOrFail();
        $hasOtherUpgrade = DB::table('subscription_upgrades as u')->join('subscriptions as s', 's.id', '=', 'u.to_subscription_id')
            ->where('u.from_subscription_id', $original->id)->where('s.id', '!=', $subscription->id)->whereIn('s.status', ['pending', 'active'])->exists();
        if ($original->status === 'inactive' && $original->approval_status !== 'rejected' && $original->expires_at && CarbonImmutable::parse($original->expires_at, 'UTC')->isFuture() && ! $hasOtherUpgrade) {
            DB::table('subscriptions')->where('id', $original->id)->update(['status' => 'active', 'updated_at' => now()]);
        }

    }

    public function activate(object $subscription): void
    {
        $hasReplacement = DB::table('subscription_upgrades as u')->join('subscriptions as s', 's.id', '=', 'u.to_subscription_id')
            ->where('u.from_subscription_id', $subscription->id)->whereIn('s.status', ['pending', 'active'])->exists();
        abort_if($hasReplacement, 422, 'This plan has been replaced by an upgrade and must remain inactive.');

        $upgrade = DB::table('subscription_upgrades')->where('to_subscription_id', $subscription->id)->first();
        if (! $upgrade || $subscription->status === 'active') {
            return;
        }
        $original = DB::table('subscriptions')->where('id', $upgrade->from_subscription_id)->lockForUpdate()->firstOrFail();
        abort_unless(in_array($original->status, ['active', 'inactive'], true) && $original->approval_status !== 'rejected', 422, 'The original plan is no longer eligible for this upgrade. Contact support before approving it.');
        DB::table('subscriptions')->where('id', $original->id)->update(['status' => 'inactive', 'auto_renewal' => false, 'updated_at' => now()]);
    }
}
