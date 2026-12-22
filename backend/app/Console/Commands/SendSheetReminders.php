<?php

namespace App\Console\Commands;

use App\Models\Sheet;
use App\Models\User;
use App\Services\SheetReminderEmail;
use App\Services\SheetReminderSchedule;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class SendSheetReminders extends Command
{
    protected $signature = 'sheets:send-reminders';

    protected $description = 'Create one-hour reminder notifications and send ten-minute reminder emails';

    public function handle(SheetReminderSchedule $schedules, SheetReminderEmail $email): int
    {
        $sent = 0;
        $notifications = 0;
        $failures = 0;
        // Includes existing reminders saved before this scheduler was installed.
        Sheet::whereNotNull('content')->select('id')->chunkById(100, function ($sheets) use ($schedules, $email, &$sent, &$notifications, &$failures): void {
            foreach ($sheets as $record) {
                DB::transaction(function () use ($record, $schedules, $email, &$sent, &$notifications, &$failures): void {
                    $sheet = Sheet::whereKey($record->id)->lockForUpdate()->first();
                    if (! $sheet) {
                        return;
                    }
                    $schedules->sync($sheet, null);
                    $now = CarbonImmutable::now('UTC');
                    $due = DB::table('sheet_reminder_schedules')->where('sheet_id', $sheet->id)
                        ->where('reminder_at', '>', $now)->where('reminder_at', '<=', $now->addHour())
                        ->lockForUpdate()->get();
                    foreach ($due as $reminder) {
                        $changes = [];
                        if ($reminder->notification_sent_at === null) {
                            $recipient = filled($reminder->email) ? User::whereRaw('LOWER(email) = ?', [mb_strtolower($reminder->email)])->value('id') : null;
                            foreach (array_unique(array_filter([$reminder->user_id, $recipient])) as $userId) {
                                DB::table('sheet_reminder_notifications')->insertOrIgnore([
                                    'schedule_id' => $reminder->id, 'user_id' => $userId, 'created_at' => $now,
                                ]);
                                $notifications++;
                            }
                            $changes['notification_sent_at'] = $now;
                        }
                        if ($reminder->email_sent_at === null && filled($reminder->email)
                            && CarbonImmutable::parse($reminder->reminder_at, 'UTC')->lessThanOrEqualTo($now->addMinutes(10))) {
                            $index = $sheet->taskRowIndex($reminder->row_id);
                            if ($index !== null && $email->send($sheet, $sheet->content['rows'][$index], $index + 1, null, upcoming: true)) {
                                $changes['email_sent_at'] = $now;
                                $sent++;
                            } else {
                                $failures++;
                            }
                        }
                        if ($changes !== []) {
                            DB::table('sheet_reminder_schedules')->where('id', $reminder->id)->update([...$changes, 'updated_at' => $now]);
                        }
                    }
                });
            }
        });
        $this->info("Emails sent: {$sent}; notifications created: {$notifications}; email failures: {$failures}.");

        return $failures ? self::FAILURE : self::SUCCESS;
    }
}
