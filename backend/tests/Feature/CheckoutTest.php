<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class CheckoutTest extends TestCase
{
    use DatabaseMigrations;

    private function package(string $slug = 'hosting', string $price = '100.00', ?int $taxId = null): int
    {
        $category = DB::table('categories')->insertGetId([
            'name' => $slug, 'page_slug' => $slug, 'type' => 'package', 'inclusions' => '[]', 'exclusions' => '[]', 'requires_login' => false,
        ]);

        return DB::table('packages')->insertGetId([
            'category_id' => $category, 'module' => 'Sales', 'name' => $slug, 'page_slug' => $slug,
            'title' => $slug, 'subtitle' => $slug, 'description' => $slug, 'short_description' => $slug,
            'package_image_path' => 'package.png', 'breadcrumb_image_path' => 'banner.png',
            'inclusions' => '[]', 'exclusions' => '[]', 'addons' => '[]', 'tax_id' => $taxId,
            'durations' => json_encode([['value' => 1, 'unit' => 'month', 'price' => $price], ['value' => 1, 'unit' => 'year', 'price' => '200.00']]),
        ]);
    }

    private function product(?int $taxId = null): int
    {
        $category = DB::table('categories')->insertGetId([
            'name' => 'Products', 'page_slug' => 'products', 'type' => 'product', 'inclusions' => '[]', 'exclusions' => '[]', 'requires_login' => false,
        ]);

        return DB::table('products')->insertGetId([
            'category_id' => $category, 'name' => 'Backup', 'page_slug' => 'backup', 'title' => 'Backup', 'subtitle' => 'Backup',
            'description' => 'Backup', 'short_description' => 'Backup', 'product_image_path' => 'backup.png', 'breadcrumb_image_path' => 'banner.png',
            'price' => 50, 'preview_price' => 60, 'duration_value' => 1, 'duration_unit' => 'month', 'tags' => '',
            'inclusions' => '[]', 'exclusions' => '[]', 'tax_id' => $taxId,
        ]);
    }

    private function promo(array $overrides = [], array $packages = [], array $products = []): int
    {
        $id = DB::table('promotions')->insertGetId(array_replace([
            'name' => 'Save ten', 'code' => 'SAVE10', 'type' => 'Percentage', 'discount' => 10,
            'start' => '2026-11-01', 'end' => '2026-12-31', 'active' => true, 'applies_to_addons' => false,
        ], $overrides));
        foreach ($packages as $package) {
            DB::table('promotion_packages')->insert(['promotion_id' => $id, 'package_id' => $package]);
        }
        foreach ($products as $product) {
            DB::table('promotion_products')->insert(['promotion_id' => $id, 'product_id' => $product]);
        }

        return $id;
    }

    private function cart(array $overrides = []): array
    {
        return array_replace(['items' => [['kind' => 'packages', 'filename' => 'hosting', 'selected' => 0, 'addonIds' => []]]], $overrides);
    }

    private function billing(): array
    {
        return ['name' => 'Customer', 'email' => 'customer@example.com', 'phone' => '9876543210', 'address' => '1 Main Street',
            'city' => 'Chennai', 'state' => 'Tamil Nadu', 'postal_code' => '600001', 'country' => 'India'];
    }

    public function test_web_cart_notifies_each_administrator_once_for_a_successful_mixed_purchase(): void
    {
        $this->package();
        $this->product();
        $buyer = User::factory()->create();
        $admin = User::factory()->create(['role' => 'admin']);
        $superAdmin = User::factory()->create(['role' => 'super_admin']);
        $payload = $this->cart(['request_key' => (string) Str::uuid(), 'billing' => $this->billing(), 'payment_method' => 'Bank Transfer']);
        $payload['items'][] = ['kind' => 'products', 'filename' => 'backup', 'selected' => 0];
        $headers = ['X-Checkout-Source' => 'web-cart'];

        $this->actingAs($buyer, 'sanctum')->postJson('/api/checkout', $payload, $headers)->assertCreated();
        $this->postJson('/api/checkout', $payload, $headers)->assertOk();

        $this->assertDatabaseCount('checkout_notifications', 2);
        foreach ([$admin, $superAdmin] as $recipient) {
            $this->actingAs($recipient, 'sanctum')->getJson('/api/checkout/notifications')->assertOk()
                ->assertJsonPath('total', 1)->assertJsonCount(1, 'notifications')
                ->assertJsonPath('notifications.0.buyer_name', 'Customer')
                ->assertJsonMissingPath('notifications.0.billing');
        }
        $laterAdmin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($laterAdmin, 'sanctum')->getJson('/api/checkout/notifications')->assertOk()->assertJsonCount(0, 'notifications');
    }

    public function test_drafts_quotes_failed_saves_and_non_web_checkout_do_not_notify_administrators(): void
    {
        $this->package();
        User::factory()->create(['role' => 'admin']);
        $this->actingAs(User::factory()->create(), 'sanctum');
        $payload = $this->cart(['request_key' => (string) Str::uuid(), 'billing' => $this->billing(), 'payment_method' => 'PayPal']);
        $headers = ['X-Checkout-Source' => 'web-cart'];

        $this->postJson('/api/checkout/draft', $this->cart(), $headers)->assertOk();
        $this->postJson('/api/checkout/quote', $this->cart(), $headers)->assertOk();
        $this->postJson('/api/checkout', array_replace($payload, ['billing' => []]), $headers)->assertUnprocessable();
        $this->postJson('/api/checkout', $payload)->assertCreated();

        $this->assertDatabaseCount('checkout_notifications', 0);
    }

    public function test_administrators_can_load_older_notifications_after_the_five_latest_requests(): void
    {
        $this->package();
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs(User::factory()->create(), 'sanctum');
        foreach (range(1, 6) as $index) {
            $payload = $this->cart([
                'request_key' => (string) Str::uuid(), 'payment_method' => 'PayPal',
                'billing' => array_replace($this->billing(), ['name' => 'Buyer '.$index]),
            ]);
            $this->postJson('/api/checkout', $payload, ['X-Checkout-Source' => 'web-cart'])->assertCreated();
        }

        $first = $this->actingAs($admin, 'sanctum')->getJson('/api/checkout/notifications');

        $first->assertOk()->assertJsonPath('total', 6)->assertJsonCount(5, 'notifications')
            ->assertJsonPath('notifications.0.buyer_name', 'Buyer 6');
        $this->getJson('/api/checkout/notifications?before='.$first->json('notifications.4.id'))
            ->assertOk()->assertJsonCount(1, 'notifications')->assertJsonPath('notifications.0.buyer_name', 'Buyer 1');
        $this->getJson('/api/checkout/notifications?before=invalid')->assertUnprocessable();
    }

    public function test_viewed_notifications_disappear_only_for_the_recipient_who_viewed_them(): void
    {
        $this->package();
        $admin = User::factory()->create(['role' => 'admin']);
        $superAdmin = User::factory()->create(['role' => 'super_admin']);
        $this->actingAs(User::factory()->create(), 'sanctum');
        foreach (['First', 'Second'] as $name) {
            $this->postJson('/api/checkout', $this->cart([
                'request_key' => (string) Str::uuid(), 'payment_method' => 'PayPal',
                'billing' => array_replace($this->billing(), ['name' => $name]),
            ]), ['X-Checkout-Source' => 'web-cart'])->assertCreated();
        }
        $path = '/api/checkout/notifications';
        $otherId = $this->actingAs($superAdmin, 'sanctum')->getJson($path)->assertOk()->json('notifications.0.id');
        $id = $this->actingAs($admin, 'sanctum')->getJson($path)->assertOk()->json('notifications.0.id');

        $this->postJson($path.'/viewed', ['ids' => []])->assertUnprocessable();
        $this->postJson($path.'/viewed', ['ids' => [$id, $otherId]])->assertOk();
        $this->postJson($path.'/viewed', ['ids' => [$id]])->assertOk();

        $this->getJson($path)->assertOk()->assertJsonPath('total', 1)
            ->assertJsonCount(1, 'notifications')->assertJsonPath('notifications.0.buyer_name', 'First');
        $this->actingAs($superAdmin, 'sanctum')->getJson($path)->assertOk()->assertJsonPath('total', 2)
            ->assertJsonCount(2, 'notifications');
    }

    public function test_checkout_notifications_return_401_for_guests_and_403_for_non_administrators(): void
    {
        $this->getJson('/api/checkout/notifications')->assertUnauthorized();
        $this->postJson('/api/checkout/notifications/viewed', ['ids' => [1]])->assertUnauthorized();
        foreach (['user', 'auditor'] as $role) {
            $this->actingAs(User::factory()->create(['role' => $role]), 'sanctum')
                ->getJson('/api/checkout/notifications')->assertForbidden();
            $this->postJson('/api/checkout/notifications/viewed', ['ids' => [1]])->assertForbidden();
        }
    }

    public function test_checkout_requires_sign_in_but_not_settings_permissions(): void
    {
        $this->postJson('/api/checkout/quote', [])->assertUnauthorized();
        $this->postJson('/api/checkout', [])->assertUnauthorized();
        $this->package();
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->postJson('/api/checkout/quote', $this->cart())->assertOk()->assertJsonPath('quote.total', '100.00');
    }

    public function test_customer_checkout_grants_purchased_categories_only_to_the_selected_customer(): void
    {
        $this->package();
        $this->product();
        $this->package('previous');
        $this->package('role-category');
        $categories = DB::table('categories')->pluck('id', 'page_slug');
        $customer = User::factory()->create();
        $other = User::factory()->create();
        DB::table('roles')->where('name', 'user')->update(['modules' => json_encode(['category:'.$categories['role-category']])]);
        DB::table('user_category_grants')->insert(['user_id' => $customer->id, 'category_id' => $categories['previous']]);
        $payload = [
            'customer_id' => $customer->id, 'request_key' => (string) Str::uuid(),
            'items' => [
                ['kind' => 'packages', 'filename' => 'hosting', 'selected' => 1],
                ['kind' => 'products', 'filename' => 'backup', 'selected' => 0],
            ],
            'billing' => $this->billing(), 'payment_method' => 'Bank Transfer',
        ];

        $this->actingAs($other, 'sanctum')->postJson('/api/checkout', $payload)->assertForbidden();
        $staff = User::factory()->create(['role' => 'admin']);
        $this->actingAs($staff, 'sanctum');
        $this->postJson('/api/checkout/quote', $payload)->assertOk();
        $this->assertDatabaseCount('user_category_grants', 1);
        $this->postJson('/api/checkout', array_replace($payload, ['billing' => []]))->assertUnprocessable();
        $this->assertDatabaseCount('user_category_grants', 1);

        $reference = $this->postJson('/api/checkout', $payload)->assertCreated()->assertJsonPath('checkout.status', 'unpaid')->json('checkout.reference');
        $this->postJson('/api/checkout', $payload)->assertOk()->assertJsonPath('checkout.reference', $reference);
        $this->postJson('/api/checkout', array_replace($payload, ['request_key' => (string) Str::uuid()]))->assertCreated();
        $this->assertDatabaseCount('user_category_grants', 3);
        $this->assertDatabaseHas('checkout_requests', ['reference' => $reference, 'user_id' => $customer->id]);
        $this->assertDatabaseHas('subscriptions', ['user_id' => $customer->id, 'item_key' => 'packages:hosting', 'status' => 'active']);
        $this->assertDatabaseHas('subscriptions', ['user_id' => $customer->id, 'item_key' => 'products:backup', 'status' => 'active']);
        $this->assertDatabaseMissing('subscriptions', ['user_id' => $staff->id]);

        $this->actingAs($other, 'sanctum')->getJson('/api/sidebar-categories')->assertOk()->assertJsonCount(1, 'categories')
            ->assertJsonPath('categories.0.id', $categories['role-category']);
        $this->actingAs($customer, 'sanctum')->getJson('/api/sidebar-categories')->assertOk()->assertJsonCount(4, 'categories');
        $this->getJson('/api/categories/hosting?include=purchased_packages')->assertOk()->assertJsonPath('category.purchased_packages.0.name', 'hosting');
        $this->getJson('/api/categories/products?include=purchased_products')->assertOk()->assertJsonPath('category.purchased_products.0.name', 'Backup');
    }

    public function test_product_category_manage_only_lists_saved_checkouts_for_its_assigned_products(): void
    {
        $this->product();
        $this->package('backup');
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $product = ['kind' => 'products', 'filename' => 'backup', 'selected' => 0, 'addonIds' => []];
        $package = ['kind' => 'packages', 'filename' => 'backup', 'selected' => 0, 'addonIds' => []];
        $path = '/api/categories/products?include=purchased_products,purchased_packages';

        $this->postJson('/api/checkout/draft', ['items' => [$product]])->assertOk();
        $this->getJson($path)->assertOk()->assertJsonCount(0, 'category.purchased_products');
        $this->postJson('/api/checkout', [
            'request_key' => (string) Str::uuid(), 'items' => [$product, $package],
            'billing' => $this->billing(), 'payment_method' => 'Bank Transfer',
        ])->assertCreated();

        $productSubscription = DB::table('subscriptions')->where('item_key', 'products:backup')->value('id');
        $this->getJson($path)->assertOk()->assertJsonCount(1, 'category.purchased_products')
            ->assertJsonPath('category.purchased_products.0.id', $productSubscription)
            ->assertJsonPath('category.purchased_products.0.name', 'Backup')
            ->assertJsonMissingPath('category.purchased_packages');
        $this->assertDatabaseCount('payments', 0);

        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->getJson($path)->assertOk()->assertJsonCount(0, 'category.purchased_products');
    }

    public function test_promo_only_discounts_assigned_package_and_recalculates_tax(): void
    {
        $this->travelTo(now()->setDate(2026, 11, 30));
        $tax = DB::table('taxes')->insertGetId(['name' => 'GST', 'rate' => 18, 'type' => 'exclusive']);
        $package = $this->package('hosting', '100.00', $tax);
        $this->package('other');
        $this->promo(packages: [$package]);
        $this->actingAs(User::factory()->create(), 'sanctum');
        $cart = $this->cart(['promo_code' => ' save10 ']);
        $cart['items'][] = ['kind' => 'packages', 'filename' => 'other', 'selected' => 0];
        $this->postJson('/api/checkout/quote', $cart)->assertOk()
            ->assertJsonPath('quote.total', '206.20')->assertJsonPath('quote.subtotal', '218.00')
            ->assertJsonPath('quote.discount', '11.80')->assertJsonPath('quote.tax', '16.20')
            ->assertJsonPath('quote.items.1.discount', '0.00');
        $cart['items'][0]['selected'] = 1;
        $this->postJson('/api/checkout/quote', $cart)->assertOk()->assertJsonPath('quote.total', '312.40');
    }

    public function test_invalid_inactive_expired_future_and_unassigned_codes_are_rejected(): void
    {
        $this->travelTo(now()->setDate(2026, 11, 30));
        $package = $this->package();
        $this->actingAs(User::factory()->create(), 'sanctum');
        foreach ([['code' => 'OFF', 'active' => false], ['code' => 'OLD', 'end' => '2026-11-29'], ['code' => 'FUTURE', 'start' => '2026-12-01'], ['code' => 'OTHER']] as $options) {
            $this->promo($options, $options['code'] === 'OTHER' ? [] : [$package]);
            $this->postJson('/api/checkout/quote', $this->cart(['promo_code' => $options['code']]))->assertUnprocessable()->assertJsonValidationErrors('promo_code');
        }
        $this->postJson('/api/checkout/quote', $this->cart(['promo_code' => 'MISSING']))->assertUnprocessable();
    }

    public function test_fixed_discount_applies_once_is_capped_and_includes_end_date_in_india(): void
    {
        $this->travelTo(now('UTC')->setDate(2026, 11, 30)->setTime(19, 0));
        $first = $this->package();
        $second = $this->package('other');
        $promotion = $this->promo(['type' => 'Fixed Amount', 'discount' => 50, 'end' => '2026-12-01'], [$first, $second]);
        $this->actingAs(User::factory()->create(), 'sanctum');
        $cart = $this->cart(['promo_code' => 'SAVE10']);
        $cart['items'][] = ['kind' => 'packages', 'filename' => 'other', 'selected' => 0];
        $this->postJson('/api/checkout/quote', $cart)->assertOk()->assertJsonPath('quote.discount', '50.00')->assertJsonPath('quote.total', '150.00');
        DB::table('promotions')->where('id', $promotion)->update(['discount' => 500]);
        $this->postJson('/api/checkout/quote', $cart)->assertOk()->assertJsonPath('quote.total', '0.00');
    }

    public function test_product_and_addon_targets_and_inclusive_tax_are_supported(): void
    {
        $this->travelTo(now()->setDate(2026, 11, 30));
        $package = $this->package();
        $tax = DB::table('taxes')->insertGetId(['name' => 'GST', 'rate' => 18, 'type' => 'inclusive']);
        $product = $this->product($tax);
        DB::table('packages')->where('id', $package)->update(['addon_product_ids' => json_encode([$product])]);
        $promotion = $this->promo(['discount' => 20], products: [$product]);
        $this->actingAs(User::factory()->create(), 'sanctum');
        $cart = $this->cart(['promo_code' => 'SAVE10']);
        $cart['items'][0]['addonIds'] = [$product];
        $this->postJson('/api/checkout/quote', $cart)->assertOk()->assertJsonPath('quote.total', '140.00')->assertJsonPath('quote.tax', '6.10');
        DB::table('promotion_products')->where('promotion_id', $promotion)->delete();
        DB::table('promotions')->where('id', $promotion)->update(['applies_to_addons' => true]);
        $this->postJson('/api/checkout/quote', $cart)->assertOk()->assertJsonPath('quote.total', '140.00');
        $cart['items'] = [['kind' => 'products', 'filename' => 'backup', 'selected' => 0]];
        $this->postJson('/api/checkout/quote', $cart)->assertUnprocessable();
    }

    public function test_removed_addons_invalid_terms_and_duplicate_items_are_rejected(): void
    {
        $this->package();
        $this->actingAs(User::factory()->create(), 'sanctum');
        foreach ([['addonIds' => [999]], ['selected' => 20], ['filename' => 'deleted']] as $override) {
            $this->postJson('/api/checkout/quote', ['items' => [array_replace($this->cart()['items'][0], $override)]])->assertUnprocessable();
        }
        $this->postJson('/api/checkout/quote', ['items' => [$this->cart()['items'][0], $this->cart()['items'][0]]])->assertUnprocessable();
    }

    public function test_billing_is_saved_unpaid_with_server_totals_and_retries_do_not_duplicate(): void
    {
        $this->travelTo(now()->setDate(2026, 11, 30));
        $package = $this->package();
        $promotion = $this->promo(packages: [$package]);
        $user = User::factory()->create();
        $this->actingAs($user, 'sanctum');
        $payload = $this->cart(['billing' => $this->billing(), 'payment_method' => 'PayPal', 'request_key' => (string) Str::uuid(), 'promo_code' => 'SAVE10', 'total' => '0.01']);
        $reference = $this->postJson('/api/checkout', $payload)->assertCreated()->assertJsonPath('checkout.total', '90.00')
            ->assertJsonPath('checkout.status', 'unpaid')->json('checkout.reference');
        $this->postJson('/api/checkout', $payload)->assertOk()->assertJsonPath('checkout.reference', $reference);
        $this->assertDatabaseCount('checkout_requests', 1);
        $this->assertDatabaseHas('checkout_requests', ['user_id' => $user->id, 'payment_method' => 'PayPal', 'total' => 90, 'promotion_id' => $promotion]);
        $this->assertSame($this->billing(), json_decode(DB::table('checkout_requests')->value('billing'), true));
        $this->postJson('/api/checkout', array_replace($payload, ['payment_method' => 'Direct Pay']))->assertConflict();
        DB::table('promotions')->where('id', $promotion)->update(['active' => false]);
        $this->postJson('/api/checkout', array_replace($payload, ['request_key' => (string) Str::uuid()]))->assertUnprocessable()->assertJsonValidationErrors('promo_code');
    }

    public function test_billing_and_payment_validation_and_all_three_methods(): void
    {
        $this->package();
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->postJson('/api/checkout', $this->cart(['payment_method' => 'Credit Card']))->assertUnprocessable()->assertJsonValidationErrors(['billing.name', 'payment_method', 'request_key']);
        foreach (['Bank Transfer', 'Direct Pay', 'PayPal'] as $method) {
            $this->postJson('/api/checkout', $this->cart(['billing' => $this->billing(), 'payment_method' => $method, 'request_key' => (string) Str::uuid()]))->assertCreated()->assertJsonPath('checkout.payment_method', $method);
        }
    }

    public function test_product_addons_are_priced_saved_and_restricted_to_configured_products(): void
    {
        $this->actingAs(User::factory()->create(), 'sanctum');
        $addon = $this->product();
        $parent = (array) DB::table('products')->find($addon);
        unset($parent['id']);
        $parent['name'] = 'Main Product';
        $parent['page_slug'] = 'main-product';
        $parent['price'] = '100.00';
        $parent['preview_price'] = '100.00';
        $parent['addon_product_ids'] = json_encode([$addon]);
        $parentId = DB::table('products')->insertGetId($parent);
        $items = [['kind' => 'products', 'filename' => 'main-product', 'selected' => 0, 'addonIds' => [$addon]]];
        $this->postJson('/api/checkout/quote', ['items' => $items])->assertOk()->assertJsonPath('quote.total', '150.00')->assertJsonPath('quote.items.1.is_addon', true);
        $this->postJson('/api/checkout', ['items' => $items, 'billing' => $this->billing(), 'payment_method' => 'Bank Transfer', 'request_key' => (string) Str::uuid()])->assertCreated()->assertJsonPath('checkout.total', '150.00');
        $parts = json_decode(DB::table('subscriptions')->value('components'), true);
        $this->assertSame($addon, $parts[1]['id']);
        $items[0]['addonIds'] = [$parentId];
        $this->postJson('/api/checkout/quote', ['items' => $items])->assertUnprocessable();
        DB::table('products')->where('id', $parentId)->update(['addon_product_ids' => '[]']);
        $items[0]['addonIds'] = [$addon];
        $this->postJson('/api/checkout/quote', ['items' => $items])->assertUnprocessable();
    }

    public function test_cart_is_restored_for_a_new_login_and_is_private_to_the_account(): void
    {
        $package = $this->package();
        $addon = $this->product();
        DB::table('packages')->where('id', $package)->update(['addon_product_ids' => json_encode([$addon])]);
        $user = User::factory()->create();
        $items = [['kind' => 'packages', 'filename' => 'hosting', 'selected' => 1, 'addonIds' => [$addon]]];
        $this->withToken($user->createToken('first-window')->plainTextToken)
            ->postJson('/api/checkout/draft', ['items' => $items])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('incognito-window')->plainTextToken)
            ->getJson('/api/checkout/cart')->assertOk()->assertExactJson(['items' => $items])
            ->assertHeader('Cache-Control', 'no-store, private');
        $this->app['auth']->forgetGuards();
        $this->withToken(User::factory()->create()->createToken('other-account')->plainTextToken)
            ->getJson('/api/checkout/cart')->assertOk()->assertExactJson(['items' => []]);
    }

    public function test_removed_and_checked_out_items_do_not_return_to_the_cart(): void
    {
        $this->package();
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->postJson('/api/checkout/draft', $this->cart())->assertOk();
        $this->postJson('/api/checkout/remove', $this->cart()['items'][0])->assertOk();
        $this->getJson('/api/checkout/cart')->assertOk()->assertExactJson(['items' => []]);
        $this->postJson('/api/checkout/draft', $this->cart())->assertOk();
        $this->postJson('/api/checkout', $this->cart(['billing' => $this->billing(), 'payment_method' => 'Bank Transfer', 'request_key' => (string) Str::uuid()]))->assertCreated();
        $this->getJson('/api/checkout/cart')->assertOk()->assertExactJson(['items' => []]);
    }

    public function test_cart_requires_authentication(): void
    {
        $this->getJson('/api/checkout/cart')->assertUnauthorized();
    }
}
