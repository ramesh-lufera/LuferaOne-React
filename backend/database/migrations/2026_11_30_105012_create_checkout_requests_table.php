<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('checkout_requests', function (Blueprint $table): void {
            $table->id();
            $table->uuid('reference')->unique();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->uuid('request_key');
            $table->string('request_hash', 64);
            $table->json('billing');
            $table->string('payment_method', 30);
            $table->string('status', 30)->default('unpaid');
            $table->foreignId('promotion_id')->nullable()->constrained()->nullOnDelete();
            $table->string('promo_code', 150)->nullable();
            $table->char('currency', 3)->default('INR');
            $table->decimal('subtotal', 16, 2);
            $table->decimal('discount', 16, 2);
            $table->decimal('tax', 16, 2);
            $table->decimal('total', 16, 2);
            $table->json('items');
            $table->timestamps();
            $table->unique(['user_id', 'request_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('checkout_requests');
    }
};
