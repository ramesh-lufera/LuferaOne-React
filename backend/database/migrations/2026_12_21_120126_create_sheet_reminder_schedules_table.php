<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sheet_reminder_schedules', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('sheet_id')->constrained()->cascadeOnDelete();
            $table->string('row_id', 100);
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->dateTime('reminder_at')->index();
            $table->string('email', 254)->nullable();
            $table->text('note')->nullable();
            $table->timestamp('email_sent_at')->nullable();
            $table->timestamp('notification_sent_at')->nullable();
            $table->timestamps();
            $table->unique(['sheet_id', 'row_id']);
        });
        Schema::create('sheet_reminder_notifications', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('schedule_id')->constrained('sheet_reminder_schedules')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamp('viewed_at')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->unique(['schedule_id', 'user_id']);
            $table->index(['user_id', 'viewed_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sheet_reminder_notifications');
        Schema::dropIfExists('sheet_reminder_schedules');
    }
};
