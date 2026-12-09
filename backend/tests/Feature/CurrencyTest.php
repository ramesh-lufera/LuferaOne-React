<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class CurrencyTest extends TestCase
{
    use DatabaseMigrations;

    public function test_inactive_currency_is_saved_and_usd_stays_active(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');

        $this->postJson('/api/currencies', $this->euro(false))->assertCreated()
            ->assertJsonPath('data.0.code', 'USD')->assertJsonPath('data.0.active', true)
            ->assertJsonPath('data.1.code', 'EUR')->assertJsonPath('data.1.active', false);

        $this->assertDatabaseHas('currencies', ['code' => 'EUR', 'active' => false]);
        $this->assertDatabaseHas('currencies', ['code' => 'USD', 'active' => true]);
    }

    public function test_active_currency_is_saved_and_usd_becomes_inactive(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');

        $this->postJson('/api/currencies', $this->euro(true))->assertCreated()
            ->assertJsonPath('data.0.active', false)->assertJsonPath('data.1.active', true);

        $this->getJson('/api/currencies')->assertOk()
            ->assertJsonPath('data.0.isDefault', true)->assertJsonPath('data.0.active', false)
            ->assertJsonPath('data.1.code', 'EUR')->assertJsonPath('data.1.active', true);
        $this->assertDatabaseHas('currencies', ['code' => 'EUR', 'active' => true]);
        $this->assertDatabaseHas('currencies', ['code' => 'USD', 'active' => false]);
    }

    public function test_usd_cannot_be_changed_or_added_again(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $id = $this->getJson('/api/currencies')->assertOk()->json('data.0.id');

        $this->patchJson('/api/currencies/'.$id, ['active' => false])->assertUnprocessable();
        $this->deleteJson('/api/currencies/'.$id)->assertUnprocessable();
        $this->postJson('/api/currencies', array_replace($this->euro(true), ['code' => 'usd']))
            ->assertUnprocessable()->assertJsonValidationErrors('code');

        $this->assertDatabaseCount('currencies', 1);
        $this->assertDatabaseHas('currencies', ['code' => 'USD', 'active' => true]);
    }

    public function test_removing_the_last_active_alternative_restores_usd(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $id = $this->postJson('/api/currencies', $this->euro(true))->assertCreated()->json('data.1.id');

        $this->patchJson('/api/currencies/'.$id, ['name' => 'European Euro'])->assertOk()
            ->assertJsonPath('data.1.name', 'European Euro');
        $this->deleteJson('/api/currencies/'.$id)->assertOk()->assertJsonPath('data.0.active', true);

        $this->assertDatabaseMissing('currencies', ['id' => $id]);
    }

    public function test_currency_routes_require_authentication_and_module_access(): void
    {
        $this->getJson('/api/currencies')->assertUnauthorized();
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->postJson('/api/currencies', $this->euro(true))->assertForbidden();
    }

    public function test_activating_a_currency_deactivates_every_other_currency_for_creation_and_updates(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $euroId = $this->postJson('/api/currencies', $this->euro(true))->assertCreated()->json('data.1.id');
        $poundId = $this->postJson('/api/currencies', array_replace($this->euro(true), ['name' => 'British Pound', 'code' => 'GBP', 'symbol' => '£']))->assertCreated()->json('data.2.id');
        $this->assertDatabaseHas('currencies', ['id' => $euroId, 'active' => false]);
        $this->assertDatabaseHas('currencies', ['id' => $poundId, 'active' => true]);
        $this->assertSame(1, DB::table('currencies')->where('active', true)->count());
        $this->patchJson('/api/currencies/'.$euroId, ['active' => true])->assertOk();
        $this->assertDatabaseHas('currencies', ['id' => $poundId, 'active' => false]);
        $this->getJson('/api/currencies/active')->assertOk()->assertJsonPath('currency.code', 'EUR');
        $this->patchJson('/api/currencies/'.$euroId, ['active' => false])->assertOk();
        $this->assertDatabaseHas('currencies', ['code' => 'USD', 'active' => true]);
        $this->assertSame(1, DB::table('currencies')->where('active', true)->count());
    }

    public function test_invalid_currency_activation_keeps_the_current_currency_active(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->postJson('/api/currencies', $this->euro(true))->assertCreated();
        $this->postJson('/api/currencies', $this->euro(true))->assertUnprocessable();
        $this->assertDatabaseHas('currencies', ['code' => 'EUR', 'active' => true]);
        $this->assertSame(1, DB::table('currencies')->where('active', true)->count());
    }

    public function test_migration_normalizes_multiple_active_currencies_preserving_the_current_public_choice(): void
    {
        DB::table('currencies')->insert($this->euro(true));
        $migration = require database_path('migrations/2026_12_09_055536_enforce_single_active_currency.php');
        $migration->up();
        $this->assertDatabaseHas('currencies', ['code' => 'USD', 'active' => true]);
        $this->assertDatabaseHas('currencies', ['code' => 'EUR', 'active' => false]);
        $this->assertSame(1, DB::table('currencies')->where('active', true)->count());
    }

    private function euro(bool $active): array
    {
        return ['name' => 'Euro', 'code' => 'EUR', 'symbol' => '€', 'type' => 'Fiat', 'active' => $active];
    }
}
