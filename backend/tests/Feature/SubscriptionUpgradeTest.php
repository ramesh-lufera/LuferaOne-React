<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\User;
use App\Services\SignupEmail;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class SubscriptionUpgradeTest extends TestCase
{
    use DatabaseMigrations;

    private User $owner;

    private int $subscription;

    private int $category;

    private int $tax;

    private int $higher;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2026, 1, 1)->startOfDay());
        $this->owner = User::factory()->create();
        $this->category = DB::table('categories')->insertGetId(['name' => 'Sheets', 'page_slug' => 'sheets', 'type' => 'package', 'inclusions' => '[]', 'exclusions' => '[]', 'requires_login' => false]);
        $this->tax = DB::table('taxes')->insertGetId(['name' => 'GST', 'rate' => 18, 'type' => 'exclusive']);
        $this->plan('Growth', 100);
        $this->higher = $this->plan('Business', 200);
        $this->actingAs($this->owner, 'sanctum');
        $this->postJson('/api/checkout', ['request_key' => (string) Str::uuid(), 'payment_method' => 'Bank Transfer',
            'items' => [['kind' => 'packages', 'filename' => 'growth', 'selected' => 0]],
            'billing' => ['name' => 'Customer', 'business_name' => 'Company', 'email' => $this->owner->email, 'phone' => '9876543210', 'address' => 'Main Street', 'city' => 'Chennai', 'postal_code' => '600001', 'country' => 'India'],
        ])->assertCreated();
        $this->subscription = DB::table('subscriptions')->value('id');
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->patchJson('/api/subscriptions/'.$this->subscription, ['action' => 'approve'])->assertOk();
        $this->actingAs($this->owner, 'sanctum');
        $invoice = $this->postJson('/api/subscriptions/'.$this->subscription.'/payment-invoice')->assertOk()->json('subscription.invoice_id');
        $this->pay($invoice, '118.00');
        $this->travelTo(now('UTC')->setDate(2026, 1, 16)->startOfDay());
    }

    private function plan(string $name, int $price, ?int $category = null, int $duration = 30): int
    {
        return DB::table('packages')->insertGetId([
            'category_id' => $category ?? $this->category, 'module' => 'Sales', 'name' => $name, 'page_slug' => strtolower($name),
            'title' => $name, 'subtitle' => $name, 'description' => $name, 'short_description' => $name,
            'package_image_path' => 'plan.png', 'breadcrumb_image_path' => 'banner.png', 'inclusions' => '["Unlimited sheets","Advanced CRM"]', 'exclusions' => '[]', 'addons' => '[]',
            'tax_id' => $this->tax, 'durations' => json_encode([['value' => $duration, 'unit' => 'day', 'price' => $price]]),
        ]);
    }

    private function pay(int $invoice, string $amount): void
    {
        $this->postJson('/api/payments', ['invoice_id' => $invoice, 'request_id' => (string) Str::uuid(), 'payment_method' => 'Bank Transfer', 'amount' => $amount, 'remarks' => 'Transfer received'])->assertCreated();
    }

    private function anotherSubscription(?User $owner = null): int
    {
        $owner ??= $this->owner;
        $original = DB::table('subscriptions')->find($this->subscription);
        $checkout = DB::table('checkout_requests')->find($original->checkout_request_id);
        $this->actingAs($owner, 'sanctum');
        $this->postJson('/api/checkout', [
            'request_key' => (string) Str::uuid(), 'payment_method' => 'Bank Transfer',
            'items' => [json_decode($original->source_item, true)], 'billing' => json_decode($checkout->billing, true),
        ])->assertCreated();
        $id = DB::table('subscriptions')->orderByDesc('id')->value('id');
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->patchJson('/api/subscriptions/'.$id, ['action' => 'approve'])->assertOk();
        $this->actingAs($owner, 'sanctum');

        return $id;
    }

    public function test_pending_upgrades_are_scoped_to_the_exact_subscription_even_for_the_same_owner_and_plan(): void
    {
        $second = $this->anotherSubscription();
        $otherOwner = User::factory()->create();
        $third = $this->anotherSubscription($otherOwner);
        $this->actingAs($this->owner, 'sanctum');
        $firstUpgrade = $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade', ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json('subscription_id');
        $this->getJson('/api/subscriptions/'.$this->subscription.'/upgrade')->assertOk()->assertJsonPath('pending_upgrade.id', $firstUpgrade)->assertJsonPath('pending_upgrade.from_subscription_id', $this->subscription);
        $this->getJson('/api/subscriptions/'.$second.'/upgrade')->assertOk()->assertJsonPath('pending_upgrade', null)->assertJsonCount(1, 'plans');
        $secondUpgrade = $this->postJson('/api/subscriptions/'.$second.'/upgrade', ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json('subscription_id');
        $this->assertNotSame($firstUpgrade, $secondUpgrade);
        $this->getJson('/api/subscriptions/'.$second.'/upgrade')->assertOk()->assertJsonPath('pending_upgrade.id', $secondUpgrade);
        $this->getJson('/api/subscriptions/'.$this->subscription.'/upgrade')->assertOk()->assertJsonPath('pending_upgrade.id', $firstUpgrade);
        $this->getJson('/api/subscriptions/'.$third.'/upgrade')->assertNotFound();
        $this->actingAs($otherOwner, 'sanctum');
        $this->getJson('/api/subscriptions/'.$third.'/upgrade')->assertOk()->assertJsonPath('pending_upgrade', null);
    }

    public function test_pending_upgrade_keeps_its_saved_credit_and_prices_and_displays_remaining_payment(): void
    {
        $url = '/api/subscriptions/'.$this->subscription.'/upgrade';
        $upgrade = $this->postJson($url, ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json();
        $this->travelTo(now()->addDays(3));
        DB::table('packages')->where('id', $this->higher)->update(['durations' => json_encode([['value' => 30, 'unit' => 'day', 'price' => 300]])]);
        $this->pay($upgrade['invoice_id'], '10.00');
        $this->getJson($url)->assertOk()->assertJsonPath('plans.0.total_cents', 23600)->assertJsonPath('plans.0.price_cents', 20000)
            ->assertJsonPath('plans.0.tax_cents', 3600)->assertJsonPath('plans.0.credit_cents', 5900)
            ->assertJsonPath('plans.0.amount_due_cents', 16700)->assertJsonPath('unused_days', 15);
    }

    public function test_unpaid_upgrade_can_be_cancelled_and_replaced_without_changing_the_current_plan(): void
    {
        $url = '/api/subscriptions/'.$this->subscription.'/upgrade';
        $payload = ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()];
        $upgrade = $this->postJson($url, $payload)->assertOk()->json();
        $this->getJson($url)->assertOk()->assertJsonPath('pending_upgrade.can_cancel', true);
        $this->patchJson('/api/subscriptions/'.$upgrade['subscription_id'], ['action' => 'cancel'])->assertOk();
        $this->assertDatabaseHas('subscriptions', ['id' => $upgrade['subscription_id'], 'status' => 'cancelled']);
        $this->assertDatabaseHas('subscriptions', ['id' => $this->subscription, 'status' => 'active']);
        $this->getJson($url)->assertOk()->assertJsonPath('pending_upgrade', null)->assertJsonCount(1, 'plans');
        $this->postJson('/api/payments', ['invoice_id' => $upgrade['invoice_id'], 'request_id' => (string) Str::uuid(), 'payment_method' => 'Bank Transfer', 'amount' => '1.00', 'remarks' => 'Old invoice'])->assertUnprocessable();
        $this->postJson($url, $payload)->assertConflict();
        $replacement = $this->postJson($url, ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json('subscription_id');
        $this->assertNotSame($upgrade['subscription_id'], $replacement);
        $this->getJson($url)->assertOk()->assertJsonPath('pending_upgrade.id', $replacement);
    }

    public function test_upgrade_with_recorded_payments_cannot_be_cancelled_or_silently_replaced(): void
    {
        $url = '/api/subscriptions/'.$this->subscription.'/upgrade';
        $upgrade = $this->postJson($url, ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json();
        $this->pay($upgrade['invoice_id'], '10.00');
        $this->getJson($url)->assertOk()->assertJsonPath('pending_upgrade.can_cancel', false)->assertJsonPath('pending_upgrade.paid_cents', 1000);
        $this->patchJson('/api/subscriptions/'.$upgrade['subscription_id'], ['action' => 'cancel'])->assertUnprocessable();
        $this->postJson($url, ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertConflict();
        $this->assertDatabaseHas('subscriptions', ['id' => $this->subscription, 'status' => 'inactive']);
        $this->assertDatabaseHas('subscriptions', ['id' => $upgrade['subscription_id'], 'status' => 'pending']);
    }

    public function test_only_higher_same_category_and_period_plans_are_offered_with_prorated_purchase_credit(): void
    {
        $this->plan('Basic', 80);
        $this->plan('Equal', 100);
        $this->plan('Annual', 1000, duration: 365);
        $other = DB::table('categories')->insertGetId(['name' => 'Other', 'page_slug' => 'other', 'type' => 'package', 'inclusions' => '[]', 'exclusions' => '[]', 'requires_login' => false]);
        $this->plan('Unrelated', 500, $other);
        $this->getJson('/api/subscriptions/'.$this->subscription.'/upgrade')->assertOk()->assertJsonCount(1, 'plans')
            ->assertJsonPath('plans.0.id', $this->higher)->assertJsonPath('plans.0.total_cents', 23600)
            ->assertJsonPath('plans.0.credit_cents', 5900)->assertJsonPath('plans.0.amount_due_cents', 17700)->assertJsonPath('unused_days', 15);
        DB::table('payments')->delete();
        $this->getJson('/api/subscriptions/'.$this->subscription.'/upgrade')->assertOk()->assertJsonPath('plans.0.credit_cents', 0);
    }

    public function test_upgrade_is_idempotent_and_final_payment_moves_old_and_new_plans_to_the_correct_sections(): void
    {
        $payload = ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid(), 'credit_cents' => 999999];
        $url = '/api/subscriptions/'.$this->subscription.'/upgrade';
        $upgrade = $this->postJson($url, $payload)->assertOk()->json();
        $this->postJson($url, $payload)->assertOk()->assertJsonPath('subscription_id', $upgrade['subscription_id']);
        $this->assertDatabaseCount('subscription_upgrades', 1);
        $this->assertDatabaseCount('subscriptions', 2);
        $this->assertDatabaseHas('subscriptions', ['id' => $this->subscription, 'status' => 'inactive']);
        $this->assertDatabaseHas('subscriptions', ['id' => $upgrade['subscription_id'], 'status' => 'pending', 'total' => 177]);
        $this->assertDatabaseHas('invoices', ['id' => $upgrade['invoice_id'], 'total_cents' => 17700]);
        $this->getJson($url)->assertOk()->assertJsonPath('pending_upgrade.id', $upgrade['subscription_id']);
        $this->postJson($url, ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertConflict();
        $admin = User::factory()->create(['role' => 'admin']);
        $this->pay($upgrade['invoice_id'], '100.00');
        $this->assertDatabaseHas('subscriptions', ['id' => $this->subscription, 'status' => 'inactive']);
        $this->assertDatabaseHas('subscriptions', ['id' => $upgrade['subscription_id'], 'status' => 'pending']);
        $this->travelTo(now()->addDays(2));
        $payload = ['invoice_id' => $upgrade['invoice_id'], 'request_id' => (string) Str::uuid(), 'payment_method' => 'Bank Transfer', 'amount' => '77.00', 'remarks' => 'Final upgrade payment'];
        $this->postJson('/api/payments', $payload)->assertCreated()->assertJsonPath('subscription.status', 'active');
        $this->getJson('/api/subscriptions?status=active')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $upgrade['subscription_id']);
        $this->getJson('/api/subscriptions?status=inactive')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $this->subscription);
        $this->getJson('/api/subscriptions?status=pending')->assertOk()->assertJsonPath('total', 0);
        $new = DB::table('subscriptions')->find($upgrade['subscription_id']);
        $this->assertSame(now('UTC')->format('Y-m-d H:i:s'), $new->starts_at);
        $this->postJson('/api/payments', $payload)->assertOk()->assertJsonPath('subscription.status', 'active');
        $this->assertSame($new->starts_at, DB::table('subscriptions')->find($upgrade['subscription_id'])->starts_at);
        $this->actingAs($admin, 'sanctum');
        $this->patchJson('/api/subscriptions/'.$upgrade['subscription_id'], ['action' => 'approve'])->assertOk()->assertJsonPath('subscription.status', 'active');
        $this->assertDatabaseHas('subscriptions', ['id' => $this->subscription, 'status' => 'inactive', 'auto_renewal' => false]);
        $this->patchJson('/api/subscriptions/'.$upgrade['subscription_id'], ['action' => 'approve'])->assertOk();
        $this->assertDatabaseCount('subscription_upgrades', 1);
    }

    public function test_regular_plan_payment_keeps_the_new_purchase_pending(): void
    {
        $original = DB::table('subscriptions')->find($this->subscription);
        $checkout = DB::table('checkout_requests')->find($original->checkout_request_id);
        $this->postJson('/api/checkout', [
            'request_key' => (string) Str::uuid(), 'payment_method' => 'Bank Transfer',
            'items' => [json_decode($original->source_item, true)], 'billing' => json_decode($checkout->billing, true),
        ])->assertCreated();
        $id = DB::table('subscriptions')->orderByDesc('id')->value('id');
        $invoice = $this->postJson('/api/subscriptions/'.$id.'/payment-invoice')->assertOk()->json('subscription.invoice_id');
        $this->pay($invoice, '118.00');
        $this->assertDatabaseHas('subscriptions', ['id' => $id, 'status' => 'pending']);
        $this->assertDatabaseHas('subscriptions', ['id' => $this->subscription, 'status' => 'active']);
    }

    public function test_fully_credited_upgrades_switch_plans_without_a_zero_amount_payment(): void
    {
        DB::table('subscriptions')->where('id', $this->subscription)->update(['total' => 500, 'starts_at' => now()->subDay(), 'expires_at' => now()->addDays(29)]);
        DB::table('payments')->update(['amount_cents' => 50000]);
        $upgrade = $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade', ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json();
        $this->assertDatabaseHas('invoices', ['id' => $upgrade['invoice_id'], 'total_cents' => 0]);
        $this->assertDatabaseHas('subscriptions', ['id' => $this->subscription, 'status' => 'inactive']);
        $this->assertDatabaseHas('subscriptions', ['id' => $upgrade['subscription_id'], 'status' => 'active']);
        $this->assertDatabaseCount('payments', 1);
    }

    public function test_product_upgrades_use_the_product_category_and_period(): void
    {
        $base = [
            'category_id' => $this->category, 'name' => 'Product Basic', 'page_slug' => 'product-basic',
            'title' => 'Product', 'subtitle' => 'Product', 'description' => 'Product', 'short_description' => 'Product',
            'product_image_path' => 'plan.png', 'breadcrumb_image_path' => 'banner.png', 'price' => 100, 'preview_price' => 100,
            'duration_value' => 30, 'duration_unit' => 'day', 'tags' => '', 'tax_id' => $this->tax, 'inclusions' => '["Feature"]', 'exclusions' => '[]',
        ];
        DB::table('products')->insert($base);
        $target = DB::table('products')->insertGetId(array_replace($base, ['name' => 'Product Pro', 'page_slug' => 'product-pro', 'price' => 200]));
        DB::table('products')->insert(array_replace($base, ['name' => 'Product Low', 'page_slug' => 'product-low', 'price' => 50]));
        DB::table('subscriptions')->where('id', $this->subscription)->update(['source_item' => json_encode(['kind' => 'products', 'filename' => 'product-basic', 'selected' => 0])]);
        $this->getJson('/api/subscriptions/'.$this->subscription.'/upgrade')->assertOk()->assertJsonCount(1, 'plans')->assertJsonPath('plans.0.id', $target);
        $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade', ['target_plan_id' => $target, 'request_key' => (string) Str::uuid()])->assertOk();
        $this->assertDatabaseHas('subscriptions', ['item_key' => 'products:product-pro', 'status' => 'pending']);
    }

    public function test_credit_is_based_on_recorded_funding_and_actual_unused_calendar_days(): void
    {
        DB::table('payments')->update(['amount_cents' => 5900]);
        $url = '/api/subscriptions/'.$this->subscription.'/upgrade';
        $this->getJson($url)->assertOk()->assertJsonPath('plans.0.credit_cents', 2950);
        $this->travelTo(now('UTC')->setDate(2026, 1, 30)->startOfDay());
        $this->getJson($url)->assertOk()->assertJsonPath('unused_days', 1)->assertJsonPath('plans.0.credit_cents', 197);
    }

    public function test_invalid_targets_and_unauthorized_or_expired_subscriptions_cannot_be_upgraded(): void
    {
        $lower = $this->plan('Basic', 50);
        $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade', ['target_plan_id' => $lower, 'request_key' => (string) Str::uuid()])->assertUnprocessable();
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->getJson('/api/subscriptions/'.$this->subscription.'/upgrade')->assertNotFound();
        $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade', ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertNotFound();
        $this->actingAs($this->owner, 'sanctum');
        $this->travelTo(now()->addMonths(2));
        $this->getJson('/api/subscriptions/'.$this->subscription.'/upgrade')->assertUnprocessable();
        $this->assertDatabaseCount('subscription_upgrades', 0);
    }

    public function test_upgrade_sends_a_branded_confirmation_to_the_owner_once_with_saved_order_totals(): void
    {
        Storage::fake('local');
        $logo = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOuUAAAAASUVORK5CYII=');
        Storage::disk('local')->put('companies/logo.png', $logo);
        Company::factory()->create(['full_name' => 'Example Company', 'logo_path' => 'companies/logo.png']);
        DB::table('theme_color_settings')->updateOrInsert(['id' => 1], ['palette_id' => 'custom', 'color' => '#198b8b', 'focus' => '#e0eeee', 'text' => '#ffffff']);
        DB::table('currencies')->update(['active' => false]);
        DB::table('currencies')->insert(['name' => 'Euro', 'code' => 'EUR', 'symbol' => '€', 'type' => 'Fiat', 'active' => true]);
        config(['cors.allowed_origins' => ['https://app.example.test']]);
        $checkoutId = DB::table('subscriptions')->where('id', $this->subscription)->value('checkout_request_id');
        $billing = json_decode(DB::table('checkout_requests')->where('id', $checkoutId)->value('billing'), true);
        $billing['email'] = 'billing@example.test';
        DB::table('checkout_requests')->where('id', $checkoutId)->update(['billing' => json_encode($billing)]);
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $url = '/api/subscriptions/'.$this->subscription.'/upgrade';
        $payload = ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()];
        $result = $this->withHeader('Origin', 'https://untrusted.example.test')->postJson($url, $payload)->assertOk()
            ->assertJsonPath('confirmation_email.status', 'sent')->json();
        $this->postJson($url, $payload)->assertOk()->assertJsonPath('confirmation_email.status', 'sent');
        $this->postJson('/api/subscriptions/'.$result['subscription_id'].'/upgrade-confirmation')->assertOk()->assertJsonPath('confirmation_email.status', 'sent');
        $messages = Mail::mailer()->getSymfonyTransport()->messages();
        $this->assertCount(1, $messages);
        $message = $messages->first()->getOriginalMessage();
        $this->assertSame($this->owner->email, $message->getTo()[0]->getAddress());
        $this->assertStringContainsString('Upgrade Confirmation', $message->getSubject());
        $html = $message->getHtmlBody();
        foreach (['Business', 'Growth', '30 days', '€200.00', '€36.00', '€236.00', '€59.00', '€177.00', '15 unused days', 'View My Orders', 'Awaiting payment'] as $text) {
            $this->assertStringContainsString($text, $html);
        }
        $this->assertStringContainsString('src="cid:', $html);
        $this->assertStringContainsString('alt="Example Company"', $html);
        $this->assertStringContainsString('background-color:#198b8b', $html);
        $this->assertStringContainsString('href="https://app.example.test/subscriptions/order-summary?id='.$result['subscription_id'].'"', $html);
        $this->assertStringNotContainsString('untrusted.example.test', $html);
        $this->assertStringContainsString('Plan: Business', $message->getTextBody());
        $this->assertNotNull(DB::table('subscription_upgrades')->value('confirmation_email_sent_at'));
    }

    public function test_email_failure_does_not_rollback_upgrade_and_can_be_retried_without_another_order(): void
    {
        $mailer = Mail::mailer('array');
        $this->partialMock(SignupEmail::class, function ($mock) use ($mailer): void {
            $mock->shouldReceive('signupMailer')->once()->andThrow(new \RuntimeException('SMTP private credentials'));
            $mock->shouldReceive('signupMailer')->once()->andReturn($mailer);
        });
        $result = $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade', ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])
            ->assertOk()->assertJsonPath('confirmation_email.status', 'failed')->json();
        $this->assertStringNotContainsString('SMTP private credentials', json_encode($result));
        $this->assertDatabaseCount('subscription_upgrades', 1);
        $this->assertDatabaseHas('subscriptions', ['id' => $result['subscription_id'], 'status' => 'pending']);
        $this->assertNull(DB::table('subscription_upgrades')->value('confirmation_email_sent_at'));
        $this->postJson('/api/subscriptions/'.$result['subscription_id'].'/upgrade-confirmation')->assertOk()->assertJsonPath('confirmation_email.status', 'sent');
        $this->assertCount(1, $mailer->getSymfonyTransport()->messages());
        $this->assertDatabaseCount('subscription_upgrades', 1);
    }

    public function test_confirmation_retry_is_private_and_does_not_accept_a_regular_subscription(): void
    {
        $result = $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade', ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json();
        $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade-confirmation')->assertNotFound();
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->postJson('/api/subscriptions/'.$result['subscription_id'].'/upgrade-confirmation')->assertNotFound();
        $this->assertCount(1, Mail::mailer()->getSymfonyTransport()->messages());
    }

    public function test_saving_an_upgrade_immediately_moves_only_the_previous_plan_to_inactive(): void
    {
        $unrelated = $this->anotherSubscription();
        DB::table('subscriptions')->where('id', $this->subscription)->update(['auto_renewal' => true]);
        $result = $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade', ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json();
        $this->assertDatabaseHas('subscriptions', ['id' => $this->subscription, 'status' => 'inactive', 'auto_renewal' => false]);
        $this->assertDatabaseHas('subscriptions', ['id' => $result['subscription_id'], 'status' => 'pending']);
        $this->assertDatabaseHas('subscriptions', ['id' => $unrelated, 'status' => 'active']);
        $this->getJson('/api/subscriptions?status=inactive')->assertOk()->assertJsonPath('data.0.id', $this->subscription);
        $this->getJson('/api/subscriptions/'.$this->subscription.'/upgrade')->assertOk()->assertJsonPath('pending_upgrade.id', $result['subscription_id']);
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        foreach (['approve', 'activate'] as $action) {
            $this->patchJson('/api/subscriptions/'.$this->subscription, ['action' => $action])->assertUnprocessable();
        }
        $this->assertDatabaseHas('subscriptions', ['id' => $this->subscription, 'status' => 'inactive']);
    }

    public function test_cancelling_an_unpaid_upgrade_does_not_restore_an_expired_previous_plan(): void
    {
        $result = $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade', ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json();
        $this->travelTo(now()->addDays(60));
        $this->patchJson('/api/subscriptions/'.$result['subscription_id'], ['action' => 'cancel'])->assertOk();
        $this->assertDatabaseHas('subscriptions', ['id' => $this->subscription, 'status' => 'inactive']);
    }

    public function test_admin_can_approve_an_unpaid_upgrade_without_changing_payment_records(): void
    {
        $result = $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade', ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json();
        $paymentsBefore = DB::table('payments')->count();
        $this->patchJson('/api/subscriptions/'.$result['subscription_id'], ['action' => 'approve'])->assertForbidden();
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin, 'sanctum');
        $this->patchJson('/api/subscriptions/'.$result['subscription_id'], ['action' => 'approve'])->assertOk()
            ->assertJsonPath('subscription.status', 'active')->assertJsonPath('subscription.approval_status', 'approved');
        $this->getJson('/api/subscriptions?status=active')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $result['subscription_id']);
        $this->getJson('/api/subscriptions?status=inactive')->assertOk()->assertJsonPath('data.0.id', $this->subscription);
        $this->assertDatabaseHas('checkout_requests', ['id' => DB::table('subscriptions')->where('id', $result['subscription_id'])->value('checkout_request_id'), 'status' => 'unpaid']);
        $this->assertSame(0, (int) DB::table('payments')->where('invoice_id', $result['invoice_id'])->sum('amount_cents'));
        $this->assertDatabaseCount('payments', $paymentsBefore);
        $this->patchJson('/api/subscriptions/'.$result['subscription_id'], ['action' => 'approve'])->assertOk();
        $this->assertDatabaseHas('subscriptions', ['id' => $this->subscription, 'status' => 'inactive']);
    }

    public function test_admin_can_approve_a_partially_paid_upgrade(): void
    {
        $result = $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade', ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json();
        $this->pay($result['invoice_id'], '10.00');
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->patchJson('/api/subscriptions/'.$result['subscription_id'], ['action' => 'approve'])->assertOk()->assertJsonPath('subscription.status', 'active');
        $this->assertSame(1000, (int) DB::table('payments')->where('invoice_id', $result['invoice_id'])->sum('amount_cents'));
        $this->assertDatabaseHas('subscriptions', ['id' => $this->subscription, 'status' => 'inactive']);
    }

    public function test_a_funded_plan_has_full_credit_on_purchase_day_and_reducing_credit_after_days(): void
    {
        DB::table('payments')->update(['amount_cents' => 400000]);
        DB::table('subscriptions')->where('id', $this->subscription)->update(['total' => 4000, 'starts_at' => '2026-01-01 10:00:00', 'expires_at' => '2026-01-08 10:00:00']);
        $this->plan('Enterprise', 8000);
        $url = '/api/subscriptions/'.$this->subscription.'/upgrade';
        $this->travelTo(now('UTC')->setDate(2026, 1, 1)->setTime(14, 0));
        $this->getJson($url)->assertOk()->assertJsonPath('unused_days', 7)->assertJsonPath('total_days', 7)->assertJsonPath('credit_basis_cents', 400000)->assertJsonPath('plans.1.credit_cents', 400000);
        $this->travelTo(now('UTC')->setDate(2026, 1, 4)->setTime(14, 0));
        $this->getJson($url)->assertOk()->assertJsonPath('unused_days', 4)->assertJsonPath('plans.1.credit_cents', 228571);
        $this->assertDatabaseCount('payments', 1);
    }

    public function test_month_and_year_proration_use_actual_calendar_lengths_and_round_to_cents(): void
    {
        $url = '/api/subscriptions/'.$this->subscription.'/upgrade';
        $cases = [
            ['2026-01-01', '2026-02-01', '2026-01-16', 31, 16],
            ['2026-02-01', '2026-03-01', '2026-02-15', 28, 14],
            ['2028-02-01', '2028-03-01', '2028-02-15', 29, 15],
            ['2026-04-01', '2026-05-01', '2026-04-16', 30, 15],
            ['2026-01-01', '2027-01-01', '2026-07-01', 365, 184],
            ['2028-01-01', '2029-01-01', '2028-07-01', 366, 184],
        ];
        foreach ($cases as [$start, $end, $today, $totalDays, $unusedDays]) {
            DB::table('subscriptions')->where('id', $this->subscription)->update(['starts_at' => $start.' 00:00:00', 'expires_at' => $end.' 00:00:00']);
            $this->travelTo(CarbonImmutable::parse($today.' 12:00:00', 'Asia/Kolkata'));
            $this->getJson($url)->assertOk()->assertJsonPath('unused_days', $unusedDays)
                ->assertJsonPath('plans.0.credit_cents', (int) round(11800 * $unusedDays / $totalDays));
        }
    }

    public function test_credit_uses_the_saved_value_when_catalog_prices_change_and_never_exceeds_target_total(): void
    {
        DB::table('packages')->where('page_slug', 'growth')->update(['durations' => json_encode([['value' => 30, 'unit' => 'day', 'price' => 150]])]);
        $url = '/api/subscriptions/'.$this->subscription.'/upgrade';
        $this->getJson($url)->assertOk()->assertJsonPath('plans.0.credit_cents', 5900);
        DB::table('subscriptions')->where('id', $this->subscription)->update(['total' => 10000]);
        DB::table('payments')->update(['amount_cents' => 1000000]);
        $this->getJson($url)->assertOk()->assertJsonPath('plans.0.credit_cents', 23600)->assertJsonPath('plans.0.amount_due_cents', 0);
    }

    public function test_a_later_upgrade_credits_the_full_approved_plan_value_without_double_counting_previous_credit(): void
    {
        $result = $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade', ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json();
        $this->pay($result['invoice_id'], '177.00');
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->patchJson('/api/subscriptions/'.$result['subscription_id'], ['action' => 'approve'])->assertOk();
        $this->plan('Enterprise', 300);
        $this->travelTo(now('UTC')->addDays(15));
        $this->getJson('/api/subscriptions/'.$result['subscription_id'].'/upgrade')->assertOk()
            ->assertJsonPath('unused_days', 15)->assertJsonPath('plans.0.credit_cents', 11800)
            ->assertJsonPath('plans.0.amount_due_cents', 23600);
    }

    public function test_proration_uses_the_india_calendar_day_and_rejects_expired_plans(): void
    {
        DB::table('subscriptions')->where('id', $this->subscription)->update(['starts_at' => '2026-01-01 18:30:00', 'expires_at' => '2026-01-31 18:30:00']);
        $url = '/api/subscriptions/'.$this->subscription.'/upgrade';
        $this->travelTo(CarbonImmutable::parse('2026-01-02 18:29:59', 'UTC'));
        $this->getJson($url)->assertOk()->assertJsonPath('unused_days', 30)->assertJsonPath('plans.0.credit_cents', 11800);
        $this->travelTo(CarbonImmutable::parse('2026-01-02 18:30:00', 'UTC'));
        $this->getJson($url)->assertOk()->assertJsonPath('unused_days', 29)->assertJsonPath('plans.0.credit_cents', 11407);
        $this->travelTo(CarbonImmutable::parse('2026-01-31 18:30:00', 'UTC'));
        $this->getJson($url)->assertUnprocessable();
    }

    public function test_unpaid_approval_does_not_generate_upgrade_credit_and_partial_payments_are_prorated(): void
    {
        DB::table('payments')->delete();
        $url = '/api/subscriptions/'.$this->subscription.'/upgrade';
        $this->getJson($url)->assertOk()->assertJsonPath('credit_basis_cents', 0)->assertJsonPath('plans.0.credit_cents', 0);
        $result = $this->postJson($url, ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json();
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->patchJson('/api/subscriptions/'.$result['subscription_id'], ['action' => 'approve'])->assertOk();
        $this->plan('Enterprise', 300);
        $this->getJson('/api/subscriptions/'.$result['subscription_id'].'/upgrade')->assertOk()->assertJsonPath('plans.0.credit_cents', 0);
        $this->pay($result['invoice_id'], '100.00');
        $this->travelTo(now('UTC')->addDays(15));
        $this->getJson('/api/subscriptions/'.$result['subscription_id'].'/upgrade')->assertOk()
            ->assertJsonPath('credit_basis_cents', 10000)->assertJsonPath('plans.0.credit_cents', 5000);
    }

    public function test_valid_carried_credit_is_preserved_but_unfunded_historical_credit_does_not_multiply(): void
    {
        $result = $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade', ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json();
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->patchJson('/api/subscriptions/'.$result['subscription_id'], ['action' => 'approve'])->assertOk();
        $this->plan('Enterprise', 300);
        $url = '/api/subscriptions/'.$result['subscription_id'].'/upgrade';
        $this->getJson($url)->assertOk()->assertJsonPath('funding.paid_cents', 0)->assertJsonPath('funding.carried_credit_cents', 5900)->assertJsonPath('credit_basis_cents', 5900)->assertJsonPath('plans.0.credit_cents', 5900);
        DB::table('payments')->delete();
        $this->getJson($url)->assertOk()->assertJsonPath('credit_basis_cents', 0)->assertJsonPath('plans.0.credit_cents', 0);
    }

    public function test_upgrade_order_summary_separates_original_price_tax_and_credit_and_preserves_saved_prices(): void
    {
        $result = $this->postJson('/api/subscriptions/'.$this->subscription.'/upgrade', ['target_plan_id' => $this->higher, 'request_key' => (string) Str::uuid()])->assertOk()->json();
        DB::table('packages')->where('id', $this->higher)->update(['durations' => json_encode([['value' => 30, 'unit' => 'day', 'price' => 900]])]);
        foreach ([true, false] as $hasSnapshot) {
            if (! $hasSnapshot) {
                DB::table('subscription_upgrades')->update(['quote_snapshot' => null]);
            }
            $this->getJson('/api/subscriptions/'.$result['subscription_id'])->assertOk()
                ->assertJsonPath('subscription.total', '177.00')
                ->assertJsonPath('subscription.upgrade.from_subscription_id', $this->subscription)
                ->assertJsonPath('subscription.upgrade.from_name', 'Growth')
                ->assertJsonPath('subscription.upgrade.total_cents', 23600)
                ->assertJsonPath('subscription.upgrade.tax_cents', 3600)
                ->assertJsonPath('subscription.upgrade.credit_cents', 5900)
                ->assertJsonPath('subscription.upgrade.original_components.0.base_amount', '200.00')
                ->assertJsonPath('subscription.upgrade.original_components.0.tax_amount', '36.00');
        }
    }
}
