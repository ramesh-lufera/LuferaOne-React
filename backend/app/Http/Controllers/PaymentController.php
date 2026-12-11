<?php

namespace App\Http\Controllers;

use App\Services\RoleAccess;
use App\Services\SubscriptionRenewals;
use App\Services\SubscriptionUpgrades;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class PaymentController extends Controller
{
    private function records(Request $request): Builder
    {
        $access = app(RoleAccess::class);
        $manages = $access->allows($request->user(), 'invoices') || $access->allows($request->user(), 'subscriptions') || $access->allows($request->user(), 'payment-history');

        return DB::table('payments as p')->join('invoices as i', 'i.id', '=', 'p.invoice_id')
            ->leftJoin('subscriptions as s', 's.id', '=', 'p.subscription_id')
            ->select('p.id', 'p.invoice_id', 'p.subscription_id', 'p.amount_cents', 'p.payment_method', 'p.remarks', 'p.paid_at', 'i.invoice_number', 'i.customer_name', 'i.customer_email', 'i.customer_phone', 'i.customer_address', 'i.total_cents', 'i.items as invoice_items', 's.user_id as customer_user_id', 's.name as service', 's.business_name', 's.components')
            ->when(! $manages, fn (Builder $query): Builder => $query->where('s.user_id', $request->user()->id));
    }

    private function summary(object $record): array
    {
        return [
            'id' => $record->id, 'reference' => 'PAY-'.str_pad((string) $record->id, 6, '0', STR_PAD_LEFT),
            'invoice_id' => $record->invoice_id, 'invoice_number' => $record->invoice_number,
            'service' => $record->service ?: 'Invoice payment', 'title' => $record->business_name ?: $record->customer_name,
            'paid_at' => CarbonImmutable::parse($record->paid_at, 'UTC')->toIso8601String(),
            'amount_cents' => (int) $record->amount_cents, 'payment_method' => $record->payment_method,
            'remarks' => $record->remarks,
        ];
    }

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['search' => ['nullable', 'string', 'max:255'], 'page' => ['sometimes', 'integer', 'min:1'], 'per_page' => ['sometimes', Rule::in([10, 20, 50])]]);
        $query = $this->records($request);
        $query->when($data['search'] ?? '', function (Builder $query, string $search): void {
            $query->where(function (Builder $query) use ($search): void {
                $query->whereLike('i.invoice_number', '%'.$search.'%')->orWhereLike('s.name', '%'.$search.'%')->orWhereLike('s.business_name', '%'.$search.'%')->orWhereLike('i.customer_name', '%'.$search.'%')->orWhereLike('p.payment_method', '%'.$search.'%');
                if (preg_match('/^(?:PAY-)?0*([1-9][0-9]*)$/i', $search, $matches)) {
                    $query->orWhere('p.id', $matches[1]);
                }
            });
        });

        return response()->json($query->orderByDesc('p.id')->paginate($data['per_page'] ?? 10)->through(fn (object $record): array => $this->summary($record)))->header('Cache-Control', 'private, no-store');
    }

    public function show(Request $request, int $payment): JsonResponse
    {
        $record = $this->records($request)->where('p.id', $payment)->first();
        abort_unless($record, 404);
        $items = json_decode($record->invoice_items, true, flags: JSON_THROW_ON_ERROR);
        $components = json_decode($record->components ?? '[]', true, flags: JSON_THROW_ON_ERROR);
        $useComponents = count($items) === count($components) && array_column($items, 'description') === array_column($components, 'name') && (int) round(array_sum(array_column($components, 'total')) * 100) === (int) $record->total_cents;
        $lines = [];
        foreach ($items as $index => $item) {
            $component = $useComponents ? $components[$index] : null;
            $lines[] = ['name' => $item['description'], 'tax_cents' => (int) round((float) ($component['tax_amount'] ?? 0) * 100),
                'price_cents' => $component ? (int) round((float) ($component['base_amount'] ?? $component['total']) * 100) : (int) $item['line_total_cents']];
        }
        $paid = (int) DB::table('payments')->where('invoice_id', $record->invoice_id)->sum('amount_cents');

        return response()->json(['payment' => [...$this->summary($record), 'payer' => $this->payer($record), 'items' => $lines,
            'subtotal_cents' => array_sum(array_column($lines, 'price_cents')), 'total_cents' => (int) $record->total_cents,
            'paid_cents' => $paid, 'balance_cents' => max(0, (int) $record->total_cents - $paid)]])->header('Cache-Control', 'private, no-store');
    }

    /** @return array{name: string, business_name: ?string, address: ?string, email: ?string, phone: ?string} */
    private function payer(object $record): array
    {
        $customer = $record->customer_user_id !== null
            ? DB::table('users')->where('id', $record->customer_user_id)->first(['id', 'name', 'email', 'phone'])
            : (filled($record->customer_email) ? DB::table('users')->where('email', $record->customer_email)->first(['id', 'name', 'email', 'phone']) : null);
        $details = $customer ? DB::table('user_details')->where('user_id', $customer->id)->first() : null;
        $address = implode(', ', array_filter([
            $details?->address, $details?->city, $details?->state, $details?->pincode, $details?->country,
        ], fn ($value): bool => filled($value)));

        return [
            'name' => $customer?->name ?: $record->customer_name,
            'business_name' => $details?->business_name,
            'address' => $address !== '' ? $address : $record->customer_address,
            'email' => $customer?->email ?: $record->customer_email,
            'phone' => $customer?->phone ?: $record->customer_phone,
        ];
    }

    public function store(Request $request): JsonResponse
    {
        $access = app(RoleAccess::class);
        $invoiceAccess = $access->allows($request->user(), 'invoices');
        $subscriptionAccess = $access->allows($request->user(), 'subscriptions');
        $data = $request->validate([
            'invoice_id' => ['required', 'integer', 'min:1'],
            'request_id' => ['required', 'uuid'],
            'payment_method' => ['required', Rule::in(['Bank Transfer', 'Direct Pay', 'PayPal'])],
            'amount' => ['required', 'regex:/^[0-9]{1,8}(\.[0-9]{1,2})?$/', 'numeric', 'gt:0'],
            'remarks' => ['required', 'string', 'max:2000'],
        ]);
        $created = false;
        $payment = DB::transaction(function () use ($request, $data, $invoiceAccess, $subscriptionAccess, &$created): object {
            $renewal = DB::table('checkout_requests')->where('renewal_invoice_id', $data['invoice_id'])->first();
            $subscriptions = DB::table('subscriptions');
            $subscription = ($renewal ? $subscriptions->where('id', $renewal->renewal_subscription_id) : $subscriptions->where('invoice_id', $data['invoice_id']))->lockForUpdate()->first();
            if ($renewal) {
                $renewal = DB::table('checkout_requests')->where('id', $renewal->id)->lockForUpdate()->firstOrFail();
            }
            $invoice = DB::table('invoices')->where('id', $data['invoice_id'])->lockForUpdate()->first();
            abort_unless($invoice, 404);
            abort_unless($invoiceAccess || ($subscription && ($subscriptionAccess || (int) $subscription->user_id === $request->user()->id)), 403);
            abort_if($renewal && ! $renewal->renewal_applied_at && $subscription?->status !== 'active', 422, 'This subscription is no longer eligible for renewal.');
            if ($subscription && DB::table('subscription_upgrades')->where('to_subscription_id', $subscription->id)->exists()) {
                abort_if($subscription->status === 'cancelled' || $subscription->approval_status === 'rejected', 422, 'This upgrade was cancelled or rejected. Start a new upgrade before recording payment.');
            }
            $parts = explode('.', (string) $data['amount']);
            $cents = (int) $parts[0] * 100 + (int) str_pad($parts[1] ?? '', 2, '0');
            $hash = hash('sha256', json_encode([$invoice->id, $cents, $data['payment_method'], $data['remarks']], JSON_THROW_ON_ERROR));
            $existing = DB::table('payments')->where('request_id', $data['request_id'])->first();
            if ($existing) {
                abort_unless((int) $existing->recorded_by === $request->user()->id && hash_equals($existing->request_hash, $hash), 409, 'This payment reference was already used for different details.');

                if ($subscription && ! $renewal) {
                    app(SubscriptionUpgrades::class)->completePayment($subscription->id, $request->user()->id);
                }

                return $existing;
            }
            $received = (int) DB::table('payments')->where('invoice_id', $invoice->id)->sum('amount_cents');
            abort_if($cents > (int) $invoice->total_cents - $received, 422, 'The amount exceeds the remaining invoice balance.');
            $id = DB::table('payments')->insertGetId([
                'invoice_id' => $invoice->id, 'subscription_id' => $subscription?->id,
                'amount_cents' => $cents, 'payment_method' => $data['payment_method'], 'remarks' => $data['remarks'],
                'request_id' => $data['request_id'], 'request_hash' => $hash, 'recorded_by' => $request->user()->id,
                'paid_at' => now(), 'created_at' => now(), 'updated_at' => now(),
            ]);
            $created = true;
            if ($renewal && $subscription) {
                app(SubscriptionRenewals::class)->completePayment($renewal, $invoice);
            } elseif ($subscription) {
                app(SubscriptionUpgrades::class)->completePayment($subscription->id, $request->user()->id);
            }

            return DB::table('payments')->find($id);
        }, 3);

        $renewal = DB::table('checkout_requests')->where('renewal_invoice_id', $payment->invoice_id)->first();
        $completed = $renewal ? (bool) $renewal->renewal_applied_at
            : DB::table('subscription_upgrades')->where('to_subscription_id', $payment->subscription_id)->exists();
        $subscription = $payment->subscription_id && $completed ? DB::table('subscriptions')->find($payment->subscription_id) : null;

        return response()->json(['message' => 'Payment recorded successfully.', 'subscription' => $subscription ? [
            'id' => $subscription->id, 'status' => $subscription->status, 'stored_status' => $subscription->status,
            'approval_status' => $subscription->approval_status,
            'duration_value' => $subscription->duration_value, 'duration_unit' => $subscription->duration_unit,
            'status_label' => $subscription->approval_status === 'approved' && $subscription->status === 'active' ? 'Approved' : ucfirst($subscription->status),
            'starts_at' => $subscription->starts_at ? CarbonImmutable::parse($subscription->starts_at, 'UTC')->toIso8601String() : null,
            'expires_at' => $subscription->expires_at ? CarbonImmutable::parse($subscription->expires_at, 'UTC')->toIso8601String() : null,
        ] : null, 'payment' => [
            'id' => $payment->id, 'invoice_id' => $payment->invoice_id,
            'amount' => number_format($payment->amount_cents / 100, 2, '.', ''),
            'date' => CarbonImmutable::parse($payment->paid_at, 'UTC')->toIso8601String(), 'payment_method' => $payment->payment_method, 'remarks' => $payment->remarks,
        ]], $created ? 201 : 200)->header('Cache-Control', 'private, no-store');
    }
}
