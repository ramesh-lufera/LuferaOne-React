<?php

namespace App\Http\Controllers;

use App\Http\Requests\CheckoutQuoteRequest;
use App\Http\Requests\SaveCheckoutRequest;
use App\Models\User;
use App\Services\CheckoutQuote;
use App\Services\RoleAccess;
use App\Services\SubscriptionPlans;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class CheckoutController extends Controller
{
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
        $ownerId = $customerId ?? $actor->id;
        $hash = hash('sha256', json_encode($data, JSON_THROW_ON_ERROR));
        $created = false;
        $record = DB::transaction(function () use ($data, $hash, $quotes, $access, $customerId, $ownerId, &$created): object {
            $owner = User::whereKey($ownerId)->lockForUpdate()->firstOrFail();
            $existing = DB::table('checkout_requests')->where('user_id', $ownerId)
                ->where('request_key', $data['request_key'])->first();
            if ($existing) {
                abort_unless(hash_equals($existing->request_hash, $hash), 409, 'This save reference has already been used for different details. Please try again.');

                return $existing;
            }
            $quote = $quotes->calculate($data['items'], $data['promo_code'] ?? null);
            $id = DB::table('checkout_requests')->insertGetId([
                'reference' => (string) Str::uuid(), 'user_id' => $ownerId,
                'request_key' => $data['request_key'], 'request_hash' => $hash,
                'billing' => json_encode($data['billing'], JSON_THROW_ON_ERROR),
                'payment_method' => $data['payment_method'], 'status' => 'unpaid',
                'promotion_id' => $quote['promotion_id'], 'promo_code' => $quote['promo_code'],
                'currency' => $quote['currency'], 'subtotal' => $quote['subtotal'], 'discount' => $quote['discount'],
                'tax' => $quote['tax'], 'total' => $quote['total'], 'items' => json_encode($quote['items'], JSON_THROW_ON_ERROR),
                'created_at' => now(), 'updated_at' => now(),
            ]);
            $checkout = DB::table('checkout_requests')->find($id);
            app(SubscriptionPlans::class)->save($checkout, $data['items'], $data['resume_subscription_id'] ?? null);
            if ($customerId !== null) {
                $purchasedItems = collect($quote['items'])->where('is_addon', false)->groupBy('kind');
                $categoryIds = [];
                foreach ($purchasedItems as $kind => $items) {
                    $ids = DB::table($kind)->whereIn('id', $items->pluck('id'))->pluck('category_id')->all();
                    array_push($categoryIds, ...$ids);
                }
                $access->grantCategories($owner, $categoryIds);
            }
            $created = true;

            return $checkout;
        });

        $request->attributes->set('activity_entity_id', $record->id);

        return response()->json(['message' => 'Billing details saved. No payment has been taken.',
            'checkout' => ['reference' => $record->reference, 'status' => $record->status,
                'payment_method' => $record->payment_method, 'total' => number_format((float) $record->total, 2, '.', ''), 'currency' => $record->currency]], $created ? 201 : 200)
            ->header('Cache-Control', 'private, no-store');
    }
}
