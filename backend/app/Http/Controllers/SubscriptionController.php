<?php

namespace App\Http\Controllers;

use App\Http\Requests\SaveCheckoutRequest;
use App\Services\BillingAccess;
use App\Services\CheckoutQuote;
use App\Services\OrderReviewEmail;
use App\Services\RoleAccess;
use App\Services\SubscriptionInvoicing;
use App\Services\SubscriptionPlans;
use App\Services\SubscriptionUpgrades;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class SubscriptionController extends Controller
{
    private function manages(Request $request): bool
    {
        return app(RoleAccess::class)->allows($request->user(), 'subscriptions');
    }

    private function records(Request $request): Builder
    {
        return DB::table('subscriptions')->when(! $this->manages($request), fn (Builder $query): Builder => $query->where('user_id', $request->user()->id));
    }

    private function status(object $record): string
    {
        if ($record->status === 'active' && $record->expires_at && CarbonImmutable::parse($record->expires_at, 'UTC')->isFuture()) {
            return 'active';
        }

        return $record->status === 'pending' ? 'pending' : 'inactive';
    }

    private function serialize(Request $request, object $record, bool $details = false): array
    {
        $data = ['id' => $record->id, 'item_key' => $record->item_key, 'name' => $record->name, 'business_name' => $record->business_name,
            'invoice_id' => $record->invoice_id, 'can_record_payment' => (int) $record->user_id === $request->user()->id || $this->manages($request),
            'invoice_number' => $record->invoice_id ? DB::table('invoices')->where('id', $record->invoice_id)->value('invoice_number') : null,
            'checkout_reference' => ($record->checkout_request_id ? 'CHK-'.str_pad((string) $record->checkout_request_id, 6, '0', STR_PAD_LEFT) : 'CART-'.str_pad((string) $record->id, 6, '0', STR_PAD_LEFT)),
            'status' => $this->status($record),
            'status_label' => $record->status === 'cancelled' ? 'Cancelled' : ($record->approval_status === 'rejected' ? 'Rejected' : ($this->status($record) === 'active' && $record->approval_status === 'approved' ? 'Approved' : ucfirst($this->status($record)))),
            'approval_status' => $record->approval_status, 'reviewed_by' => $record->reviewed_by, 'reviewed_at' => $record->reviewed_at, 'stored_status' => $record->status, 'auto_renewal' => (bool) $record->auto_renewal,
            'starts_at' => $record->starts_at ? CarbonImmutable::parse($record->starts_at, 'UTC')->toIso8601String() : null,
            'expires_at' => $record->expires_at ? CarbonImmutable::parse($record->expires_at, 'UTC')->toIso8601String() : null,
            'duration_value' => $record->duration_value, 'duration_unit' => $record->duration_unit,
            'total' => number_format((float) $record->total, 2, '.', ''), 'currency' => $record->currency,
            'can_manage' => $this->manages($request), 'can_resume' => $record->user_id === $request->user()->id && ! $record->checkout_request_id && $record->status === 'pending'];
        if ($details) {
            $checkout = DB::table('checkout_requests')->find($record->checkout_request_id);
            $data['management_settings'] = json_decode($record->management_settings ?? '{}', true, flags: JSON_THROW_ON_ERROR);
            $data['payments'] = DB::table('payments')->where('subscription_id', $record->id)->whereIn('invoice_id', app(BillingAccess::class)->invoices($request->user())->select('invoices.id'))->orderByDesc('paid_at')->orderByDesc('id')->get()->map(fn (object $payment): array => ['id' => $payment->id, 'date' => CarbonImmutable::parse($payment->paid_at, 'UTC')->toIso8601String(), 'amount' => number_format($payment->amount_cents / 100, 2, '.', ''), 'payment_method' => $payment->payment_method, 'remarks' => $payment->remarks])->all();
            $data['upgrade'] = app(SubscriptionUpgrades::class)->orderSummary($record);
            $terms = $this->renewalTerms($record);
            $price = str_starts_with($record->item_key, 'products:')
                ? ($terms[0]['preview_price'] ?? null)
                : (collect($terms)->first(fn (array $term): bool => (int) $term['value'] === (int) $record->duration_value && $term['unit'] === $record->duration_unit)['preview_price'] ?? null);
            $data['preview_price'] = is_numeric($price) ? number_format((float) $price, 2, '.', '') : null;
            $start = CarbonImmutable::now('UTC');
            if ($record->expires_at) {
                $start = $start->max(CarbonImmutable::parse($record->expires_at, 'UTC'));
            }
            $data['renewal_durations'] = array_values(array_map(fn (array $term): array => [
                'value' => (int) $term['value'], 'unit' => $term['unit'],
                'price' => $term['price'], 'preview_price' => $term['preview_price'] ?? null,
                'total' => app(CheckoutQuote::class)->taxInclusivePrice($term['price'], $term['tax']),
                'expires_at' => app(SubscriptionPlans::class)->expiration($start, (int) $term['value'], $term['unit'])->toDateString(),
            ], $terms));
            $data += ['components' => json_decode($record->components, true, flags: JSON_THROW_ON_ERROR),
                'billing' => json_decode($checkout->billing ?? '{}', true, flags: JSON_THROW_ON_ERROR),
                'payment_method' => $checkout->payment_method ?? 'Bank Transfer', 'payment_status' => $checkout->status ?? 'not_submitted', 'promo_code' => $checkout->promo_code ?? null];
        }

        return $data;
    }

    private function renewalTerms(object $record): array
    {
        [$kind, $slug] = array_pad(explode(':', $record->item_key, 2), 2, null);
        if (! $slug) {
            return [];
        }

        if (! in_array($kind, ['packages', 'products'], true)) {
            return [];
        }

        $plan = DB::table($kind)->where('page_slug', $slug)->first();
        if (! $plan) {
            return [];
        }
        $tax = $plan->tax_id ? DB::table('taxes')->select('rate', 'type')->find($plan->tax_id) : null;
        $terms = $kind === 'packages'
            ? json_decode($plan->durations, true, flags: JSON_THROW_ON_ERROR)
            : [['value' => $plan->duration_value, 'unit' => $plan->duration_unit, 'price' => $plan->price, 'preview_price' => $plan->preview_price]];

        return array_map(fn (array $term): array => $term + ['tax' => $tax ? (array) $tax : null], $terms);
    }

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['status' => ['required', Rule::in(['pending', 'active', 'inactive'])],
            'search' => ['nullable', 'string', 'max:255'], 'page' => ['sometimes', 'integer', 'min:1'], 'per_page' => ['sometimes', Rule::in([10, 20, 50])]]);
        $query = $this->records($request);
        if ($data['status'] === 'active') {
            $query->where('status', 'active')->where('expires_at', '>', now());
        } elseif ($data['status'] === 'pending') {
            $query->where('status', 'pending');
        } else {
            $query->where(fn (Builder $query): Builder => $query->whereIn('status', ['inactive', 'cancelled'])->orWhere(fn (Builder $query): Builder => $query->where('status', 'active')->where('expires_at', '<=', now())));
        }
        $query->when($data['search'] ?? '', function (Builder $query, string $search): void {
            $query->where(function (Builder $query) use ($search): void {
                $query->whereLike('name', '%'.$search.'%')->orWhereLike('business_name', '%'.$search.'%');
                if (preg_match('/^(?:CHK-)?0*([1-9][0-9]*)$/i', $search, $matches)) {
                    $query->orWhere('checkout_request_id', $matches[1]);
                }
            });
        });
        $rows = $query->orderByDesc('id')->paginate($data['per_page'] ?? 10)->through(fn (object $record): array => $this->serialize($request, $record));

        return response()->json($rows)->header('Cache-Control', 'private, no-store');
    }

    public function show(Request $request, int $subscription): JsonResponse
    {
        $record = $this->records($request)->where('id', $subscription)->first();
        abort_unless($record, 404);

        return response()->json(['subscription' => $this->serialize($request, $record, true)])->header('Cache-Control', 'private, no-store');
    }

    public function cart(Request $request, int $subscription): JsonResponse
    {
        $record = DB::table('subscriptions')->where('user_id', $request->user()->id)->find($subscription);
        abort_unless($record, 404);
        abort_unless($record->status === 'pending' && ! $record->checkout_request_id, 422, 'Only pending plans can be continued in the cart.');
        $checkout = DB::table('checkout_requests')->find($record->checkout_request_id);

        $item = json_decode($record->source_item, true, flags: JSON_THROW_ON_ERROR);
        if ($item['kind'] === 'packages') {
            $terms = json_decode(DB::table('packages')->where('page_slug', $item['filename'])->value('durations') ?? '[]', true, flags: JSON_THROW_ON_ERROR);
            $selected = collect($terms)->search(fn (array $term): bool => (int) $term['value'] === (int) $record->duration_value && $term['unit'] === $record->duration_unit);
            if ($selected === false) {
                throw ValidationException::withMessages(['items' => 'This plan duration is no longer available. Choose a new plan from the marketplace.']);
            }
            $item['selected'] = $selected;
        }
        app(CheckoutQuote::class)->calculate([$item], null);

        return response()->json(['item' => $item,
            'billing' => json_decode($checkout->billing ?? '{}', true, flags: JSON_THROW_ON_ERROR),
            'payment_method' => $checkout->payment_method ?? 'Bank Transfer', 'promo_code' => $checkout->promo_code ?? null])->header('Cache-Control', 'private, no-store');
    }

    public function paymentInvoice(Request $request, int $subscription): JsonResponse
    {
        $record = $this->records($request)->where('id', $subscription)->first();
        abort_unless($record, 404);
        app(SubscriptionInvoicing::class)->ensure($record->id, $request->user()->id);

        return response()->json(['subscription' => $this->serialize($request, DB::table('subscriptions')->find($record->id), true)])->header('Cache-Control', 'private, no-store');
    }

    public function support(Request $request, int $subscription): JsonResponse
    {
        $record = $this->records($request)->where('id', $subscription)->first();
        abort_unless($record, 404);
        abort_unless($record->status === 'pending', 422, 'Support requests from this menu are available for pending plans.');
        $data = $request->validate([
            'subject' => ['required', 'string', 'max:200', 'not_regex:/[\r\n]/'],
            'message' => ['required', 'string', 'max:10000'],
        ]);
        $id = DB::table('subscription_support_requests')->insertGetId([
            'subscription_id' => $record->id, 'user_id' => $request->user()->id,
            'name' => $request->user()->name, 'email' => $request->user()->email,
            ...$data, 'status' => 'open', 'created_at' => now(), 'updated_at' => now(),
        ]);

        return response()->json(['message' => 'Your support request has been saved.', 'reference' => 'SUP-'.str_pad((string) $id, 6, '0', STR_PAD_LEFT)], 201)->header('Cache-Control', 'private, no-store');
    }

    public function updateManagementSettings(Request $request, int $subscription): JsonResponse
    {
        $record = $this->records($request)->where('id', $subscription)->first();
        abort_unless($record, 404);
        $data = $request->validate([
            'subscription_status' => ['present', 'nullable', 'string', 'max:100'],
            'active_plan' => ['present', 'nullable', 'string', 'max:255'],
            'renewal_date' => ['present', 'nullable', 'date_format:Y-m-d'],
            'pricing_widget_status' => ['present', 'nullable', 'string', 'max:100'],
            'website_integration' => ['present', 'nullable', 'string', 'max:2000'],
        ]);
        DB::table('subscriptions')->where('id', $record->id)->update([
            'management_settings' => json_encode($data, JSON_THROW_ON_ERROR), 'updated_at' => now(),
        ]);

        return response()->json([
            'message' => 'Management settings updated successfully.',
            'subscription' => $this->serialize($request, DB::table('subscriptions')->find($record->id), true),
        ])->header('Cache-Control', 'private, no-store');
    }

    public function update(Request $request, int $subscription): JsonResponse
    {
        $data = $request->validate(['action' => ['required', Rule::in(['activate', 'deactivate', 'cancel', 'auto_renewal', 'approve', 'reject'])],
            'auto_renewal' => ['required_if:action,auto_renewal', 'boolean']]);
        $record = DB::transaction(function () use ($request, $subscription, $data): object {
            $record = $this->records($request)->where('id', $subscription)->lockForUpdate()->first();
            abort_unless($record, 404);
            $fields = ['updated_at' => now()];
            if (in_array($data['action'], ['activate', 'deactivate', 'approve', 'reject'], true)) {
                abort_unless($this->manages($request), 403);
            }
            if (in_array($data['action'], ['approve', 'reject'], true)) {
                $checkout = $record->checkout_request_id ? DB::table('checkout_requests')->find($record->checkout_request_id) : null;
                $rules = array_filter((new SaveCheckoutRequest)->rules(), fn (string $key): bool => $key === 'billing' || str_starts_with($key, 'billing.'), ARRAY_FILTER_USE_KEY);
                abort_unless($checkout && ! Validator::make(['billing' => json_decode($checkout->billing, true)], $rules)->fails() && $record->status !== 'cancelled', 422, 'Complete and save checkout before reviewing this order.');
                $approved = $data['action'] === 'approve';
                if ($approved) {
                    abort_unless($record->starts_at && $record->expires_at && CarbonImmutable::parse($record->expires_at, 'UTC')->isFuture(), 422, 'Expired plans must be renewed before approval.');
                }
                $fields += ['approval_status' => $approved ? 'approved' : 'rejected', 'status' => $approved ? 'active' : 'inactive', 'reviewed_by' => $request->user()->id, 'reviewed_at' => now()];
                if (! $approved) {
                    $fields['auto_renewal'] = false;
                }
            } elseif ($data['action'] === 'activate') {
                $checkout = $record->checkout_request_id ? DB::table('checkout_requests')->find($record->checkout_request_id) : null;
                $rules = array_filter((new SaveCheckoutRequest)->rules(), fn (string $key): bool => $key === 'billing' || str_starts_with($key, 'billing.'), ARRAY_FILTER_USE_KEY);
                abort_unless($checkout && ! Validator::make(['billing' => json_decode($checkout->billing, true)], $rules)->fails(), 422, 'Complete and save checkout before activating this plan.');
                if ($this->status($record) === 'active' || $record->status === 'cancelled') {
                    throw ValidationException::withMessages(['action' => 'This plan cannot be activated in its current state.']);
                }
                $start = CarbonImmutable::now('UTC');
                $end = match ($record->duration_unit) {
                    'day' => $start->addDays($record->duration_value), 'week' => $start->addWeeks($record->duration_value),
                    'month' => $start->addMonthsNoOverflow($record->duration_value), 'year' => $start->addYearsNoOverflow($record->duration_value),
                };
                if ($end->year > 9999) {
                    throw ValidationException::withMessages(['action' => 'This duration is too long to activate. Update the package duration first.']);
                }
                $fields += ['status' => 'active', 'starts_at' => $start, 'expires_at' => $end];
                if ($record->approval_status === 'rejected') {
                    $fields += ['approval_status' => 'approved', 'reviewed_by' => $request->user()->id, 'reviewed_at' => now()];
                }
            } elseif ($data['action'] === 'deactivate') {
                abort_unless($this->status($record) === 'active', 422, 'Only active plans can be deactivated.');
                $fields += ['status' => 'inactive', 'auto_renewal' => false];
            } elseif ($data['action'] === 'cancel') {
                abort_unless($record->status === 'pending', 422, 'Only pending plans can be cancelled.');
                app(SubscriptionUpgrades::class)->cancel($record);
                $fields += ['status' => 'cancelled', 'auto_renewal' => false];
            } else {
                abort_unless($this->status($record) === 'active', 422, 'Auto-renewal preferences are available for active plans.');
                $fields['auto_renewal'] = $data['auto_renewal'];
            }
            if (($fields['status'] ?? null) === 'active') {
                app(SubscriptionUpgrades::class)->activate($record);
            }
            DB::table('subscriptions')->where('id', $subscription)->update($fields);
            $webReview = match ($request->header('X-Approval-Source')) {
                'web-pending-plans' => $data['action'] === 'approve' && $record->status === 'pending',
                'web-plan-details' => $data['action'] === 'reject'
                    || ($data['action'] === 'approve' && in_array($record->status, ['active', 'inactive'], true)),
                default => false,
            };
            if ($webReview && $record->approval_status !== $fields['approval_status']) {
                $column = $data['action'] === 'reject' ? 'rejected_subscription_id' : 'approved_subscription_id';
                DB::table('checkout_notifications')->updateOrInsert(
                    [$column => $record->id],
                    ['recipient_id' => $record->user_id, 'created_at' => now(), 'viewed_at' => null],
                );
                $origin = $request->header('Origin');
                $decision = $fields['approval_status'];
                DB::afterCommit(fn () => app(OrderReviewEmail::class)->send($record, $decision, $origin));
            }

            return DB::table('subscriptions')->find($subscription);
        });

        return response()->json(['subscription' => $this->serialize($request, $record, true)]);
    }
}
