<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class SubscriptionManagementSettingsTest extends TestCase
{
    use DatabaseMigrations;

    private function subscription(User $owner): int
    {
        return DB::table('subscriptions')->insertGetId([
            'user_id' => $owner->id, 'item_key' => 'packages:starter', 'name' => 'Starter',
            'source_item' => '{}', 'components' => '[]', 'duration_value' => 1, 'duration_unit' => 'month',
            'total' => 100, 'status' => 'pending', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function settings(): array
    {
        return ['subscription_status' => 'Enabled', 'active_plan' => 'Customer Plan', 'renewal_date' => '2027-02-09',
            'pricing_widget_status' => 'Published', 'website_integration' => 'https://example.test'];
    }

    public function test_owner_saves_and_reloads_all_five_management_settings(): void
    {
        $owner = User::factory()->create();
        $id = $this->subscription($owner);
        $this->actingAs($owner, 'sanctum');
        $this->putJson('/api/subscriptions/'.$id.'/management-settings', $this->settings())
            ->assertOk()->assertJsonPath('subscription.management_settings', $this->settings());
        $this->getJson('/api/subscriptions/'.$id)->assertOk()
            ->assertJsonPath('subscription.management_settings', $this->settings());
        $this->assertSame($this->settings(), json_decode(DB::table('subscriptions')->where('id', $id)->value('management_settings'), true));
        $this->assertDatabaseHas('subscriptions', ['id' => $id, 'name' => 'Starter', 'status' => 'pending', 'total' => 100, 'expires_at' => null]);
    }

    public function test_rejects_guests_and_other_customers_but_allows_subscription_administrators(): void
    {
        $owner = User::factory()->create();
        $id = $this->subscription($owner);
        $path = '/api/subscriptions/'.$id.'/management-settings';
        $this->putJson($path, $this->settings())->assertUnauthorized();
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->putJson($path, $this->settings())->assertNotFound();
        $this->assertDatabaseHas('subscriptions', ['id' => $id, 'management_settings' => null]);
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->putJson($path, $this->settings())->assertOk();
    }

    public function test_invalid_fields_do_not_save_and_fields_can_be_cleared(): void
    {
        $owner = User::factory()->create();
        $id = $this->subscription($owner);
        $this->actingAs($owner, 'sanctum');
        $this->putJson('/api/subscriptions/'.$id.'/management-settings', [
            'subscription_status' => str_repeat('x', 101), 'active_plan' => [], 'renewal_date' => 'invalid',
            'pricing_widget_status' => str_repeat('x', 101), 'website_integration' => str_repeat('x', 2001),
        ])->assertUnprocessable()->assertJsonValidationErrors(array_keys($this->settings()));
        $this->assertDatabaseHas('subscriptions', ['id' => $id, 'management_settings' => null]);
        $empty = array_fill_keys(array_keys($this->settings()), null);
        $this->putJson('/api/subscriptions/'.$id.'/management-settings', $empty)
            ->assertOk()->assertJsonPath('subscription.management_settings', $empty);
    }
}
