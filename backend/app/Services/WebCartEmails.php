<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Mail\Mailer;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class WebCartEmails
{
    public function __construct(private SignupEmail $email) {}

    /** @param list<string> $administratorRoles */
    public function send(User $owner, object $checkout, ?string $origin, array $administratorRoles): void
    {
        try {
            $items = collect(json_decode($checkout->items, true, flags: JSON_THROW_ON_ERROR));
            $durations = $items->map(function (array $item): string {
                $term = $item['duration'];

                return $term['value'].' '.ucfirst($term['unit']).((int) $term['value'] === 1 ? '' : 's');
            });
            $symbol = DB::table('currencies')->where('active', true)->orderBy('id')->value('symbol')
                ?? ($checkout->currency === 'INR' ? '₹' : $checkout->currency.' ');
            $details = [
                'Plan' => $items->implode('name', ', '),
                'Receipt ID' => str_pad((string) $checkout->id, 8, '0', STR_PAD_LEFT),
                'Duration' => $durations->unique()->count() === 1 ? $durations->first() : $durations->implode(', '),
            ];
            $total = (int) round((float) $checkout->total * 100);
            $tax = (int) round((float) $checkout->tax * 100);
            $money = fn (int $cents): string => $symbol.number_format($cents / 100, 2, '.', '');
            $shared = [
                ...$this->email->companyBranding(220),
                'ordersUrl' => $this->email->frontendOrigin($origin).'/subscriptions',
            ];
            $mailer = $this->email->signupMailer(startTls: true, caBundle: config('mail.cart_smtp_ca_bundle'));
            $this->deliver($mailer, $owner, $checkout->id, 'purchase-confirmation', 'Purchase Confirmation', [
                ...$shared,
                'details' => $details + ['Total Price' => $money($total)],
            ]);

            $request = [
                ...$shared,
                'buyerName' => $owner->username ?: $owner->name,
                'buyerEmail' => $owner->email,
                'details' => $details + [
                    'Price' => preg_replace('/\.00$/', '', $money($total - $tax)),
                    'GST' => $money($tax),
                    'Total' => $money($total),
                ],
            ];
            $administrators = User::whereIn('role', $administratorRoles)
                ->whereIn('id', DB::table('checkout_notifications')->select('recipient_id')->where('checkout_request_id', $checkout->id))
                ->get(['id', 'name', 'username', 'email']);
            foreach ($administrators as $administrator) {
                $this->deliver($mailer, $administrator, $checkout->id, 'payment-request', 'Payment Request Email', $request);
            }
        } catch (\Throwable $error) {
            Log::warning('Unable to prepare web cart emails.', ['checkout_id' => $checkout->id, 'exception_type' => $error::class]);
        }
    }

    /** @param array<string, mixed> $data */
    private function deliver(Mailer $mailer, User $recipient, int $checkoutId, string $template, string $subject, array $data): void
    {
        try {
            $mailer->send(['html' => 'emails.'.$template, 'text' => 'emails.'.$template.'-text'], [
                ...$data,
                'name' => $recipient->username ?: $recipient->name,
                'subject' => $subject,
            ], function (Message $message) use ($recipient, $subject): void {
                $message->to($recipient->email, $recipient->name)->subject($subject);
            });
        } catch (\Throwable $error) {
            Log::warning('Unable to send web cart email.', [
                'checkout_id' => $checkoutId, 'recipient_id' => $recipient->id, 'template' => $template, 'exception_type' => $error::class,
            ]);
        }
    }
}
