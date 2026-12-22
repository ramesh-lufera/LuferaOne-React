<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('checkout_notifications', function (Blueprint $table): void {
            $table->unsignedBigInteger('checkout_request_id')->nullable()->change();
            $table->foreignId('approved_subscription_id')->nullable()->unique()->constrained('subscriptions')->cascadeOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        DB::table('checkout_notifications')->whereNotNull('approved_subscription_id')->delete();
        Schema::table('checkout_notifications', function (Blueprint $table): void {
            $table->dropForeign(['approved_subscription_id']);
            $table->dropUnique(['approved_subscription_id']);
            $table->dropColumn('approved_subscription_id');
            $table->unsignedBigInteger('checkout_request_id')->nullable(false)->change();
        });
    }
};
