<?php

namespace App\Http\Controllers;

use App\Http\Requests\SaveInvoiceRequest;
use App\Models\Company;
use App\Services\InvoiceNumbering;
use App\Services\RoleAccess;
use App\Services\SignupEmail;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class InvoiceController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['search' => ['nullable', 'string', 'max:255'], 'page' => ['sometimes', 'integer', 'min:1'], 'per_page' => ['sometimes', 'integer', Rule::in([10, 20, 50])]]);
        $search = $data['search'] ?? '';
        $invoices = DB::table('invoices')->select('id', 'invoice_number', 'customer_name', 'issued_on', 'due_on', 'total_cents')
            ->selectSub(DB::table('subscriptions')->select('name')->whereColumn('invoice_id', 'invoices.id')->orderBy('id')->limit(1), 'plan_name')
            ->where(function ($query) use ($search): void {
                $query->where('invoice_number', 'like', '%'.$search.'%')->orWhere('customer_name', 'like', '%'.$search.'%')
                    ->orWhereExists(function ($plans) use ($search): void {
                        $plans->selectRaw('1')->from('subscriptions')->whereColumn('subscriptions.invoice_id', 'invoices.id')->where('subscriptions.name', 'like', '%'.$search.'%');
                    });
            })->orderByDesc('id')->paginate($data['per_page'] ?? 10);

        return response()->json($invoices);
    }

    public function nextNumber(InvoiceNumbering $numbering): JsonResponse
    {
        $settings = DB::table('invoice_settings')->where('id', 1)->firstOrFail();

        return response()->json([
            'next_invoice_number' => $settings->next_number <= InvoiceNumbering::MAX_SERIES ? $numbering->number($settings, (int) $settings->next_number) : null,
            'logo_url' => $settings->logo_path ? URL::temporarySignedRoute('invoice-settings.logo', now()->addMinutes(15), ['v' => hash('sha256', $settings->logo_path)]) : null,
        ]);
    }

    public function store(SaveInvoiceRequest $request, InvoiceNumbering $numbering): JsonResponse
    {
        $invoice = $numbering->create($request->validated(), $request->user()->id);
        request()->attributes->set('activity_entity_id', $invoice->id);

        return response()->json(['message' => 'Invoice created successfully.', 'invoice' => $this->data($invoice)], 201);
    }

    public function show(Request $request, int $invoice): JsonResponse
    {
        return response()->json(['invoice' => $this->accessibleInvoice($request, $invoice)]);
    }

    /** @return array<string, mixed> */
    private function accessibleInvoice(Request $request, int $invoice): array
    {
        $invoiceAccess = app(RoleAccess::class)->allows($request->user(), 'invoices');
        $admin = app(RoleAccess::class)->allows($request->user(), 'subscriptions');
        $owns = DB::table('subscriptions')->where('invoice_id', $invoice)->where('user_id', $request->user()->id)->exists();
        abort_unless($invoiceAccess || $admin || $owns, 404);

        return $this->data(DB::table('invoices')->where('id', $invoice)->firstOrFail());
    }

    public function send(Request $request, int $invoice, SignupEmail $email): JsonResponse
    {
        $data = $this->accessibleInvoice($request, $invoice);
        $recipient = Validator::make(['customer_email' => $request->input('customer_email', $data['customer_email'])], [
            'customer_email' => ['required', 'email', 'max:254'],
        ], ['customer_email.required' => 'Enter an email address to send the invoice.'])->validate()['customer_email'];
        $request->validate(['pdf' => ['required', 'file', 'mimes:pdf', 'max:20480']]);
        $pdf = $request->file('pdf')->getContent();
        abort_unless(str_starts_with($pdf, '%PDF-'), 422, 'The attachment must be a PDF.');

        $currency = DB::table('currencies')->where('active', true)->orderBy('id')->first(['code', 'symbol']);
        abort_unless($currency, 503, 'No active currency is available.');

        if (config('mail.default') === 'log'
            && (blank(config('mail.mailers.smtp.username')) || blank(preg_replace('/\s+/', '', (string) config('mail.mailers.smtp.password'))))) {
            return response()->json([
                'code' => 'INVOICE_EMAIL_NOT_CONFIGURED',
                'message' => 'Email sending is not configured. Ask an administrator to save the Username/Email and Gmail App Password on the Credentials page.',
            ], 503);
        }

        try {
            $email->signupMailer()->send('emails.invoice', [
                'invoice' => $data,
                'currencySymbol' => $currency->symbol,
                ...$this->emailBranding(),
                'invoiceUrl' => $email->frontendOrigin($request->header('Origin')).'/invoice-preview?id='.$invoice,
            ], function (Message $message) use ($data, $pdf, $recipient): void {
                $filename = preg_replace('/[^a-zA-Z0-9_-]/', '-', $data['invoice_number']).'.pdf';
                $message->to($recipient)
                    ->subject('Invoice '.$data['invoice_number'])
                    ->attachData($pdf, $filename, ['mime' => 'application/pdf']);
            });
        } catch (\Throwable $error) {
            Log::warning('Unable to send invoice email.', ['invoice_id' => $invoice, 'exception_type' => $error::class]);

            return response()->json(['code' => 'INVOICE_EMAIL_SEND_FAILED', 'message' => 'Unable to send the invoice email. Check the email credentials on the Credentials page and try again.'], 503);
        }

        return response()->json(['message' => 'Invoice emailed successfully to '.$recipient.'.']);
    }

    /** @return array<string, mixed> */
    private function emailBranding(): array
    {
        $company = Company::where('profile_key', 'shared')->first();
        $disk = Storage::disk('local');
        $logo = $company?->logo_path && $disk->exists($company->logo_path) ? $disk->get($company->logo_path) : null;
        $size = $logo ? getimagesizefromstring($logo) : false;
        $scale = $size ? min(220 / $size[0], 48 / $size[1], 1) : 1;
        $theme = DB::table('theme_color_settings')->where('id', 1)->first(['color', 'text']);

        return [
            'logo' => $logo,
            'logoMime' => $size['mime'] ?? null,
            'logoWidth' => $size ? max(1, (int) round($size[0] * $scale)) : null,
            'logoHeight' => $size ? max(1, (int) round($size[1] * $scale)) : null,
            'buttonBackground' => $theme->color ?? '#198487',
            'buttonText' => $theme->text ?? '#ffffff',
            'year' => now()->year,
        ];
    }

    public function update(SaveInvoiceRequest $request, int $invoice, InvoiceNumbering $numbering): JsonResponse
    {
        $record = DB::transaction(function () use ($request, $invoice, $numbering): object {
            DB::table('invoices')->where('id', $invoice)->lockForUpdate()->firstOrFail();
            DB::table('invoices')->where('id', $invoice)->update([
                ...$numbering->invoiceFields($request->validated()),
                'updated_by' => $request->user()->id, 'updated_at' => now(),
            ]);

            return DB::table('invoices')->where('id', $invoice)->firstOrFail();
        }, 3);

        return response()->json(['message' => 'Invoice updated successfully.', 'invoice' => $this->data($record)]);
    }

    public function logo(int $invoice): BinaryFileResponse
    {
        $path = DB::table('invoices')->where('id', $invoice)->value('logo_path');
        abort_unless($path && Storage::disk('local')->exists($path), 404);

        return response()->file(Storage::disk('local')->path($path), ['X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, max-age=300']);
    }

    /** @return array<string, mixed> */
    private function data(object $invoice): array
    {
        $data = (array) $invoice;
        unset($data['request_hash'], $data['request_id'], $data['logo_path']);
        $data['items'] = json_decode($invoice->items, true, flags: JSON_THROW_ON_ERROR);
        $data['logo_url'] = $invoice->logo_path ? URL::temporarySignedRoute('invoices.logo', now()->addMinutes(15), ['invoice' => $invoice->id]) : null;

        $subscription = DB::table('subscriptions')->where('invoice_id', $invoice->id)->first();
        $data['recipient_email'] = $subscription && (int) $subscription->user_id === (int) request()->user()->id
            ? request()->user()->email
            : $invoice->customer_email;
        $received = (int) DB::table('payments')->where('invoice_id', $invoice->id)->sum('amount_cents');
        $data['paid_cents'] = $received;
        $data['balance_cents'] = max(0, (int) $invoice->total_cents - $received);
        $data['status'] = $data['balance_cents'] === 0 ? 'Paid' : ($received > 0 ? 'Partially paid' : 'Pending');
        $data['payment_method'] = $subscription?->checkout_request_id ? DB::table('checkout_requests')->where('id', $subscription->checkout_request_id)->value('payment_method') : null;
        $data['can_edit'] = app(RoleAccess::class)->allows(request()->user(), 'invoices');
        $data['can_record_payment'] = $data['can_edit'] || ($subscription && ((int) $subscription->user_id === request()->user()->id || (app(RoleAccess::class)->allows(request()->user(), 'subscriptions'))));
        $parts = json_decode($subscription->components ?? '[]', true, flags: JSON_THROW_ON_ERROR);
        if (count($parts) === count($data['items']) && (int) round(array_sum(array_column($parts, 'total')) * 100) === (int) $invoice->total_cents && array_column($parts, 'name') === array_column($data['items'], 'description')) {
            $data['items'] = array_map(fn (array $item, array $part): array => [...$item, 'rate_cents' => (int) round((float) ($part['base_amount'] ?? $part['total']) * 100), 'tax_cents' => (int) round((float) ($part['tax_amount'] ?? 0) * 100)], $data['items'], $parts);
        }
        $company = Company::where('profile_key', 'shared')->first();
        $data['company'] = $company?->only(['full_name', 'email', 'site_title', 'address', 'city', 'state', 'zip_code', 'country', 'phone_country_code', 'phone_number', 'website', 'gstin']);
        $data['company_logo_url'] = $company?->logo_path ? URL::temporarySignedRoute('company.image', now()->addMinutes(15), ['image' => 'logo', 'v' => hash('sha256', $company->logo_path)]) : null;
        $settingsLogo = DB::table('invoice_settings')->where('id', 1)->value('logo_path');
        $data['invoice_settings_logo_url'] = $settingsLogo ? URL::temporarySignedRoute('invoice-settings.logo', now()->addMinutes(15), ['v' => hash('sha256', $settingsLogo)]) : null;

        return $data;
    }
}
