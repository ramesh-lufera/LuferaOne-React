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
        Schema::table('checkout_notifications', function (Blueprint $table): void {
            $table->foreignId('rejected_subscription_id')->nullable()->unique()->constrained('subscriptions')->cascadeOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        DB::table('checkout_notifications')->whereNotNull('rejected_subscription_id')->delete();
        Schema::table('checkout_notifications', function (Blueprint $table): void {
            $table->dropForeign(['rejected_subscription_id']);
            $table->dropUnique(['rejected_subscription_id']);
            $table->dropColumn('rejected_subscription_id');
        });
    }
};
