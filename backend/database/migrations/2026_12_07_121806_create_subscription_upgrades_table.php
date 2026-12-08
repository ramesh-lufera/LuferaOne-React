<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('subscription_upgrades', function (Blueprint $table) {
            $table->id();
            $table->foreignId('from_subscription_id')->constrained('subscriptions')->restrictOnDelete();
            $table->foreignId('to_subscription_id')->unique()->constrained('subscriptions')->restrictOnDelete();
            $table->unsignedBigInteger('target_plan_id');
            $table->foreignId('actor_id')->constrained('users')->restrictOnDelete();
            $table->uuid('request_key');
            $table->unsignedBigInteger('total_cents');
            $table->unsignedBigInteger('credit_cents');
            $table->unsignedInteger('unused_days');
            $table->unique(['actor_id', 'request_key']);
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('subscription_upgrades');
    }
};
