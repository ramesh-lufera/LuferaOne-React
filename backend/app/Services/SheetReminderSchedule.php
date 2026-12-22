<?php

namespace App\Services;

use App\Models\Sheet;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

class SheetReminderSchedule
{
    /** Synchronize while holding the sheet's database lock. */
    public function sync(Sheet $sheet, ?int $userId): void
    {
        $existing = DB::table('sheet_reminder_schedules')->where('sheet_id', $sheet->id)->get()->keyBy('row_id');
        $active = [];
        foreach ($sheet->content['rows'] ?? [] as $index => $cells) {
            $row = $cells[0] ?? [];
            if (empty($row['reminderAt'])) {
                continue;
            }
            $rowId = $row['rowId'] ?? 'legacy-'.$sheet->id.'-'.$index;
            $active[] = $rowId;
            $time = CarbonImmutable::parse($row['reminderAt'])->utc()->format('Y-m-d H:i:s');
            $email = $row['reminderEmail'] ?? null;
            $note = $row['reminderNote'] ?? '';
            $previous = $existing->get($rowId);
            if ($previous && $previous->reminder_at === $time && $previous->email === $email && ($previous->note ?? '') === $note) {
                continue;
            }
            if ($previous) {
                DB::table('sheet_reminder_notifications')->where('schedule_id', $previous->id)->delete();
            }
            DB::table('sheet_reminder_schedules')->updateOrInsert(['sheet_id' => $sheet->id, 'row_id' => $rowId], [
                'user_id' => $userId ?? $previous?->user_id ?? $sheet->created_by,
                'reminder_at' => $time, 'email' => $email, 'note' => $note,
                'email_sent_at' => null, 'notification_sent_at' => null,
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        DB::table('sheet_reminder_schedules')->where('sheet_id', $sheet->id)->whereNotIn('row_id', $active)->delete();
    }
}
