<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('checkout_requests', function (Blueprint $table): void {
            $table->foreignId('renewal_subscription_id')->nullable()->constrained('subscriptions')->nullOnDelete();
            $table->foreignId('renewal_invoice_id')->nullable()->unique()->constrained('invoices')->nullOnDelete();
            $table->timestamp('renewal_applied_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('checkout_requests', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('renewal_subscription_id');
            $table->dropForeign(['renewal_invoice_id']);
            $table->dropUnique(['renewal_invoice_id']);
            $table->dropColumn(['renewal_invoice_id', 'renewal_applied_at']);
        });
    }
};
