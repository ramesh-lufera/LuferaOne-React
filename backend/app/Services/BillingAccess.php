<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

class BillingAccess
{
    public function invoices(User $user): Builder
    {
        $query = DB::table('invoices');
        if (in_array($user->role, ['admin', 'super_admin'], true)) {
            return $query;
        }

        return $query->where(function (Builder $owned) use ($user): void {
            $owned->whereExists(function (Builder $subscriptions) use ($user): void {
                $subscriptions->selectRaw('1')->from('subscriptions')
                    ->whereColumn('subscriptions.invoice_id', 'invoices.id')->where('subscriptions.user_id', $user->id);
            })->orWhereExists(function (Builder $renewals) use ($user): void {
                $renewals->selectRaw('1')->from('checkout_requests')
                    ->join('subscriptions', 'subscriptions.id', '=', 'checkout_requests.renewal_subscription_id')
                    ->whereColumn('checkout_requests.renewal_invoice_id', 'invoices.id')->where('subscriptions.user_id', $user->id);
            })->orWhere(function (Builder $manual) use ($user): void {
                $manual->where('invoices.customer_email', $user->email)
                    ->whereNotExists(function (Builder $subscriptions): void {
                        $subscriptions->selectRaw('1')->from('subscriptions')->whereColumn('subscriptions.invoice_id', 'invoices.id');
                    })->whereNotExists(function (Builder $renewals): void {
                        $renewals->selectRaw('1')->from('checkout_requests')->whereColumn('checkout_requests.renewal_invoice_id', 'invoices.id');
                    });
            });
        });
    }
}
