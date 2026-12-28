<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class BankDetailsTest extends TestCase
{
    use DatabaseMigrations;

    private function payload(): array
    {
        return ['bank_name' => 'Example Bank', 'account_name' => 'Lufera', 'account_number' => '00123456789', 'branch' => 'Main', 'ifsc_code' => 'SBIN0001234', 'micr' => '001234567', 'swift_code' => 'SBININBB123', 'version' => 0];
    }

    public function test_authentication_and_module_permission_are_required(): void
    {
        $this->getJson('/api/bank-details')->assertUnauthorized();
        $this->putJson('/api/bank-details', $this->payload())->assertUnauthorized();
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->getJson('/api/bank-details')->assertForbidden();
        $this->putJson('/api/bank-details', $this->payload())->assertForbidden();
        DB::table('roles')->where('name', 'user')->update(['modules' => json_encode(['bank-details'])]);
        $this->getJson('/api/bank-details')->assertOk();
        $this->putJson('/api/bank-details', $this->payload())->assertOk();
    }

    public function test_details_persist_with_leading_zeroes_and_reject_stale_updates(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->getJson('/api/bank-details')->assertOk()->assertJsonPath('bank_details.bank_name', '');
        $this->putJson('/api/bank-details', $this->payload())->assertOk()->assertJsonPath('bank_details.version', 1);
        $this->getJson('/api/bank-details')->assertOk()->assertJsonPath('bank_details.account_number', '00123456789')->assertJsonPath('bank_details.micr', '001234567');
        $this->putJson('/api/bank-details', $this->payload())->assertConflict();
        $this->assertDatabaseCount('bank_details', 1);
    }

    public function test_missing_details_load_as_empty_and_can_be_created_then_updated(): void
    {
        DB::table('bank_details')->delete();
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');

        $this->getJson('/api/bank-details')->assertOk()
            ->assertJsonPath('bank_details.bank_name', '')
            ->assertJsonPath('bank_details.version', 0);
        $this->getJson('/api/checkout/bank-details')->assertOk()
            ->assertJsonPath('bank_details.account_number', '')
            ->assertJsonMissingPath('bank_details.version');
        $this->assertDatabaseCount('bank_details', 0);

        $this->putJson('/api/bank-details', $this->payload())->assertOk()
            ->assertJsonPath('bank_details.account_number', '00123456789')
            ->assertJsonPath('bank_details.version', 1);
        $this->putJson('/api/bank-details', array_replace($this->payload(), ['branch' => 'City', 'version' => 1]))
            ->assertOk()->assertJsonPath('bank_details.branch', 'City')
            ->assertJsonPath('bank_details.version', 2);
        $this->putJson('/api/bank-details', $this->payload())->assertConflict();
        $this->assertDatabaseCount('bank_details', 1);
        $this->assertDatabaseHas('bank_details', ['id' => 1, 'branch' => 'City']);
    }

    public function test_invalid_codes_are_rejected_and_optional_codes_can_be_cleared(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->putJson('/api/bank-details', array_replace($this->payload(), ['bank_name' => '', 'ifsc_code' => 'invalid', 'micr' => '123', 'swift_code' => 'invalid']))->assertUnprocessable()->assertJsonValidationErrors(['bank_name', 'ifsc_code', 'micr', 'swift_code']);
        $this->putJson('/api/bank-details', array_replace($this->payload(), ['ifsc_code' => '', 'micr' => '', 'swift_code' => '']))->assertOk()->assertJsonPath('bank_details.ifsc_code', '');
    }

    public function test_checkout_can_read_saved_bank_details_without_settings_edit_permission(): void
    {
        $this->getJson('/api/checkout/bank-details')->assertUnauthorized();
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->putJson('/api/bank-details', $this->payload())->assertOk();
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->getJson('/api/checkout/bank-details')->assertOk()->assertJsonPath('bank_details.bank_name', 'Example Bank')->assertJsonPath('bank_details.account_number', '00123456789')->assertJsonMissingPath('bank_details.version');
        $this->putJson('/api/bank-details', $this->payload())->assertForbidden();
    }
}
