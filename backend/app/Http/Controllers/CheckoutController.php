<?php

namespace App\Http\Controllers;

use App\Http\Requests\CheckoutQuoteRequest;
use App\Http\Requests\SaveCheckoutRequest;
use App\Models\User;
use App\Services\CheckoutQuote;
use App\Services\RoleAccess;
use App\Services\SubscriptionPlans;
use App\Services\SubscriptionRenewals;
use App\Services\WebCartEmails;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class CheckoutController extends Controller
{
    private const NOTIFICATION_ROLES = ['super_admin', 'admin'];

    private function recipientNotifications(User $user): Builder
    {
        return DB::table('checkout_notifications')->where('recipient_id', $user->id)
            ->when(! in_array($user->role, self::NOTIFICATION_ROLES, true),
                fn (Builder $query): Builder => $query->whereNull('checkout_request_id'));
    }

    public function notifications(Request $request): JsonResponse
    {
        $data = $request->validate(['before' => ['sometimes', 'integer', 'min:1']]);
        $query = $this->recipientNotifications($request->user());
        $before = $data['before'] ?? null;
        $cursor = $before ? (clone $query)->where('id', $before)->first(['created_at', 'id']) : null;
        abort_if($before && ! $cursor, 404);
        $total = $query->whereNull('viewed_at')->count();
        $notifications = $query->from('checkout_notifications as n')
            ->leftJoin('checkout_requests as c', 'c.id', 'n.checkout_request_id')
            ->leftJoin('user_details as d', 'd.user_id', 'c.user_id')
            ->when($cursor, fn (Builder $query): Builder => $query->whereRowValues(
                ['n.created_at', 'n.id'], '<', [$cursor->created_at, $cursor->id]
            ))
            ->orderByDesc('n.created_at')->orderByDesc('n.id')->limit($before ? 20 : 5)
            ->get(['n.id', 'n.created_at', 'n.approved_subscription_id', 'n.rejected_subscription_id', 'c.billing->name as buyer_name', 'c.user_id', 'd.profile_image_path'])
            ->map(fn (object $row): array => [
                'id' => $row->id,
                'created_at' => Carbon::parse($row->created_at)->toISOString(),
                ...match (true) {
                    $row->rejected_subscription_id !== null => ['type' => 'order_rejected'],
                    $row->approved_subscription_id !== null => ['type' => 'payment_approved'],
                    default => [
                        'type' => 'payment_request',
                        'buyer_name' => $row->buyer_name,
                        'profile_image_url' => $row->profile_image_path
                            ? URL::temporarySignedRoute('users.image', now()->addMinutes(15), ['user' => $row->user_id, 'version' => hash('sha256', $row->profile_image_path)])
                            : null,
                    ],
                },
            ]);

        return response()->json(['notifications' => $notifications, 'total' => $total])
            ->header('Cache-Control', 'private, no-store');
    }

    public function markNotificationsViewed(Request $request): JsonResponse
    {
        $data = $request->validate([
            'ids' => ['required', 'array', 'max:100'],
            'ids.*' => ['integer', 'min:1'],
        ]);

        $this->recipientNotifications($request->user())->whereNull('viewed_at')
            ->whereIn('id', $data['ids'])->update(['viewed_at' => now()]);

        return response()->json(['message' => 'Notifications marked as viewed.']);
    }

    private function notifyAdministrators(int $checkoutId): void
    {
        DB::table('checkout_notifications')->insertUsing(
            ['recipient_id', 'checkout_request_id', 'created_at'],
            DB::table('users')->whereIn('role', self::NOTIFICATION_ROLES)->select('id')->selectRaw('?, ?', [$checkoutId, now()])
        );
    }

    public function cart(Request $request): JsonResponse
    {
        $items = DB::table('subscriptions')->where('user_id', $request->user()->id)
            ->where('status', 'pending')->whereNull('checkout_request_id')->orderBy('id')
            ->pluck('source_item')->map(fn (string $item): array => json_decode($item, true, flags: JSON_THROW_ON_ERROR))
            ->unique(fn (array $item): string => $item['kind'].':'.$item['filename'])->values()->all();

        return response()->json(['items' => $items])->header('Cache-Control', 'private, no-store');
    }

    public function draft(CheckoutQuoteRequest $request, SubscriptionPlans $plans): JsonResponse
    {
        abort_if($request->validated('renewal'), 422, 'Renewals are saved through checkout.');
        $plans->draft($request->user()->id, $request->validated('items'));

        return response()->json(['message' => 'Cart saved to pending plans.'])->header('Cache-Control', 'private, no-store');
    }

    public function remove(Request $request): JsonResponse
    {
        $data = $request->validate([
            'kind' => ['required', Rule::in(['packages', 'products'])],
            'filename' => ['required', 'string', 'max:255'],
            'subscription_id' => ['nullable', 'integer', 'min:1'],
        ]);
        DB::transaction(function () use ($request, $data): void {
            DB::table('users')->where('id', $request->user()->id)->lockForUpdate()->first();
            $query = DB::table('subscriptions')->where('user_id', $request->user()->id)
                ->where('item_key', $data['kind'].':'.$data['filename'])->where('status', 'pending')->whereNull('checkout_request_id');
            if (! empty($data['subscription_id'])) {
                $query->where('id', $data['subscription_id']);
            } else {
                $query->whereNull('checkout_request_id');
            }
            $query->delete();
        });

        return response()->json(['message' => 'Item removed from cart and pending plans.'])->header('Cache-Control', 'private, no-store');
    }

    public function quote(CheckoutQuoteRequest $request, CheckoutQuote $quotes): JsonResponse
    {
        $data = $request->validated();
        if (isset($data['renewal'])) {
            $renewals = app(SubscriptionRenewals::class);
            $subscription = $renewals->subscription($request->user(), $data['renewal']['subscription_id']);
            $pending = $renewals->pending($subscription->id);
            $result = $pending
                ? $renewals->savedCart($subscription, $pending)
                : $renewals->quote($subscription, $data['renewal'], $data['promo_code'] ?? null);

            return response()->json($result)->header('Cache-Control', 'private, no-store');
        }

        return response()->json(['quote' => $quotes->calculate($data['items'], $data['promo_code'] ?? null)])
            ->header('Cache-Control', 'private, no-store');
    }

    public function store(SaveCheckoutRequest $request, CheckoutQuote $quotes, RoleAccess $access): JsonResponse
    {
        $data = $request->validated();
        $customerId = isset($data['customer_id']) ? (int) $data['customer_id'] : null;
        $actor = $request->user();
        if ($customerId !== null) {
            abort_unless($access->allows($actor, 'marketplace') && $access->allows($actor, 'users'), 403);
        }
        $renewal = $data['renewal'] ?? null;
        $renewals = app(SubscriptionRenewals::class);
        $ownerId = $renewal ? $renewals->subscription($actor, $renewal['subscription_id'])->user_id : ($customerId ?? $actor->id);
        $hash = hash('sha256', json_encode($data, JSON_THROW_ON_ERROR));
        $created = false;
        $webCart = $request->header('X-Checkout-Source') === 'web-cart';
        $origin = $request->header('Origin');
        $record = DB::transaction(function () use ($data, $hash, $quotes, $access, $customerId, $ownerId, $actor, $renewal, $renewals, $webCart, $origin, &$created): object {
            $owner = User::whereKey($ownerId)->lockForUpdate()->firstOrFail();
            $existing = DB::table('checkout_requests')->where('user_id', $ownerId)
                ->where('request_key', $data['request_key'])->first();
            if ($existing) {
                abort_unless(hash_equals($existing->request_hash, $hash), 409, 'This save reference has already been used for different details. Please try again.');

                return $existing;
            }
            $subscription = $renewal ? $renewals->subscription($actor, $renewal['subscription_id'], true) : null;
            if ($subscription) {
                abort_unless(hash_equals($renewals->version($subscription), $data['renewal_version']), 409, 'The subscription changed. Reload Cart for a new renewal quote.');
                $pending = $renewals->pending($subscription->id);
                if ($pending) {
                    $term = json_decode($pending->items, true, flags: JSON_THROW_ON_ERROR)[0]['duration'];
                    abort_unless((int) $term['value'] === (int) $renewal['value'] && $term['unit'] === $renewal['unit'], 409, 'Reload Cart to finish the previously saved renewal.');
                    $renewals->apply($subscription, $pending);
                    DB::table('checkout_requests')->where('id', $pending->id)->update(['request_key' => $data['request_key'], 'request_hash' => $hash]);
                    if ($webCart) {
                        $this->notifyAdministrators($pending->id);
                    }

                    return DB::table('checkout_requests')->find($pending->id);
                }
            }
            $quote = $subscription
                ? $renewals->quote($subscription, $renewal, $data['promo_code'] ?? null)['quote']
                : $quotes->calculate($data['items'], $data['promo_code'] ?? null);
            $id = DB::table('checkout_requests')->insertGetId([
                'reference' => (string) Str::uuid(), 'user_id' => $ownerId,
                'request_key' => $data['request_key'], 'request_hash' => $hash,
                'billing' => json_encode($data['billing'], JSON_THROW_ON_ERROR),
                'payment_method' => $data['payment_method'], 'status' => 'unpaid',
                'promotion_id' => $quote['promotion_id'], 'promo_code' => $quote['promo_code'],
                'currency' => $quote['currency'], 'subtotal' => $quote['subtotal'], 'discount' => $quote['discount'],
                'tax' => $quote['tax'], 'total' => $quote['total'], 'items' => json_encode($quote['items'], JSON_THROW_ON_ERROR),
                ...($subscription ? ['renewal_subscription_id' => $subscription->id] : []),
                'created_at' => now(), 'updated_at' => now(),
            ]);
            $checkout = DB::table('checkout_requests')->find($id);
            if ($subscription) {
                $invoice = $renewals->invoice($checkout, $actor->id);
                DB::table('checkout_requests')->where('id', $id)->update(['renewal_invoice_id' => $invoice->id]);
                $renewals->apply($subscription, $checkout);
                $renewals->completePayment($checkout, $invoice);
                $checkout = DB::table('checkout_requests')->find($id);
            } else {
                app(SubscriptionPlans::class)->save($checkout, $data['items'], $data['resume_subscription_id'] ?? null);
            }
            if ($customerId !== null) {
                $purchasedItems = collect($quote['items'])->where('is_addon', false)->groupBy('kind');
                $categoryIds = [];
                foreach ($purchasedItems as $kind => $items) {
                    $ids = DB::table($kind)->whereIn('id', $items->pluck('id'))->pluck('category_id')->all();
                    array_push($categoryIds, ...$ids);
                }
                $access->grantCategories($owner, $categoryIds);
            }
            if ($webCart) {
                $this->notifyAdministrators($id);
                DB::afterCommit(fn () => app(WebCartEmails::class)->send($owner, $checkout, $origin, self::NOTIFICATION_ROLES));
            }
            $created = true;

            return $checkout;
        });

        $request->attributes->set('activity_entity_id', $record->id);

        $result = $renewal
            ? $renewals->savedCart($renewals->subscription($actor, $renewal['subscription_id']), $record)
            : ['checkout' => ['reference' => $record->reference, 'status' => $record->status, 'payment_method' => $record->payment_method,
                'total' => number_format((float) $record->total, 2, '.', ''), 'currency' => $record->currency]];

        return response()->json(['message' => 'Billing details saved. No payment has been taken.', ...$result], $created ? 201 : 200)
            ->header('Cache-Control', 'private, no-store');
    }
}
