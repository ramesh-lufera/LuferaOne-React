<?php

namespace App\Services;

use App\Models\Company;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;

class UpgradeConfirmationEmail
{
    public function __construct(private SignupEmail $email) {}

    /** @return array{status: string, message: string} */
    public function send(int $subscriptionId, ?string $origin): array
    {
        try {
            return DB::transaction(function () use ($subscriptionId, $origin): array {
                $upgrade = DB::table('subscription_upgrades')->where('to_subscription_id', $subscriptionId)->lockForUpdate()->firstOrFail();
                if ($upgrade->confirmation_email_sent_at) {
                    return ['status' => 'sent', 'message' => 'Your upgrade confirmation email has been sent.'];
                }
                $subscription = DB::table('subscriptions')->find($subscriptionId);
                if (! $subscription || ! in_array($subscription->status, ['pending', 'active'], true)) {
                    return ['status' => 'failed', 'message' => 'A confirmation cannot be sent for a cancelled or inactive upgrade.'];
                }
                $user = DB::table('users')->find($subscription->user_id);
                if (! $user || ! filter_var($user->email, FILTER_VALIDATE_EMAIL)) {
                    return ['status' => 'failed', 'message' => 'Your upgrade was saved, but the account email address is unavailable.'];
                }
                $invoice = DB::table('invoices')->find($subscription->invoice_id);
                $checkout = DB::table('checkout_requests')->find($subscription->checkout_request_id);
                $source = DB::table('subscriptions')->find($upgrade->from_subscription_id);
                $parts = json_decode($checkout->items, true, flags: JSON_THROW_ON_ERROR);
                $tax = $parts[0]['tax'] ?? null;
                $rate = (float) ($tax['rate'] ?? 0);
                $taxCents = (int) round($upgrade->total_cents * $rate / (100 + $rate));
                $paid = (int) DB::table('payments')->where('invoice_id', $invoice->id)->sum('amount_cents');
                $balance = max(0, (int) $invoice->total_cents - $paid);
                $currency = DB::table('currencies')->where('active', true)->orderBy('id')->first(['symbol']);
                $symbol = $currency->symbol ?? $subscription->currency.' ';
                $money = fn (int $cents): string => $symbol.number_format($cents / 100, 2);
                $branding = $this->branding();
                $view = [
                    ...$branding,
                    'name' => $user->name,
                    'plan' => $subscription->name,
                    'previousPlan' => $source->name,
                    'receipt' => $invoice->invoice_number,
                    'duration' => $subscription->duration_value.' '.$subscription->duration_unit.((int) $subscription->duration_value === 1 ? '' : 's'),
                    'price' => $money((int) $upgrade->total_cents - $taxCents),
                    'tax' => $money($taxCents),
                    'taxLabel' => $tax ? ($tax['name'] ?? 'Tax').' ('.$rate.'%)' : 'Tax',
                    'total' => $money((int) $upgrade->total_cents),
                    'credit' => $money((int) $upgrade->credit_cents),
                    'unusedDays' => $upgrade->unused_days,
                    'amountDue' => $money($balance),
                    'paymentStatus' => $balance === 0 ? 'Paid / covered by plan credit' : ($paid > 0 ? 'Partially paid' : 'Awaiting payment'),
                    'active' => $subscription->status === 'active',
                    'ordersUrl' => $this->email->frontendOrigin($origin).'/subscriptions/order-summary?id='.$subscriptionId,
                ];
                $this->email->signupMailer()->send(['html' => 'emails.upgrade-confirmation', 'text' => 'emails.upgrade-confirmation-text'], $view, function (Message $message) use ($user, $subscription, $invoice): void {
                    $message->to($user->email, $user->name)->subject('Upgrade Confirmation — '.$subscription->name.' ('.$invoice->invoice_number.')');
                });
                DB::table('subscription_upgrades')->where('id', $upgrade->id)->update(['confirmation_email_sent_at' => now()]);

                return ['status' => 'sent', 'message' => 'Your upgrade confirmation email has been sent.'];
            });
        } catch (\Throwable $error) {
            Log::warning('Unable to send upgrade confirmation email.', ['subscription_id' => $subscriptionId, 'exception_type' => $error::class]);

            return ['status' => 'failed', 'message' => 'Your upgrade was saved, but the confirmation email could not be sent. You can retry the email. If it keeps failing, ask an administrator to check the email settings on the Credentials page.'];
        }
    }

    /** @return array<string, mixed> */
    private function branding(): array
    {
        $branding = $this->email->emailBranding();
        $company = Company::where('profile_key', 'shared')->first();
        $branding['companyName'] = $company?->full_name ?: 'Lufera Infotech';
        $disk = Storage::disk('local');
        if ($company?->logo_path && $disk->exists($company->logo_path)) {
            $logo = $disk->get($company->logo_path);
            $size = getimagesizefromstring($logo);
            if ($size) {
                $scale = min(250 / $size[0], 48 / $size[1], 1);
                $branding = array_replace($branding, ['logo' => $logo, 'logoMime' => $size['mime'],
                    'logoWidth' => max(1, (int) round($size[0] * $scale)), 'logoHeight' => max(1, (int) round($size[1] * $scale))]);
            }
        }

        return $branding;
    }
}
