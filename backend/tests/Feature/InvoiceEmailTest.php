<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\User;
use App\Services\SignupEmail;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class InvoiceEmailTest extends TestCase
{
    use DatabaseMigrations;

    private function invoice(?string $email = 'customer@example.test'): int
    {
        return $this->postJson('/api/invoices', [
            'request_id' => (string) Str::uuid(), 'customer_name' => 'Invoice Customer',
            'customer_email' => $email, 'issued_on' => '2026-12-04',
            'items' => [['description' => 'Development <script>', 'quantity' => 2, 'unit_price' => '25.00']],
        ])->assertCreated()->json('invoice.id');
    }

    private function pdf(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('invoice.pdf', "%PDF-1.4\n1 0 obj<</Type /Catalog>>endobj\n%%EOF");
    }

    public function test_sends_formatted_invoice_and_the_supplied_pdf_to_the_entered_recipient(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        config(['cors.allowed_origins' => ['http://localhost:5173']]);
        $id = $this->invoice();
        DB::table('currencies')->update(['active' => false]);
        DB::table('currencies')->insert([
            'name' => 'Euro', 'code' => 'EUR', 'symbol' => '€', 'type' => 'Fiat', 'active' => true,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $pdf = $this->pdf();
        $contents = $pdf->getContent();
        $this->post('/api/invoices/'.$id.'/send', ['pdf' => $pdf, 'customer_email' => 'other@example.test'], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('message', 'Invoice emailed successfully to other@example.test.');
        $messages = Mail::mailer()->getSymfonyTransport()->messages();
        $this->assertCount(1, $messages);
        $message = $messages->first()->getOriginalMessage();
        $this->assertSame('other@example.test', $message->getTo()[0]->getAddress());
        $this->assertDatabaseHas('invoices', ['id' => $id, 'customer_email' => 'customer@example.test']);
        $this->assertSame('Invoice INV-0001', $message->getSubject());
        $this->assertStringContainsString('Dear <strong>Invoice Customer,</strong>', $message->getHtmlBody());
        $this->assertStringContainsString('€50.00', $message->getHtmlBody());
        $this->assertStringNotContainsString('₹', $message->getHtmlBody());
        $this->assertStringContainsString('Invoice Amount', $message->getHtmlBody());
        $this->assertStringContainsString('04/12/2026', $message->getHtmlBody());
        $this->assertStringContainsString('View Invoice', $message->getHtmlBody());
        $this->assertStringContainsString('href="http://localhost:5173/invoice-preview?id='.$id.'"', $message->getHtmlBody());
        $attachment = $message->getAttachments()[0];
        $this->assertSame('INV-0001.pdf', $attachment->getFilename());
        $this->assertSame('application/pdf', $attachment->getMediaType().'/'.$attachment->getMediaSubtype());
        $this->assertSame($contents, base64_decode($attachment->bodyToString()));
    }

    public function test_uses_embedded_company_logo_theme_colors_and_the_trusted_frontend_invoice_link(): void
    {
        Storage::fake('local');
        $logo = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOuUAAAAASUVORK5CYII=');
        Storage::disk('local')->put('companies/logo.png', $logo);
        Company::factory()->create(['full_name' => 'Example Company', 'logo_path' => 'companies/logo.png']);
        DB::table('theme_color_settings')->updateOrInsert(['id' => 1], ['palette_id' => 'custom', 'color' => '#ffcc00', 'focus' => '#e6b800', 'text' => '#000000']);
        config(['cors.allowed_origins' => ['https://app.example.test', 'https://billing.example.test']]);
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $id = $this->invoice();
        $this->withHeader('Origin', 'https://billing.example.test')->post('/api/invoices/'.$id.'/send', ['pdf' => $this->pdf()], ['Accept' => 'application/json'])->assertOk();
        $message = Mail::mailer()->getSymfonyTransport()->messages()->first()->getOriginalMessage();
        $html = $message->getHtmlBody();
        $this->assertStringContainsString('src="cid:', $html);
        $this->assertStringContainsString('alt="Example Company"', $html);
        $this->assertStringContainsString('background-color:#ffcc00', $html);
        $this->assertStringContainsString('color:#000000', $html);
        $this->assertStringContainsString('href="https://billing.example.test/invoice-preview?id='.$id.'"', $html);
        $this->assertStringContainsString('© '.now()->year.' Example Company.', html_entity_decode($html));
        $attachments = $message->getAttachments();
        $inline = array_values(array_filter($attachments, fn ($part) => $part->getDisposition() === 'inline'));
        $this->assertCount(1, $inline);
        $this->assertSame($logo, base64_decode($inline[0]->bodyToString()));
        $this->withHeader('Origin', 'https://untrusted.example.test')->post('/api/invoices/'.$id.'/send', ['pdf' => $this->pdf()], ['Accept' => 'application/json'])->assertOk();
        $html = Mail::mailer()->getSymfonyTransport()->messages()->last()->getOriginalMessage()->getHtmlBody();
        $this->assertStringContainsString('href="https://app.example.test/invoice-preview?id='.$id.'"', $html);
        $this->assertStringNotContainsString('untrusted.example.test', $html);
    }

    public function test_requires_authorization_customer_email_and_a_pdf(): void
    {
        $this->postJson('/api/invoices/1/send')->assertUnauthorized();
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $id = $this->invoice();
        $this->postJson('/api/invoices/'.$id.'/send')->assertUnprocessable()->assertJsonValidationErrors('pdf');
        $this->post('/api/invoices/'.$id.'/send', ['pdf' => UploadedFile::fake()->createWithContent('fake.pdf', 'not a PDF')], ['Accept' => 'application/json'])->assertUnprocessable();
        $missingEmailId = $this->invoice(null);
        $this->post('/api/invoices/'.$missingEmailId.'/send', ['pdf' => $this->pdf()], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('customer_email');
        $this->post('/api/invoices/'.$id.'/send', ['pdf' => $this->pdf(), 'customer_email' => 'invalid'], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('customer_email');
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->post('/api/invoices/'.$id.'/send', ['pdf' => $this->pdf()], ['Accept' => 'application/json'])->assertNotFound();
        $this->assertCount(0, Mail::mailer()->getSymfonyTransport()->messages());
    }

    public function test_sends_to_entered_email_without_a_saved_customer_email(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $id = $this->invoice(null);
        $this->post('/api/invoices/'.$id.'/send', ['pdf' => $this->pdf(), 'customer_email' => 'recipient@example.test'], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('message', 'Invoice emailed successfully to recipient@example.test.');
        $message = Mail::mailer()->getSymfonyTransport()->messages()->first()->getOriginalMessage();
        $this->assertSame('recipient@example.test', $message->getTo()[0]->getAddress());
    }

    public function test_subscription_owner_can_send_their_invoice(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $id = $this->invoice();
        $owner = User::factory()->create();
        $checkout = DB::table('checkout_requests')->insertGetId([
            'reference' => (string) Str::uuid(), 'user_id' => $owner->id, 'request_key' => (string) Str::uuid(), 'request_hash' => str_repeat('a', 64),
            'billing' => '{}', 'payment_method' => 'Bank Transfer', 'subtotal' => 50, 'discount' => 0, 'tax' => 0, 'total' => 50,
            'items' => '[]', 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'checkout_request_id' => $checkout, 'user_id' => $owner->id, 'invoice_id' => $id,
            'item_key' => 'products:hosting', 'name' => 'Plan', 'source_item' => '{}',
            'duration_value' => 1, 'duration_unit' => 'month', 'total' => 50,
            'components' => '[]', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $owner->update(['email' => 'updated@example.test']);
        $this->actingAs($owner, 'sanctum');
        $this->getJson('/api/invoices/'.$id)->assertOk()
            ->assertJsonPath('invoice.recipient_email', 'updated@example.test')
            ->assertJsonPath('invoice.customer_email', 'customer@example.test');
        $this->post('/api/invoices/'.$id.'/send', ['pdf' => $this->pdf()], ['Accept' => 'application/json'])->assertOk();
    }

    public function test_missing_active_currency_does_not_send_an_invoice(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $id = $this->invoice();
        DB::table('currencies')->update(['active' => false]);
        $this->post('/api/invoices/'.$id.'/send', ['pdf' => $this->pdf()], ['Accept' => 'application/json'])
            ->assertStatus(503);
        $this->assertCount(0, Mail::mailer()->getSymfonyTransport()->messages());
    }

    public function test_missing_mail_configuration_returns_an_actionable_error_without_sending(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $id = $this->invoice();
        config(['mail.default' => 'log', 'mail.mailers.smtp.username' => '', 'mail.mailers.smtp.password' => '']);
        $this->mock(SignupEmail::class, function ($mock): void {
            $mock->shouldNotReceive('signupMailer');
        });
        $this->post('/api/invoices/'.$id.'/send', ['pdf' => $this->pdf()], ['Accept' => 'application/json'])
            ->assertStatus(503)->assertJsonPath('code', 'INVOICE_EMAIL_NOT_CONFIGURED')
            ->assertJsonPath('message', 'Email sending is not configured. Ask an administrator to save the Username/Email and Gmail App Password on the Credentials page.');
    }

    public function test_mail_failures_do_not_report_success(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $id = $this->invoice();
        $this->mock(SignupEmail::class, function ($mock): void {
            $mock->shouldReceive('signupMailer')->once()->andThrow(new \RuntimeException('SMTP secret'));
        });
        $this->post('/api/invoices/'.$id.'/send', ['pdf' => $this->pdf()], ['Accept' => 'application/json'])
            ->assertStatus(503)->assertJsonPath('code', 'INVOICE_EMAIL_SEND_FAILED')
            ->assertJsonPath('message', 'Unable to send the invoice email. Check the email credentials on the Credentials page and try again.');
    }
}
