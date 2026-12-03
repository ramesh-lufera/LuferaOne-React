<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class PromotionTest extends TestCase
{
    use DatabaseMigrations;

    public function test_promotions_require_module_access(): void
    {
        $this->getJson('/api/promotions')->assertUnauthorized();
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->getJson('/api/promotions')->assertForbidden();
        $this->postJson('/api/promotions', [])->assertForbidden();
        $this->getJson('/api/promotions/options/packages')->assertForbidden();
    }

    public function test_promotion_can_be_created_listed_and_updated_with_catalog_targets(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $package = $this->catalogItem('package');
        $product = $this->catalogItem('product');
        $this->getJson('/api/promotions/options/packages')->assertOk()
            ->assertJsonPath('data.0.id', $package);

        $payload = $this->payload([
            'applies' => ['Packages', 'Products'],
            'packageIds' => [(string) $package],
            'productIds' => [(string) $product],
        ]);
        $id = $this->postJson('/api/promotions', $payload)->assertCreated()
            ->assertJsonPath('promotion.code', 'SUMMER')
            ->assertJsonPath('promotion.selectedProducts.0.name', 'Example product')
            ->json('promotion.id');

        $this->assertDatabaseHas('promotion_packages', ['promotion_id' => $id, 'package_id' => $package]);
        $this->assertDatabaseHas('promotion_products', ['promotion_id' => $id, 'product_id' => $product]);
        $this->getJson('/api/promotions')->assertOk()
            ->assertJsonPath('data.0.start', '2026-06-01')
            ->assertJsonPath('data.0.packageIds', [(string) $package]);

        $this->putJson("/api/promotions/{$id}", array_replace($payload, [
            'applies' => ['Products'], 'packageIds' => [], 'active' => false,
        ]))->assertOk()->assertJsonPath('promotion.active', false);
        $this->assertDatabaseMissing('promotion_packages', ['promotion_id' => $id]);
        $this->getJson('/api/promotions')->assertJsonPath('data.0.applies', ['Products']);
    }

    public function test_promotion_rejects_invalid_discount_dates_targets_and_duplicate_codes(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->postJson('/api/promotions', $this->payload([
            'discount' => 101, 'end' => '2026-06-01', 'applies' => ['Packages', 'Products'], 'packageIds' => [999],
        ]))->assertUnprocessable()->assertJsonValidationErrors(['discount', 'end', 'packageIds.0', 'productIds']);
        $this->assertDatabaseCount('promotions', 0);

        $this->postJson('/api/promotions', $this->payload(['discount' => 100]))->assertCreated();
        $this->postJson('/api/promotions', $this->payload(['code' => 'SUMMER']))->assertUnprocessable()
            ->assertJsonValidationErrors('code');
    }

    private function payload(array $overrides = []): array
    {
        return array_replace([
            'name' => 'Summer sale', 'code' => 'summer', 'discount' => 10, 'type' => 'Percentage',
            'start' => '2026-06-01', 'end' => '2026-06-10',
            'active' => true, 'applies' => ['Add-on Services'],
        ], $overrides);
    }

    private function catalogItem(string $type): int
    {
        $category = DB::table('categories')->insertGetId([
            'name' => $type, 'page_slug' => $type, 'type' => $type,
            'inclusions' => '[]', 'exclusions' => '[]', 'requires_login' => false,
        ]);
        $details = [
            'category_id' => $category, 'module' => 'Sales', 'name' => "Example {$type}",
            'page_slug' => $type, 'title' => 'Example', 'subtitle' => 'Example',
            'description' => 'Example', 'short_description' => 'Example',
            'breadcrumb_image_path' => 'banner.png', 'inclusions' => '[]', 'exclusions' => '[]',
        ];

        return $type === 'package'
            ? DB::table('packages')->insertGetId($details + ['package_image_path' => 'package.png', 'durations' => '[]', 'addons' => '[]'])
            : DB::table('products')->insertGetId($details + ['product_image_path' => 'product.png', 'price' => 100, 'preview_price' => 120, 'duration_value' => 1, 'duration_unit' => 'day', 'tags' => 'example']);
    }
}
