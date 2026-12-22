<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Sheet;
use App\Models\User;
use App\Services\SheetReminderEmail;
use App\Services\SignupEmail;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class SheetReminderEmailTest extends TestCase
{
    use DatabaseMigrations;

    public function test_emails_created_and_changed_reminders_without_resending_for_unrelated_saves(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        config(['cors.allowed_origins' => ['http://localhost:5173']]);
        Storage::fake('local');
        $logo = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOuUAAAAASUVORK5CYII=');
        Storage::disk('local')->put('companies/logo.png', $logo);
        Company::factory()->create(['full_name' => 'Example Company', 'logo_path' => 'companies/logo.png']);
        $sheet = Sheet::factory()->create(['name' => 'Client follow-ups']);
        $endpoint = '/api/sheets/'.$sheet->id;
        $content = ['headers' => ['Tasks', 'Client'], 'rows' => [[
            ['value' => '', 'rowId' => 'task-a', 'reminderAt' => '2027-01-01T12:00:00Z', 'reminderNote' => 'Call <client> & confirm', 'reminderEmail' => 'recipient@example.test', 'reminderTimezone' => 'Asia/Kolkata'],
            ['value' => 'Acme <script>'],
        ]]];
        $this->putJson($endpoint, ['version' => 0, 'content' => $content])->assertOk();
        $messages = Mail::mailer()->getSymfonyTransport()->messages();
        $this->assertCount(1, $messages);
        $message = $messages->first()->getOriginalMessage();
        $this->assertSame('recipient@example.test', $message->getTo()[0]->getAddress());
        $this->assertSame('Reminder created: Client follow-ups', $message->getSubject());
        $this->assertStringContainsString('Call &lt;client&gt; &amp; confirm', $message->getHtmlBody());
        $this->assertStringNotContainsString('Acme', $message->getHtmlBody());
        $this->assertStringNotContainsString('Row content', $message->getHtmlBody());
        $this->assertStringContainsString('alt="Example Company"', $message->getHtmlBody());
        $inline = $message->getAttachments();
        $this->assertCount(1, $inline);
        $this->assertSame('inline', $inline[0]->getDisposition());
        $this->assertSame($logo, base64_decode($inline[0]->bodyToString()));
        $this->assertStringContainsString('01 Jan 2027, 05:30 PM IST', $message->getHtmlBody());
        $this->assertSame('2027-01-01T12:00:00Z', $sheet->fresh()->content['rows'][0][0]['reminderAt']);
        $this->assertStringContainsString('http://localhost:5173/sheet?id='.$sheet->id, $message->getHtmlBody());

        $content['rows'][0][1]['value'] = 'Edited cell';
        $content['rows'][0][0]['reminderAt'] = '2027-01-01T12:00:00.000Z';
        $this->putJson($endpoint, ['version' => 1, 'content' => $content])->assertOk();
        $this->assertCount(1, $messages);
        $this->putJson($endpoint, ['version' => 0, 'content' => $content])->assertConflict();
        $this->assertCount(1, $messages);

        $content['rows'][0][0]['reminderEmail'] = 'changed@example.test';
        $this->putJson($endpoint, ['version' => 2, 'content' => $content])->assertOk();
        $this->assertCount(2, $messages);
        $this->assertSame('changed@example.test', $messages->last()->getOriginalMessage()->getTo()[0]->getAddress());
        $content['rows'][0][0]['reminderAt'] = null;
        $this->putJson($endpoint, ['version' => 3, 'content' => $content])->assertOk();
        $this->assertCount(2, $messages);
    }

    public function test_mail_failure_preserves_the_saved_version_and_can_be_retried(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $sheet = Sheet::factory()->create();
        $content = ['rows' => [[['value' => '', 'rowId' => 'a', 'reminderAt' => '2027-01-01T12:00:00Z', 'reminderEmail' => 'recipient@example.test']]]];
        $this->mock(SignupEmail::class, function ($mock): void {
            $mock->shouldReceive('signupMailer')->once()->andThrow(new \RuntimeException('SMTP unavailable'));
        });
        $this->putJson('/api/sheets/'.$sheet->id, ['version' => 0, 'content' => $content])
            ->assertStatus(503)->assertJsonPath('code', 'SHEET_REMINDER_EMAIL_SEND_FAILED');
        $this->assertSame(0, $sheet->fresh()->version);
        $this->assertNull($sheet->fresh()->content);
        $this->app->forgetInstance(SignupEmail::class);
        $this->putJson('/api/sheets/'.$sheet->id, ['version' => 0, 'content' => $content])->assertOk();
        $this->assertCount(1, Mail::mailer()->getSymfonyTransport()->messages());
    }

    public function test_scheduled_emails_use_the_saved_timezone_and_existing_reminders_use_the_local_fallback(): void
    {
        config(['app.reminder_timezone' => 'Asia/Kolkata']);
        $sheet = Sheet::factory()->create();
        $reminder = ['value' => '', 'reminderAt' => '2027-06-01T12:00:00Z', 'reminderEmail' => 'recipient@example.test'];
        $service = app(SheetReminderEmail::class);
        $this->assertTrue($service->send($sheet, [$reminder], 1, null, upcoming: true));
        $messages = Mail::mailer()->getSymfonyTransport()->messages();
        $this->assertStringContainsString('01 Jun 2027, 05:30 PM IST', $messages->last()->getOriginalMessage()->getHtmlBody());
        $reminder['reminderTimezone'] = 'Asia/Calcutta';
        $this->assertTrue($service->send($sheet, [$reminder], 1, null, upcoming: true));
        $this->assertStringContainsString('01 Jun 2027, 05:30 PM IST', $messages->last()->getOriginalMessage()->getHtmlBody());
        $reminder['reminderTimezone'] = 'America/New_York';
        $this->assertTrue($service->send($sheet, [$reminder], 1, null, upcoming: true));
        $this->assertStringContainsString('01 Jun 2027, 08:00 AM EDT', $messages->last()->getOriginalMessage()->getHtmlBody());
    }

    public function test_reminders_without_recipients_do_not_send_mail(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $sheet = Sheet::factory()->create();
        $this->putJson('/api/sheets/'.$sheet->id, ['version' => 0, 'content' => ['rows' => [[['value' => '', 'reminderAt' => '2027-01-01T12:00:00Z']]]]])->assertOk();
        $this->assertCount(0, Mail::mailer()->getSymfonyTransport()->messages());
    }
}
