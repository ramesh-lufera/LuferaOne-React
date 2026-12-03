<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('promotions', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 150);
            $table->string('code', 150)->unique();
            $table->text('description')->nullable();
            $table->string('type', 20);
            $table->decimal('discount', 12, 2);
            $table->date('start');
            $table->date('end');
            $table->boolean('active');
            $table->boolean('applies_to_addons');
            $table->timestamps();
        });

        foreach (['packages' => 'package', 'products' => 'product'] as $catalog => $item) {
            Schema::create("promotion_{$catalog}", function (Blueprint $table) use ($catalog, $item): void {
                $table->foreignId('promotion_id')->constrained()->cascadeOnDelete();
                $table->foreignId("{$item}_id")->constrained($catalog)->cascadeOnDelete();
                $table->primary(['promotion_id', "{$item}_id"]);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('promotion_products');
        Schema::dropIfExists('promotion_packages');
        Schema::dropIfExists('promotions');
    }
};
