<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class OrderReviewEmail
{
    public function __construct(private SignupEmail $email) {}

    public function send(object $subscription, string $decision, ?string $origin): void
    {
        try {
            $rejected = $decision === 'rejected';
            $subject = $rejected ? 'Order Cancelled' : 'Order Approved';
            $template = $rejected ? 'emails.order-cancelled' : 'emails.order-approved';
            $owner = User::findOrFail($subscription->user_id);
            $invoiceNumber = null;
            $paidCents = 0;
            if ($subscription->invoice_id) {
                $invoiceNumber = DB::table('invoices')->where('id', $subscription->invoice_id)->value('invoice_number');
                $paidCents = (int) DB::table('payments')->where('invoice_id', $subscription->invoice_id)->sum('amount_cents');
            }
            $symbol = DB::table('currencies')->where('active', true)->orderBy('id')->value('symbol')
                ?? ($subscription->currency === 'INR' ? '₹' : $subscription->currency.' ');
            $branding = $this->email->companyBranding();
            $view = [
                ...$branding,
                'subject' => $subject,
                'name' => $rejected ? ($owner->username ?: $owner->name) : $owner->name,
                'details' => [
                    'Plan' => $subscription->name,
                    'Invoice ID' => $invoiceNumber ?? 'Not issued',
                    'Total Paid' => $symbol.($rejected && $paidCents === 0 ? '0' : number_format($paidCents / 100, 2, '.', '')),
                ],
                'actionUrl' => $rejected
                    ? 'mailto:'.($branding['companyEmail'] ?: 'info@luferatech.com')
                    : $this->email->frontendOrigin($origin).'/subscriptions',
            ];
            $mailer = $this->email->signupMailer(startTls: true, caBundle: config('mail.cart_smtp_ca_bundle'));
            $mailer->send(['html' => $template, 'text' => $template.'-text'], $view, function (Message $message) use ($owner, $subject): void {
                $message->to($owner->email, $owner->name)->subject($subject);
            });
        } catch (\Throwable $error) {
            Log::warning('Unable to send order review email.', ['subscription_id' => $subscription->id, 'decision' => $decision, 'exception_type' => $error::class]);
        }
    }
}
