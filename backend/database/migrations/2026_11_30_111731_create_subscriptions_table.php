<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('subscriptions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('checkout_request_id')->constrained()->restrictOnDelete();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->foreignId('invoice_id')->nullable()->constrained()->nullOnDelete();
            $table->string('item_key');
            $table->string('name');
            $table->string('business_name')->nullable();
            $table->json('source_item');
            $table->json('components');
            $table->unsignedInteger('duration_value');
            $table->string('duration_unit', 8);
            $table->char('currency', 3)->default('INR');
            $table->decimal('total', 16, 2);
            $table->string('status', 20)->default('pending');
            $table->boolean('auto_renewal')->default(false);
            $table->dateTime('starts_at')->nullable();
            $table->dateTime('expires_at')->nullable();
            $table->timestamps();
            $table->unique(['checkout_request_id', 'item_key']);
            $table->index(['user_id', 'status']);
        });
        DB::table('checkout_requests')->orderBy('id')->chunkById(100, function ($checkouts): void {
            foreach ($checkouts as $checkout) {
                $parts = collect(json_decode($checkout->items, true, flags: JSON_THROW_ON_ERROR))->groupBy('key');
                $billing = json_decode($checkout->billing, true, flags: JSON_THROW_ON_ERROR);
                foreach ($parts as $key => $components) {
                    $plan = $components->firstWhere('is_addon', false);
                    if (! $plan) {
                        continue;
                    }
                    [$kind, $slug] = explode(':', $key, 2);
                    $selected = 0;
                    if ($kind === 'packages') {
                        $durations = json_decode(DB::table('packages')->where('page_slug', $slug)->value('durations') ?? '[]', true, flags: JSON_THROW_ON_ERROR);
                        foreach ($durations as $index => $duration) {
                            if ((int) $duration['value'] === (int) $plan['duration']['value'] && $duration['unit'] === $plan['duration']['unit']) {
                                $selected = $index;
                                break;
                            }
                        }
                    }
                    DB::table('subscriptions')->insert([
                        'checkout_request_id' => $checkout->id, 'user_id' => $checkout->user_id, 'item_key' => $key,
                        'name' => $plan['name'], 'business_name' => $billing['business_name'] ?? $billing['name'],
                        'source_item' => json_encode(['kind' => $kind, 'filename' => $slug, 'selected' => $selected, 'addonIds' => $components->where('is_addon', true)->pluck('id')->values()->all()], JSON_THROW_ON_ERROR),
                        'components' => $components->toJson(), 'duration_value' => $plan['duration']['value'], 'duration_unit' => $plan['duration']['unit'],
                        'currency' => $checkout->currency, 'total' => number_format($components->sum(fn (array $part): int => (int) round((float) $part['total'] * 100)) / 100, 2, '.', ''),
                        'status' => 'pending', 'auto_renewal' => false, 'created_at' => $checkout->created_at, 'updated_at' => now(),
                    ]);
                }
            }
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('subscriptions');
    }
};
