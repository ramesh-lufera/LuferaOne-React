<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class PaymentTest extends TestCase
{
    use DatabaseMigrations;

    private function subscription(): int
    {
        $owner = User::factory()->create();
        $checkout = DB::table('checkout_requests')->insertGetId([
            'reference' => (string) Str::uuid(), 'user_id' => $owner->id, 'request_key' => (string) Str::uuid(), 'request_hash' => str_repeat('a', 64),
            'billing' => json_encode(['name' => 'Customer', 'email' => $owner->email, 'address' => 'Main Street', 'city' => 'Chennai', 'country' => 'India']),
            'payment_method' => 'Bank Transfer', 'status' => 'unpaid', 'currency' => 'INR', 'subtotal' => 100, 'discount' => 0, 'tax' => 0, 'total' => 100,
            'items' => '[]', 'created_at' => now(), 'updated_at' => now(),
        ]);

        return DB::table('subscriptions')->insertGetId([
            'checkout_request_id' => $checkout, 'user_id' => $owner->id, 'item_key' => 'products:hosting', 'name' => 'Hosting', 'business_name' => 'Example Business',
            'source_item' => json_encode(['kind' => 'products', 'filename' => 'hosting', 'selected' => 0]),
            'components' => json_encode([['name' => 'Hosting', 'total' => '100.00', 'is_addon' => false]]),
            'duration_value' => 1, 'duration_unit' => 'month', 'currency' => 'INR', 'total' => 100, 'status' => 'active',
            'starts_at' => now(), 'expires_at' => now()->addMonth(), 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function payload(int $invoice): array
    {
        return ['invoice_id' => $invoice, 'request_id' => (string) Str::uuid(), 'payment_method' => 'Bank Transfer', 'amount' => '25.10', 'remarks' => 'Received transfer'];
    }

    public function test_invoice_is_generated_once_and_payment_is_saved_with_the_real_invoice_id(): void
    {
        $id = $this->subscription();
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $response = $this->postJson('/api/subscriptions/'.$id.'/payment-invoice')->assertOk();
        $invoice = $response->json('subscription.invoice_id');
        $this->assertNotNull($invoice);
        $this->assertNotEmpty($response->json('subscription.invoice_number'));
        $this->postJson('/api/subscriptions/'.$id.'/payment-invoice')->assertOk()->assertJsonPath('subscription.invoice_id', $invoice);
        $this->assertDatabaseCount('invoices', 1);
        $this->getJson('/api/invoices?search=Hosting')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.plan_name', 'Hosting');
        $payload = $this->payload($invoice);
        $this->postJson('/api/payments', $payload)->assertCreated()->assertJsonPath('payment.amount', '25.10')->assertJsonPath('payment.invoice_id', $invoice);
        $this->postJson('/api/payments', $payload)->assertOk();
        $this->assertDatabaseCount('payments', 1);
        $this->assertDatabaseHas('payments', ['invoice_id' => $invoice, 'subscription_id' => $id, 'amount_cents' => 2510]);
        $this->getJson('/api/subscriptions/'.$id)->assertOk()->assertJsonPath('subscription.payments.0.amount', '25.10');
        $this->getJson('/api/invoices/'.$invoice)->assertOk()->assertJsonPath('invoice.paid_cents', 2510)->assertJsonPath('invoice.balance_cents', 7490)->assertJsonPath('invoice.status', 'Partially paid');
        $this->postJson('/api/payments', array_replace($payload, ['amount' => '30.00']))->assertConflict();
        $this->postJson('/api/payments', array_replace($this->payload($invoice), ['amount' => '75.00']))->assertUnprocessable();
        $this->postJson('/api/payments', array_replace($this->payload($invoice), ['amount' => '74.90']))->assertCreated();
        $this->postJson('/api/payments', $this->payload($invoice))->assertUnprocessable();
    }

    public function test_payment_permissions_and_validation_prevent_forged_receipts(): void
    {
        $id = $this->subscription();
        $this->postJson('/api/payments', [])->assertUnauthorized();
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->postJson('/api/subscriptions/'.$id.'/payment-invoice')->assertNotFound();
        $this->postJson('/api/payments', [])->assertUnprocessable();
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $invoice = $this->postJson('/api/subscriptions/'.$id.'/payment-invoice')->assertOk()->json('subscription.invoice_id');
        $this->postJson('/api/payments', array_replace($this->payload($invoice), ['amount' => '-1', 'remarks' => '', 'payment_method' => 'forged']))->assertUnprocessable()->assertJsonValidationErrors(['amount', 'remarks', 'payment_method']);
        $this->postJson('/api/payments', $this->payload(999999))->assertNotFound();
        $this->assertDatabaseCount('payments', 0);
    }

    public function test_draft_checkout_cannot_receive_an_invoice_or_payment(): void
    {
        $id = $this->subscription();
        DB::table('subscriptions')->where('id', $id)->update(['status' => 'pending', 'checkout_request_id' => null]);
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->postJson('/api/subscriptions/'.$id.'/payment-invoice')->assertUnprocessable();
        $this->assertDatabaseCount('invoices', 0);
    }

    public function test_plan_owner_can_record_payment_but_another_customer_cannot(): void
    {
        $id = $this->subscription();
        $owner = User::findOrFail(DB::table('subscriptions')->where('id', $id)->value('user_id'));
        $this->actingAs($owner, 'sanctum');
        $this->getJson('/api/subscriptions/'.$id)->assertOk()->assertJsonPath('subscription.can_record_payment', true)->assertJsonPath('subscription.can_manage', false);
        $invoice = $this->postJson('/api/subscriptions/'.$id.'/payment-invoice')->assertOk()->json('subscription.invoice_id');
        $this->postJson('/api/payments', $this->payload($invoice))->assertCreated();
        $this->getJson('/api/invoices/'.$invoice)->assertOk()->assertJsonPath('invoice.can_edit', false)->assertJsonPath('invoice.can_record_payment', true);
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->getJson('/api/invoices/'.$invoice)->assertNotFound();
        $this->postJson('/api/subscriptions/'.$id.'/payment-invoice')->assertNotFound();
        $this->postJson('/api/payments', $this->payload($invoice))->assertForbidden();
        $this->assertDatabaseCount('payments', 1);
    }

    public function test_payment_history_search_pagination_details_and_customer_privacy(): void
    {
        $id = $this->subscription();
        $owner = User::findOrFail(DB::table('subscriptions')->where('id', $id)->value('user_id'));
        DB::table('subscriptions')->where('id', $id)->update(['components' => json_encode([['name' => 'Hosting', 'total' => '100.00', 'base_amount' => '84.75', 'tax_amount' => '15.25', 'is_addon' => false]])]);
        $this->getJson('/api/payments')->assertUnauthorized();
        $this->getJson('/api/payments/1')->assertUnauthorized();
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $invoice = $this->postJson('/api/subscriptions/'.$id.'/payment-invoice')->assertOk()->json('subscription.invoice_id');
        for ($index = 0; $index < 11; $index++) {
            $this->postJson('/api/payments', array_replace($this->payload($invoice), ['amount' => '1.00']))->assertCreated();
        }
        $paymentId = DB::table('payments')->min('id');
        $this->actingAs($owner, 'sanctum');
        $this->getJson('/api/payments?per_page=10&page=2')->assertOk()->assertJsonPath('total', 11)->assertJsonCount(1, 'data');
        $this->getJson('/api/payments?search=PAY-'.str_pad((string) $paymentId, 6, '0', STR_PAD_LEFT))->assertOk()->assertJsonPath('total', 1);
        $this->getJson('/api/payments?search=Example')->assertOk()->assertJsonPath('total', 11);
        $this->getJson('/api/payments?search=missing')->assertOk()->assertJsonPath('total', 0);
        $this->getJson('/api/payments/'.$paymentId)->assertOk()->assertJsonPath('payment.items.0.name', 'Hosting')->assertJsonPath('payment.items.0.tax_cents', 1525)->assertJsonPath('payment.subtotal_cents', 8475)->assertJsonPath('payment.paid_cents', 1100)->assertJsonPath('payment.balance_cents', 8900)->assertJsonMissingPath('payment.request_hash');
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->getJson('/api/payments')->assertOk()->assertJsonPath('total', 0);
        $this->getJson('/api/payments/'.$paymentId)->assertNotFound();
        $this->getJson('/api/payments?per_page=1000')->assertUnprocessable();
    }

    public function test_receipt_uses_current_company_and_linked_customer_details_instead_of_the_recording_admin(): void
    {
        $subscription = $this->subscription();
        $owner = User::findOrFail(DB::table('subscriptions')->where('id', $subscription)->value('user_id'));
        $owner->update(['name' => 'Current Payer', 'phone' => '9000012345']);
        DB::table('user_details')->insert([
            'user_id' => $owner->id, 'business_name' => 'Payer Business', 'address' => 'Payer Street',
            'city' => 'Chennai', 'state' => 'Tamil Nadu', 'pincode' => '600001', 'country' => 'India',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $company = Company::factory()->create(['full_name' => 'Current Company', 'email' => 'accounts@example.test', 'site_title' => 'Current Brand', 'logo_path' => 'companies/receipt.png']);
        $this->actingAs(User::factory()->create(['role' => 'admin', 'name' => 'Recording Admin']), 'sanctum');
        $invoice = $this->postJson('/api/subscriptions/'.$subscription.'/payment-invoice')->assertOk()->json('subscription.invoice_id');
        DB::table('invoices')->where('id', $invoice)->update(['customer_name' => 'Old Billing Name', 'customer_address' => 'Old Billing Address', 'customer_email' => 'old@example.test']);
        $payment = $this->postJson('/api/payments', $this->payload($invoice))->assertCreated()->json('payment.id');

        $this->getJson('/api/payments/'.$payment)->assertOk()
            ->assertJsonPath('payment.payer.name', 'Current Payer')
            ->assertJsonPath('payment.payer.business_name', 'Payer Business')
            ->assertJsonPath('payment.payer.address', 'Payer Street, Chennai, Tamil Nadu, 600001, India')
            ->assertJsonPath('payment.payer.email', $owner->email)
            ->assertJsonPath('payment.payer.phone', '9000012345')
            ->assertJsonMissingPath('payment.payer.password');
        $this->getJson('/api/invoices/'.$invoice)->assertOk()
            ->assertJsonPath('invoice.company.full_name', 'Current Company')
            ->assertJsonPath('invoice.company.email', 'accounts@example.test')
            ->assertJsonPath('invoice.company.site_title', 'Current Brand')
            ->assertJsonPath('invoice.company_logo_url', fn ($url): bool => str_contains($url, '/api/company/images/logo?'));

        $owner->update(['name' => 'Updated Payer']);
        $company->update(['full_name' => 'Updated Company']);
        $this->getJson('/api/payments/'.$payment)->assertOk()->assertJsonPath('payment.payer.name', 'Updated Payer');
        $this->getJson('/api/invoices/'.$invoice)->assertOk()->assertJsonPath('invoice.company.full_name', 'Updated Company');

        DB::table('payments')->where('id', $payment)->update(['subscription_id' => null]);
        $this->getJson('/api/payments/'.$payment)->assertOk()
            ->assertJsonPath('payment.payer.name', 'Old Billing Name')
            ->assertJsonPath('payment.payer.address', 'Old Billing Address');
    }

    public function test_billing_visibility_is_based_on_ownership_even_with_all_module_permissions(): void
    {
        $first = $this->subscription();
        $second = $this->subscription();
        $owner = User::findOrFail(DB::table('subscriptions')->where('id', $first)->value('user_id'));
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin, 'sanctum');
        $ownInvoice = $this->postJson('/api/subscriptions/'.$first.'/payment-invoice')->assertOk()->json('subscription.invoice_id');
        $otherInvoice = $this->postJson('/api/subscriptions/'.$second.'/payment-invoice')->assertOk()->json('subscription.invoice_id');
        $ownPayment = $this->postJson('/api/payments', $this->payload($ownInvoice))->assertCreated()->json('payment.id');
        $otherPayment = $this->postJson('/api/payments', $this->payload($otherInvoice))->assertCreated()->json('payment.id');
        DB::table('roles')->where('name', 'user')->update(['modules' => '["*"]']);
        DB::table('invoices')->where('id', $otherInvoice)->update(['customer_name' => 'Private Other Customer', 'customer_email' => $owner->email]);

        $this->actingAs($owner, 'sanctum');
        $this->getJson('/api/invoices?per_page=10')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $ownInvoice);
        $this->getJson('/api/invoices?search=Private')->assertOk()->assertJsonPath('total', 0);
        $this->getJson('/api/payments')->assertOk()->assertJsonPath('total', 1)->assertJsonPath('data.0.id', $ownPayment);
        $this->getJson('/api/payments?search=Private')->assertOk()->assertJsonPath('total', 0);
        $this->getJson('/api/invoices/'.$ownInvoice)->assertOk();
        $this->getJson('/api/invoices/'.$otherInvoice)->assertNotFound();
        $this->getJson('/api/payments/'.$otherPayment)->assertNotFound();
        $this->getJson('/api/subscriptions/'.$second)->assertOk()->assertJsonCount(0, 'subscription.payments');
        $this->postJson('/api/invoices/'.$otherInvoice.'/send', [])->assertNotFound();
        $this->postJson('/api/payments', $this->payload($otherInvoice))->assertForbidden();

        foreach ([$admin, User::factory()->create(['role' => 'super_admin'])] as $administrator) {
            $this->actingAs($administrator, 'sanctum');
            $this->getJson('/api/invoices')->assertOk()->assertJsonPath('total', 2);
            $this->getJson('/api/payments')->assertOk()->assertJsonPath('total', 2);
            $this->getJson('/api/invoices/'.$otherInvoice)->assertOk();
            $this->getJson('/api/payments/'.$otherPayment)->assertOk();
        }
    }

    public function test_manual_and_renewal_invoices_remain_visible_only_to_the_customer(): void
    {
        $subscription = $this->subscription();
        $record = DB::table('subscriptions')->where('id', $subscription)->first();
        $owner = User::findOrFail($record->user_id);
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $invoices = [];
        foreach (['Manual', 'Renewal'] as $name) {
            $invoice = $this->postJson('/api/invoices', [
                'request_id' => (string) Str::uuid(), 'customer_name' => $name,
                'customer_email' => $owner->email, 'issued_on' => '2026-12-22',
                'items' => [['description' => 'Service', 'quantity' => 1, 'unit_price' => '100.00']],
            ])->assertCreated()->json('invoice.id');
            $invoices[] = $invoice;
            $this->postJson('/api/payments', $this->payload($invoice))->assertCreated();
        }
        DB::table('checkout_requests')->where('id', $record->checkout_request_id)->update([
            'renewal_subscription_id' => $subscription, 'renewal_invoice_id' => $invoices[1],
        ]);
        DB::table('invoices')->where('id', $invoices[1])->update(['customer_email' => 'different@example.test']);
        $this->actingAs($owner, 'sanctum');
        $this->getJson('/api/invoices')->assertOk()->assertJsonPath('total', 2);
        $this->getJson('/api/payments')->assertOk()->assertJsonPath('total', 2);
        foreach ($invoices as $invoice) {
            $this->getJson('/api/invoices/'.$invoice)->assertOk();
        }
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->getJson('/api/invoices')->assertOk()->assertJsonPath('total', 0);
        $this->getJson('/api/payments')->assertOk()->assertJsonPath('total', 0);
        foreach ($invoices as $invoice) {
            $this->getJson('/api/invoices/'.$invoice)->assertNotFound();
        }
    }
}
