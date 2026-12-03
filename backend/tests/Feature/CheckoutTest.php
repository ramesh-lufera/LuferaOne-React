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

    public function test_checkout_requires_sign_in_but_not_settings_permissions(): void
    {
        $this->postJson('/api/checkout/quote', [])->assertUnauthorized();
        $this->postJson('/api/checkout', [])->assertUnauthorized();
        $this->package();
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->postJson('/api/checkout/quote', $this->cart())->assertOk()->assertJsonPath('quote.total', '100.00');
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
}
