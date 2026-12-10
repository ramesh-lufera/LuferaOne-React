<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class SubscriptionTest extends TestCase
{
    use DatabaseMigrations;

    private function checkout(User $user, bool $submit = true): array
    {
        $categorySlug = (string) Str::uuid();
        $category = DB::table('categories')->insertGetId(['name' => 'Hosting', 'page_slug' => $categorySlug, 'type' => 'package', 'inclusions' => '[]', 'exclusions' => '[]', 'requires_login' => false]);
        $slug = 'hosting-'.Str::lower(Str::random(8));
        DB::table('packages')->insert([
            'category_id' => $category, 'module' => 'Sales', 'name' => 'Hosting', 'page_slug' => $slug,
            'title' => 'Hosting', 'subtitle' => 'Hosting', 'description' => 'Hosting', 'short_description' => 'Hosting',
            'package_image_path' => 'package.png', 'breadcrumb_image_path' => 'banner.png',
            'inclusions' => '[]', 'exclusions' => '[]', 'addons' => '[]',
            'durations' => json_encode([['value' => 1, 'unit' => 'month', 'price' => '100.00'], ['value' => 1, 'unit' => 'year', 'price' => '1000.00']]),
        ]);
        $payload = ['request_key' => (string) Str::uuid(), 'payment_method' => 'Bank Transfer',
            'items' => [['kind' => 'packages', 'filename' => $slug, 'selected' => 0, 'addonIds' => []]],
            'billing' => ['name' => 'Customer', 'business_name' => 'Example Business', 'email' => 'customer@example.com', 'phone' => '9876543210', 'address' => 'Main Street', 'city' => 'Chennai', 'postal_code' => '600001', 'country' => 'India']];
        $this->actingAs($user, 'sanctum');
        if ($submit) {
            $this->postJson('/api/checkout', $payload)->assertCreated();
        }

        return ['id' => DB::table('subscriptions')->orderByDesc('id')->value('id'), 'payload' => $payload, 'category_slug' => $categorySlug];
    }

    public function test_category_manage_lists_only_its_saved_package_checkouts_for_the_owner(): void
    {
        $owner = User::factory()->create(['role' => 'admin']);
        $checkout = $this->checkout($owner, false);
        $path = '/api/categories/'.$checkout['category_slug'].'?include=purchased_packages';
        $this->postJson('/api/checkout/draft', ['items' => $checkout['payload']['items']])->assertOk();
        $this->getJson($path)->assertOk()->assertJsonCount(0, 'category.purchased_packages');

        $this->postJson('/api/checkout', $checkout['payload'])->assertCreated();
        $id = DB::table('subscriptions')->value('id');
        $this->assertDatabaseHas('checkout_requests', ['status' => 'unpaid']);
        $this->assertDatabaseCount('payments', 0);

        $this->getJson($path)->assertOk()->assertJsonCount(1, 'category.purchased_packages')
            ->assertJsonPath('category.purchased_packages.0.id', $id)
            ->assertJsonMissingPath('category.purchased_packages.0.business_name')
            ->assertJsonPath('category.company_full_name', null);
        DB::table('companies')->insert([
            'profile_key' => 'shared', 'full_name' => 'Lufera Infotech Pvt. Ltd. (OPC)', 'email' => 'company@example.com',
            'phone_country_code' => '+91', 'phone_number' => '9876543210', 'country' => 'India', 'state' => 'Tamil Nadu',
            'city' => 'Chennai', 'zip_code' => '600001', 'address' => 'Main Street', 'gstin' => '33AAAAA0000A1Z5',
        ]);
        $this->getJson($path)->assertOk()->assertJsonPath('category.company_full_name', 'Lufera Infotech Pvt. Ltd. (OPC)');
        DB::table('companies')->where('profile_key', 'shared')->update(['full_name' => 'Updated Company']);
        $this->getJson($path)->assertOk()->assertJsonPath('category.company_full_name', 'Updated Company');
        $other = $this->checkout($owner, false);
        $this->getJson('/api/categories/'.$other['category_slug'].'?include=purchased_packages')
            ->assertOk()->assertJsonCount(0, 'category.purchased_packages');

        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->getJson($path)->assertOk()->assertJsonCount(0, 'category.purchased_packages');
    }

    public function test_saved_checkout_is_pending_and_retries_do_not_duplicate(): void
    {
        $saved = $this->checkout(User::factory()->create());
        $this->postJson('/api/checkout', $saved['payload'])->assertOk();
        $this->assertDatabaseCount('subscriptions', 1);
        $this->getJson('/api/subscriptions?status=pending')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.status', 'pending')->assertJsonPath('data.0.business_name', 'Example Business')->assertJsonPath('data.0.can_resume', false);
        $this->getJson('/api/subscriptions?status=active')->assertOk()->assertJsonPath('total', 0);
        $this->getJson('/api/subscriptions/'.$saved['id'])->assertOk()->assertJsonPath('subscription.payment_status', 'unpaid')->assertJsonPath('subscription.status_label', 'Pending');
        $this->postJson('/api/subscriptions/'.$saved['id'].'/payment-invoice')->assertOk();
        $this->assertDatabaseHas('subscriptions', ['id' => $saved['id'], 'status' => 'pending']);
    }

    public function test_saving_renewal_checkout_extends_only_the_existing_subscription_once(): void
    {
        $this->travelTo(now('UTC')->setDate(2026, 12, 9)->startOfDay());
        $owner = User::factory()->create();
        $saved = $this->checkout($owner);
        $id = $saved['id'];
        $originalExpiry = '2026-12-31 00:00:00';
        DB::table('subscriptions')->where('id', $id)->update(['status' => 'active', 'expires_at' => $originalExpiry]);
        $selection = ['subscription_id' => $id, 'value' => 1, 'unit' => 'year'];

        $this->actingAs(User::factory()->create(), 'sanctum')->postJson('/api/checkout/quote', ['renewal' => $selection])->assertNotFound();
        $this->actingAs($owner, 'sanctum');
        $quote = $this->postJson('/api/checkout/quote', ['renewal' => $selection])
            ->assertOk()->assertJsonPath('quote.total', '1000.00')->assertJsonPath('renewal.expires_at', '2027-12-31');
        $this->postJson('/api/checkout/quote', ['renewal' => array_replace($selection, ['value' => 6])])->assertUnprocessable();
        $payload = [
            'renewal' => $selection, 'renewal_version' => $quote->json('renewal.version'), 'request_key' => (string) Str::uuid(),
            'billing' => $saved['payload']['billing'], 'payment_method' => 'Bank Transfer',
        ];
        $checkout = $this->postJson('/api/checkout', $payload)->assertCreated()
            ->assertJsonPath('checkout.status', 'unpaid')->assertJsonPath('checkout.renewal_applied', true)->json('checkout');
        $this->postJson('/api/checkout', $payload)->assertOk()->assertJsonPath('checkout.invoice_id', $checkout['invoice_id']);
        $this->postJson('/api/checkout', array_replace($payload, ['request_key' => (string) Str::uuid()]))->assertConflict();
        $this->assertDatabaseCount('subscriptions', 1);
        $this->assertDatabaseCount('payments', 0);
        $this->assertDatabaseHas('subscriptions', ['id' => $id, 'expires_at' => '2027-12-31 00:00:00', 'duration_unit' => 'year']);

        $payment = ['invoice_id' => $checkout['invoice_id'], 'request_id' => (string) Str::uuid(), 'amount' => '400.00',
            'payment_method' => 'Bank Transfer', 'remarks' => 'Renewal payment'];
        $this->postJson('/api/payments', $payment)->assertCreated();
        $this->assertDatabaseHas('subscriptions', ['id' => $id, 'expires_at' => '2027-12-31 00:00:00']);
        $payment = array_replace($payment, ['request_id' => (string) Str::uuid(), 'amount' => '600.00']);
        $this->postJson('/api/payments', $payment)->assertCreated()->assertJsonPath('subscription.id', $id)
            ->assertJsonPath('subscription.expires_at', '2027-12-31T00:00:00+00:00');
        $this->postJson('/api/payments', $payment)->assertOk();
        $this->postJson('/api/checkout', array_replace($payload, ['request_key' => (string) Str::uuid()]))->assertConflict();
        $this->assertDatabaseCount('subscriptions', 1);
        $this->assertDatabaseCount('payments', 2);
        $this->assertDatabaseHas('subscriptions', ['id' => $id, 'expires_at' => '2027-12-31 00:00:00', 'duration_unit' => 'year']);
        $this->assertDatabaseHas('checkout_requests', ['reference' => $checkout['reference'], 'renewal_subscription_id' => $id, 'status' => 'paid']);
    }

    public function test_cart_draft_stays_pending_until_valid_checkout_is_saved(): void
    {
        $saved = $this->checkout(User::factory()->create(), false);
        $this->postJson('/api/checkout/draft', ['items' => $saved['payload']['items']])->assertOk();
        $this->postJson('/api/checkout/draft', ['items' => $saved['payload']['items']])->assertOk();
        $id = DB::table('subscriptions')->value('id');
        $this->assertDatabaseCount('subscriptions', 1);
        $this->assertDatabaseCount('checkout_requests', 0);
        $this->getJson('/api/subscriptions?status=pending')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.can_resume', true);
        $this->getJson('/api/subscriptions?status=active')->assertOk()->assertJsonPath('total', 0);
        $this->getJson('/api/subscriptions/'.$id)->assertOk()->assertJsonPath('subscription.payment_status', 'not_submitted');
        $this->getJson('/api/subscriptions/'.$id.'/cart')->assertOk()->assertJsonPath('item.selected', 0);
        $this->postJson('/api/checkout', array_replace($saved['payload'], ['billing' => ['name' => 'Only a name']]))->assertUnprocessable();
        $this->assertDatabaseHas('subscriptions', ['id' => $id, 'status' => 'pending', 'checkout_request_id' => null]);
        $this->postJson('/api/checkout', $saved['payload'])->assertCreated();
        $this->assertDatabaseCount('subscriptions', 1);
        $this->getJson('/api/subscriptions?status=pending')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.can_resume', false);
        $this->getJson('/api/subscriptions?status=active')->assertOk()->assertJsonPath('total', 0);
    }

    public function test_resumed_draft_keeps_same_pending_plan_and_cannot_be_submitted_twice(): void
    {
        $saved = $this->checkout(User::factory()->create(), false);
        $this->postJson('/api/checkout/draft', ['items' => $saved['payload']['items']])->assertOk();
        $id = DB::table('subscriptions')->value('id');
        $payload = $saved['payload'];
        $payload['resume_subscription_id'] = $id;
        $payload['items'][0]['selected'] = 1;
        $this->postJson('/api/checkout', $payload)->assertCreated();
        $this->assertDatabaseHas('subscriptions', ['id' => $id, 'status' => 'pending', 'duration_unit' => 'year']);
        $this->getJson('/api/subscriptions/'.$id.'/cart')->assertUnprocessable();
        $payload['request_key'] = (string) Str::uuid();
        $this->postJson('/api/checkout', $payload)->assertUnprocessable();
        $this->assertDatabaseCount('checkout_requests', 1);
    }

    public function test_drafts_are_private_and_admin_cannot_activate_an_unsaved_checkout(): void
    {
        $owner = User::factory()->create();
        $saved = $this->checkout($owner, false);
        $this->postJson('/api/checkout/draft', ['items' => $saved['payload']['items']])->assertOk();
        $id = DB::table('subscriptions')->value('id');
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->getJson('/api/subscriptions?status=pending')->assertOk()->assertJsonPath('total', 0);
        $this->getJson('/api/subscriptions/'.$id)->assertNotFound();
        $this->getJson('/api/subscriptions/'.$id.'/cart')->assertNotFound();
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->getJson('/api/subscriptions?status=pending')->assertOk()->assertJsonPath('total', 1);
        $this->patchJson('/api/subscriptions/'.$id, ['action' => 'activate'])->assertUnprocessable();
        $this->actingAs($owner, 'sanctum');
        $this->patchJson('/api/subscriptions/'.$id, ['action' => 'cancel'])->assertOk()->assertJsonPath('subscription.stored_status', 'cancelled');
    }

    public function test_active_plan_dates_preferences_and_expiration(): void
    {
        $this->travelTo(now('UTC')->setDate(2026, 1, 31)->setTime(10, 0));
        $owner = User::factory()->create();
        $saved = $this->checkout($owner);
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->patchJson('/api/subscriptions/'.$saved['id'], ['action' => 'approve'])->assertOk();
        $this->actingAs($owner, 'sanctum');
        $this->getJson('/api/subscriptions/'.$saved['id'])->assertOk()->assertJsonPath('subscription.expires_at', '2026-02-28T10:00:00+00:00');
        $this->patchJson('/api/subscriptions/'.$saved['id'], ['action' => 'auto_renewal', 'auto_renewal' => true])->assertOk();
        $this->patchJson('/api/subscriptions/'.$saved['id'], ['action' => 'deactivate'])->assertForbidden();
        $this->travelTo(now('UTC')->setDate(2026, 3, 1));
        $this->getJson('/api/subscriptions?status=active')->assertOk()->assertJsonPath('total', 0);
        $this->getJson('/api/subscriptions?status=inactive')->assertOk()->assertJsonPath('total', 1);
    }

    public function test_existing_completed_checkouts_are_migrated_to_active_plans(): void
    {
        $saved = $this->checkout(User::factory()->create());
        DB::table('subscriptions')->where('id', $saved['id'])->update(['status' => 'pending', 'starts_at' => null, 'expires_at' => null]);
        $migration = require database_path('migrations/2026_12_02_064906_allow_subscription_cart_drafts.php');
        $migration->up();
        $this->assertDatabaseHas('subscriptions', ['id' => $saved['id'], 'status' => 'active']);
    }

    public function test_removing_cart_item_deletes_its_pending_plan_only_and_is_repeatable(): void
    {
        $owner = User::factory()->create();
        $saved = $this->checkout($owner);
        $item = $saved['payload']['items'][0];
        $this->postJson('/api/checkout/draft', ['items' => [$item]])->assertOk();
        $draftId = DB::table('subscriptions')->whereNull('checkout_request_id')->where('status', 'pending')->value('id');
        $payload = ['kind' => $item['kind'], 'filename' => $item['filename']];
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->postJson('/api/checkout/remove', $payload)->assertOk();
        $this->assertDatabaseHas('subscriptions', ['id' => $draftId]);
        $this->actingAs($owner, 'sanctum');
        $this->postJson('/api/checkout/remove', $payload)->assertOk();
        $this->postJson('/api/checkout/remove', $payload)->assertOk();
        $this->assertDatabaseMissing('subscriptions', ['id' => $draftId]);
        $this->assertDatabaseHas('subscriptions', ['id' => $saved['id'], 'status' => 'pending']);
        $this->getJson('/api/subscriptions?status=pending')->assertOk()->assertJsonPath('total', 1);
        $this->postJson('/api/checkout/remove', $payload + ['subscription_id' => $saved['id']])->assertOk();
        $this->assertDatabaseHas('subscriptions', ['id' => $saved['id'], 'status' => 'pending']);
    }

    public function test_removing_resumed_plan_removes_the_selected_pending_record(): void
    {
        $saved = $this->checkout(User::factory()->create(), false);
        $item = $saved['payload']['items'][0];
        $this->postJson('/api/checkout/draft', ['items' => [$item]])->assertOk();
        $id = DB::table('subscriptions')->value('id');
        $this->postJson('/api/checkout/remove', ['kind' => $item['kind'], 'filename' => $item['filename'], 'subscription_id' => $id])->assertOk();
        $this->getJson('/api/subscriptions/'.$id)->assertNotFound();
        $this->assertDatabaseCount('subscriptions', 0);
    }

    public function test_support_request_validates_and_uses_authenticated_contact_details(): void
    {
        $owner = User::factory()->create();
        $saved = $this->checkout($owner, false);
        $this->postJson('/api/checkout/draft', ['items' => $saved['payload']['items']])->assertOk();
        $id = DB::table('subscriptions')->value('id');
        $this->postJson('/api/subscriptions/'.$id.'/support', ['subject' => '', 'message' => ''])->assertUnprocessable()->assertJsonValidationErrors(['subject', 'message']);
        $this->postJson('/api/subscriptions/'.$id.'/support', ['subject' => 'Checkout help', 'message' => 'Please help me complete this order.', 'email' => 'spoof@example.com'])->assertCreated()->assertJsonPath('reference', 'SUP-000001');
        $this->assertDatabaseHas('subscription_support_requests', ['subscription_id' => $id, 'user_id' => $owner->id, 'email' => $owner->email, 'status' => 'open']);
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->postJson('/api/subscriptions/'.$id.'/support', ['subject' => 'Private', 'message' => 'Test'])->assertNotFound();
        $this->assertDatabaseCount('subscription_support_requests', 1);
    }

    public function test_admin_approval_and_rejection_update_status_and_preserve_plan_dates(): void
    {
        $owner = User::factory()->create();
        $saved = $this->checkout($owner);
        $id = $saved['id'];
        $before = DB::table('subscriptions')->find($id);
        $this->patchJson('/api/subscriptions/'.$id, ['action' => 'approve'])->assertForbidden();
        $this->patchJson('/api/subscriptions/'.$id, ['action' => 'reject'])->assertForbidden();
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin, 'sanctum');
        $this->patchJson('/api/subscriptions/'.$id, ['action' => 'approve'])->assertOk()->assertJsonPath('subscription.approval_status', 'approved')->assertJsonPath('subscription.status_label', 'Approved')->assertJsonPath('subscription.status', 'active')->assertJsonPath('subscription.reviewed_by', $admin->id);
        $this->patchJson('/api/subscriptions/'.$id, ['action' => 'reject'])->assertOk()->assertJsonPath('subscription.status_label', 'Rejected')->assertJsonPath('subscription.status', 'inactive')->assertJsonPath('subscription.auto_renewal', false);
        $this->getJson('/api/subscriptions?status=active')->assertOk()->assertJsonPath('total', 0);
        $this->getJson('/api/subscriptions?status=inactive')->assertOk()->assertJsonPath('total', 1);
        $this->patchJson('/api/subscriptions/'.$id, ['action' => 'approve'])->assertOk();
        $this->getJson('/api/subscriptions?status=active')->assertOk()->assertJsonPath('total', 1);
        $after = DB::table('subscriptions')->find($id);
        $this->assertSame($before->starts_at, $after->starts_at);
        $this->assertSame($before->expires_at, $after->expires_at);
        $this->assertDatabaseCount('payments', 0);
        $this->travelTo(now()->addMonths(2));
        $this->patchJson('/api/subscriptions/'.$id, ['action' => 'approve'])->assertUnprocessable();
    }

    public function test_incomplete_checkout_cannot_be_approved_or_rejected(): void
    {
        $saved = $this->checkout(User::factory()->create(), false);
        $this->postJson('/api/checkout/draft', ['items' => $saved['payload']['items']])->assertOk();
        $id = DB::table('subscriptions')->value('id');
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->patchJson('/api/subscriptions/'.$id, ['action' => 'approve'])->assertUnprocessable();
        $this->patchJson('/api/subscriptions/'.$id, ['action' => 'reject'])->assertUnprocessable();
        $this->assertDatabaseHas('subscriptions', ['id' => $id, 'status' => 'pending', 'approval_status' => 'pending']);
    }

    public function test_super_admin_and_roles_with_subscription_permission_can_review_orders(): void
    {
        $saved = $this->checkout(User::factory()->create());
        $id = $saved['id'];
        $this->actingAs(User::factory()->create(['role' => 'super_admin']), 'sanctum');
        $this->getJson('/api/subscriptions/'.$id)->assertOk()->assertJsonPath('subscription.can_manage', true);
        $this->patchJson('/api/subscriptions/'.$id, ['action' => 'approve'])->assertOk()->assertJsonPath('subscription.status_label', 'Approved');
        DB::table('roles')->insert(['name' => 'subscription_manager', 'modules' => json_encode(['subscriptions']), 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->actingAs(User::factory()->create(['role' => 'subscription_manager']), 'sanctum');
        $this->getJson('/api/subscriptions/'.$id)->assertOk()->assertJsonPath('subscription.can_manage', true);
        $this->patchJson('/api/subscriptions/'.$id, ['action' => 'reject'])->assertOk()->assertJsonPath('subscription.status_label', 'Rejected');
        DB::table('roles')->where('name', 'subscription_manager')->update(['modules' => '[]']);
        $this->getJson('/api/subscriptions/'.$id)->assertNotFound();
        $this->patchJson('/api/subscriptions/'.$id, ['action' => 'approve'])->assertNotFound();
    }
}
