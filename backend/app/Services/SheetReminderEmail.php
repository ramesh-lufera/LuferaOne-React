<?php

namespace App\Services;

use App\Models\Company;
use App\Models\Sheet;
use Carbon\CarbonImmutable;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;

class SheetReminderEmail
{
    public function __construct(private SignupEmail $email) {}

    public function send(Sheet $sheet, array $cells, int $rowNumber, ?string $origin, bool $upcoming = false): bool
    {
        try {
            $reminder = $cells[0];
            $company = Company::where('profile_key', 'shared')->first();
            $disk = Storage::disk('local');
            $logo = $company?->logo_path && $disk->exists($company->logo_path) ? $disk->get($company->logo_path) : null;
            $size = $logo ? getimagesizefromstring($logo) : false;
            $scale = $size ? min(220 / $size[0], 48 / $size[1], 1) : 1;
            $this->email->signupMailer()->send('emails.sheet-reminder', [
                ...$this->email->emailBranding(),
                'logo' => $logo,
                'logoMime' => $size['mime'] ?? null,
                'logoWidth' => $size ? max(1, (int) round($size[0] * $scale)) : null,
                'logoHeight' => $size ? max(1, (int) round($size[1] * $scale)) : null,
                'companyName' => $company?->full_name ?? 'Company logo',
                'upcoming' => $upcoming,
                'sheetName' => $sheet->name,
                'rowNumber' => $rowNumber,
                'reminderTime' => CarbonImmutable::parse($reminder['reminderAt'])->setTimezone($reminder['reminderTimezone'] ?? config('app.reminder_timezone', 'Asia/Kolkata'))->format('d M Y, h:i A T'),
                'note' => $reminder['reminderNote'] ?? '',
                'sheetUrl' => $this->email->frontendOrigin($origin).'/sheet?id='.$sheet->id,
            ], function (Message $message) use ($sheet, $reminder, $upcoming): void {
                $message->to($reminder['reminderEmail'])->subject(($upcoming ? 'Upcoming reminder: ' : 'Reminder created: ').$sheet->name);
            });

            return true;
        } catch (\Throwable $error) {
            Log::warning('Unable to send sheet reminder email.', ['sheet_id' => $sheet->id, 'exception_type' => $error::class]);

            return false;
        }
    }
}
