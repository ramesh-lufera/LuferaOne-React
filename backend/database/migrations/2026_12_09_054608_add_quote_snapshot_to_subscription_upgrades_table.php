<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('subscription_upgrades', function (Blueprint $table): void {
            $table->json('quote_snapshot')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('subscription_upgrades', function (Blueprint $table): void {
            $table->dropColumn('quote_snapshot');
        });
    }
};
