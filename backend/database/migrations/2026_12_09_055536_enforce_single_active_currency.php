<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            DB::table('currencies')->where('code', 'USD')->lockForUpdate()->first();
            $activeId = DB::table('currencies')->where('active', true)->orderBy('id')->value('id')
                ?? DB::table('currencies')->where('code', 'USD')->value('id');
            DB::table('currencies')->where('id', '!=', $activeId)->where('active', true)
                ->update(['active' => false, 'updated_at' => now()]);
            DB::table('currencies')->where('id', $activeId)->where('active', false)
                ->update(['active' => true, 'updated_at' => now()]);
        });
    }

    public function down(): void {}
};
