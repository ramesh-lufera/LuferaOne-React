<?php

use App\Http\Requests\SaveCheckoutRequest;
use App\Services\SubscriptionPlans;
use Carbon\CarbonImmutable;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Validator;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('subscriptions', function (Blueprint $table): void {
            $table->unsignedBigInteger('checkout_request_id')->nullable()->change();
        });
        DB::table('subscriptions')->where('status', 'pending')->whereNotNull('checkout_request_id')->orderBy('id')->chunkById(100, function ($plans): void {
            foreach ($plans as $plan) {
                $checkout = DB::table('checkout_requests')->find($plan->checkout_request_id);
                $billing = json_decode($checkout->billing ?? '{}', true);
                $rules = array_filter((new SaveCheckoutRequest)->rules(), fn (string $key): bool => $key === 'billing' || str_starts_with($key, 'billing.'), ARRAY_FILTER_USE_KEY);
                if (Validator::make(['billing' => $billing], $rules)->fails()) {
                    continue;
                }
                $start = CarbonImmutable::parse($checkout->created_at, 'UTC');
                $end = app(SubscriptionPlans::class)->expiration($start, (int) $plan->duration_value, $plan->duration_unit);
                DB::table('subscriptions')->where('id', $plan->id)->update(['status' => 'active', 'starts_at' => $start, 'expires_at' => $end, 'updated_at' => now()]);
            }
        });
    }

    public function down(): void
    {
        DB::table('subscriptions')->whereNull('checkout_request_id')->delete();
        Schema::table('subscriptions', function (Blueprint $table): void {
            $table->unsignedBigInteger('checkout_request_id')->nullable(false)->change();
        });
    }
};
