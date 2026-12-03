<?php

namespace App\Http\Controllers;

use App\Services\RoleAccess;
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
            ->select('p.id', 'p.invoice_id', 'p.subscription_id', 'p.amount_cents', 'p.payment_method', 'p.remarks', 'p.paid_at', 'i.invoice_number', 'i.customer_name', 'i.total_cents', 'i.items as invoice_items', 's.name as service', 's.business_name', 's.components')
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

        return response()->json(['payment' => [...$this->summary($record), 'items' => $lines,
            'subtotal_cents' => array_sum(array_column($lines, 'price_cents')), 'total_cents' => (int) $record->total_cents,
            'paid_cents' => $paid, 'balance_cents' => max(0, (int) $record->total_cents - $paid)]])->header('Cache-Control', 'private, no-store');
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
            $invoice = DB::table('invoices')->where('id', $data['invoice_id'])->lockForUpdate()->first();
            abort_unless($invoice, 404);
            $subscription = DB::table('subscriptions')->where('invoice_id', $invoice->id)->first();
            abort_unless($invoiceAccess || ($subscription && ($subscriptionAccess || (int) $subscription->user_id === $request->user()->id)), 403);
            $parts = explode('.', (string) $data['amount']);
            $cents = (int) $parts[0] * 100 + (int) str_pad($parts[1] ?? '', 2, '0');
            $hash = hash('sha256', json_encode([$invoice->id, $cents, $data['payment_method'], $data['remarks']], JSON_THROW_ON_ERROR));
            $existing = DB::table('payments')->where('request_id', $data['request_id'])->first();
            if ($existing) {
                abort_unless((int) $existing->recorded_by === $request->user()->id && hash_equals($existing->request_hash, $hash), 409, 'This payment reference was already used for different details.');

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

            return DB::table('payments')->find($id);
        }, 3);

        return response()->json(['message' => 'Payment recorded successfully.', 'payment' => [
            'id' => $payment->id, 'invoice_id' => $payment->invoice_id,
            'amount' => number_format($payment->amount_cents / 100, 2, '.', ''),
            'date' => CarbonImmutable::parse($payment->paid_at, 'UTC')->toIso8601String(), 'payment_method' => $payment->payment_method, 'remarks' => $payment->remarks,
        ]], $created ? 201 : 200)->header('Cache-Control', 'private, no-store');
    }
}
