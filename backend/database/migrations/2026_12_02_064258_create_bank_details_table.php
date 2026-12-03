<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bank_details', function (Blueprint $table) {
            $table->unsignedTinyInteger('id')->primary();
            $table->string('bank_name')->default('');
            $table->string('account_name')->default('');
            $table->string('account_number', 100)->default('');
            $table->string('branch')->default('');
            $table->string('ifsc_code', 11)->default('');
            $table->string('micr', 9)->default('');
            $table->string('swift_code', 11)->default('');
            $table->unsignedBigInteger('version')->default(0);
            $table->unsignedBigInteger('updated_by')->nullable();
            $table->timestamps();
        });
        DB::table('bank_details')->insert(['id' => 1, 'created_at' => now(), 'updated_at' => now()]);
    }

    public function down(): void
    {
        Schema::dropIfExists('bank_details');
    }
};
