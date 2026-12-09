<?php

namespace App\Http\Controllers;

use App\Services\RoleAccess;
use App\Services\SubscriptionUpgrades;
use App\Services\UpgradeConfirmationEmail;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SubscriptionUpgradeController extends Controller
{
    private function record(Request $request, int $subscription): object
    {
        $record = DB::table('subscriptions')->where('id', $subscription)->firstOrFail();
        abort_unless((int) $record->user_id === $request->user()->id || app(RoleAccess::class)->allows($request->user(), 'subscriptions'), 404);

        return $record;
    }

    public function show(Request $request, int $subscription, SubscriptionUpgrades $upgrades): JsonResponse
    {
        $data = $upgrades->options($this->record($request, $subscription));
        $data['plans'] = array_map(function (array $plan): array {
            unset($plan['item'], $plan['quote']);

            return $plan;
        }, $data['plans']);

        return response()->json($data)->header('Cache-Control', 'private, no-store');
    }

    public function store(Request $request, int $subscription, SubscriptionUpgrades $upgrades, UpgradeConfirmationEmail $email): JsonResponse
    {
        $data = $request->validate(['target_plan_id' => ['required', 'integer', 'min:1'], 'request_key' => ['required', 'uuid']]);
        $record = $upgrades->create($this->record($request, $subscription), $data['target_plan_id'], $data['request_key'], $request->user()->id);

        return response()->json(['message' => 'Upgrade saved. Complete the invoice payment to activate your new plan. No payment has been taken.',
            'subscription_id' => $record->id, 'invoice_id' => $record->invoice_id,
            'confirmation_email' => $email->send($record->id, $request->header('Origin'))]);
    }

    public function confirmation(Request $request, int $subscription, UpgradeConfirmationEmail $email): JsonResponse
    {
        $record = $this->record($request, $subscription);
        abort_unless(DB::table('subscription_upgrades')->where('to_subscription_id', $record->id)->exists(), 404);

        return response()->json(['confirmation_email' => $email->send($record->id, $request->header('Origin'))])
            ->header('Cache-Control', 'private, no-store');
    }
}
