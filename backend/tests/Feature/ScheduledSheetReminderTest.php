<?php

namespace Tests\Feature;

use App\Models\Sheet;
use App\Models\User;
use App\Services\SheetReminderSchedule;
use App\Services\SignupEmail;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class ScheduledSheetReminderTest extends TestCase
{
    use DatabaseMigrations;

    private function reminder(User $creator, string $email): Sheet
    {
        return Sheet::factory()->create(['created_by' => $creator->id, 'name' => 'Tomorrow tasks', 'content' => ['rows' => [[
            ['value' => '', 'rowId' => 'task-a', 'reminderAt' => '2027-01-02T11:30:00.000Z', 'reminderEmail' => $email, 'reminderNote' => 'Call customer'],
        ]]]]);
    }

    public function test_notifies_both_users_at_one_hour_and_emails_at_ten_minutes_without_duplicates(): void
    {
        $creator = User::factory()->create(['role' => 'admin']);
        $recipient = User::factory()->create();
        $sheet = $this->reminder($creator, $recipient->email);
        $this->travelTo(now()->setDate(2027, 1, 2)->setTime(10, 29, 59));
        $this->artisan('sheets:send-reminders')->assertSuccessful();
        $this->assertDatabaseCount('sheet_reminder_notifications', 0);
        $this->assertCount(0, Mail::mailer()->getSymfonyTransport()->messages());
        $this->travelTo(now()->setTime(10, 30));
        $this->artisan('sheets:send-reminders')->assertSuccessful();
        $this->assertDatabaseCount('sheet_reminder_notifications', 2);
        foreach ([$creator, $recipient] as $user) {
            $this->actingAs($user, 'sanctum')->getJson('/api/sheets/reminder-notifications')
                ->assertOk()->assertJsonPath('total', 1)->assertJsonPath('notifications.0.sheet_id', $sheet->id);
        }
        $this->travelTo(now()->setTime(11, 19, 59));
        $this->artisan('sheets:send-reminders')->assertSuccessful();
        $this->assertCount(0, Mail::mailer()->getSymfonyTransport()->messages());
        $this->travelTo(now()->setTime(11, 20));
        $this->artisan('sheets:send-reminders')->assertSuccessful();
        $messages = Mail::mailer()->getSymfonyTransport()->messages();
        $this->assertCount(1, $messages);
        $message = $messages->first()->getOriginalMessage();
        $this->assertSame($recipient->email, $message->getTo()[0]->getAddress());
        $this->assertSame('Upcoming reminder: Tomorrow tasks', $message->getSubject());
        $this->assertStringContainsString('Call customer', $message->getHtmlBody());
        $this->artisan('sheets:send-reminders')->assertSuccessful();
        $this->assertCount(1, $messages);
        $this->assertDatabaseCount('sheet_reminder_notifications', 2);
    }

    public function test_same_creator_and_recipient_get_one_notification_and_read_state_is_private(): void
    {
        $creator = User::factory()->create(['role' => 'admin']);
        $other = User::factory()->create(['role' => 'admin']);
        $this->reminder($creator, $creator->email);
        $this->travelTo(now()->setDate(2027, 1, 2)->setTime(10, 30));
        $this->artisan('sheets:send-reminders')->assertSuccessful();
        $this->assertDatabaseCount('sheet_reminder_notifications', 1);
        $id = DB::table('sheet_reminder_notifications')->value('id');
        $this->actingAs($other, 'sanctum')->getJson('/api/sheets/reminder-notifications')->assertOk()->assertJsonPath('total', 0);
        $this->postJson('/api/sheets/reminder-notifications/viewed', ['ids' => [$id]])->assertOk();
        $this->assertDatabaseHas('sheet_reminder_notifications', ['id' => $id, 'viewed_at' => null]);
        $this->actingAs($creator, 'sanctum')->postJson('/api/sheets/reminder-notifications/viewed', ['ids' => [$id]])->assertOk();
        $this->getJson('/api/sheets/reminder-notifications')->assertOk()->assertJsonPath('total', 0);
    }

    public function test_rescheduling_and_removing_reminders_cancel_pending_deliveries_and_old_notifications(): void
    {
        $creator = User::factory()->create(['role' => 'admin']);
        $sheet = $this->reminder($creator, $creator->email);
        $this->travelTo(now()->setDate(2027, 1, 2)->setTime(10, 30));
        $this->artisan('sheets:send-reminders')->assertSuccessful();
        $this->assertDatabaseCount('sheet_reminder_notifications', 1);
        $content = $sheet->content;
        $content['rows'][0][0]['reminderAt'] = '2027-01-03T11:30:00Z';
        $sheet->content = $content;
        $sheet->save();
        $this->travelTo(now()->setTime(11, 20));
        $this->artisan('sheets:send-reminders')->assertSuccessful();
        $this->assertDatabaseCount('sheet_reminder_notifications', 0);
        $this->assertCount(0, Mail::mailer()->getSymfonyTransport()->messages());
        $content['rows'][0][0]['reminderAt'] = null;
        $sheet->content = $content;
        $sheet->save();
        $this->artisan('sheets:send-reminders')->assertSuccessful();
        $this->assertDatabaseCount('sheet_reminder_schedules', 0);
    }

    public function test_failed_email_is_retried_and_an_offline_cron_catches_up_before_the_due_time(): void
    {
        $creator = User::factory()->create(['role' => 'admin']);
        $this->reminder($creator, 'recipient@example.test');
        $this->travelTo(now()->setDate(2027, 1, 2)->setTime(11, 22));
        $this->mock(SignupEmail::class, function ($mock): void {
            $mock->shouldReceive('signupMailer')->once()->andThrow(new \RuntimeException('SMTP offline'));
        });
        $this->artisan('sheets:send-reminders')->assertFailed();
        $this->assertDatabaseHas('sheet_reminder_schedules', ['email_sent_at' => null]);
        $this->assertDatabaseCount('sheet_reminder_notifications', 1);
        $this->app->forgetInstance(SignupEmail::class);
        $this->artisan('sheets:send-reminders')->assertSuccessful();
        $this->assertCount(1, Mail::mailer()->getSymfonyTransport()->messages());
    }

    public function test_expired_reminders_do_not_send_stale_alerts_and_notifications_require_access(): void
    {
        $creator = User::factory()->create(['role' => 'admin']);
        $this->reminder($creator, $creator->email);
        $this->travelTo(now()->setDate(2027, 1, 2)->setTime(11, 31));
        $this->artisan('sheets:send-reminders')->assertSuccessful();
        $this->assertCount(0, Mail::mailer()->getSymfonyTransport()->messages());
        $this->assertDatabaseCount('sheet_reminder_notifications', 0);
        $this->getJson('/api/sheets/reminder-notifications')->assertUnauthorized();
        $this->actingAs(User::factory()->create(), 'sanctum')->getJson('/api/sheets/reminder-notifications')->assertOk()->assertJsonPath('total', 0);
    }

    public function test_sync_keeps_the_reminder_creator_when_other_users_edit_unrelated_cells(): void
    {
        $creator = User::factory()->create(['role' => 'admin']);
        $editor = User::factory()->create(['role' => 'admin']);
        $sheet = $this->reminder($creator, 'recipient@example.test');
        $schedules = app(SheetReminderSchedule::class);
        $schedules->sync($sheet, $creator->id);
        $schedules->sync($sheet, $editor->id);
        $this->assertDatabaseHas('sheet_reminder_schedules', ['user_id' => $creator->id]);
    }
}
