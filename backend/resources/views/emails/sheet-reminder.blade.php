<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>{{ $upcoming ? 'Upcoming reminder' : 'Reminder created' }}</title></head>
<body style="margin:0;background:#f5f6fa;font-family:Arial,sans-serif;color:#202c34;">
<table role="presentation" style="width:100%;max-width:600px;margin:24px auto;background:#fff;border-radius:12px;padding:28px;"><tr><td>
@if ($logo)
<img src="{{ $message->embedData($logo, 'logo', $logoMime) }}" alt="{{ $companyName }}" style="display:block;margin-bottom:24px;" width="{{ $logoWidth }}" height="{{ $logoHeight }}">
@endif
<h1 style="font-size:24px;">{{ $upcoming ? 'Upcoming reminder' : 'Reminder created' }}</h1>
<p>{{ $upcoming ? 'Your reminder is coming up for' : 'A reminder has been created for' }} <strong>{{ $sheetName }}</strong>, row {{ $rowNumber }}.</p>
<p><strong>Reminder time:</strong> {{ $reminderTime }}</p>
<h2 style="font-size:18px;">Reminder notes</h2>
<p style="white-space:pre-wrap;">{{ $note !== '' ? $note : 'No notes provided.' }}</p>
<p style="margin-top:24px;"><a href="{{ $sheetUrl }}" style="display:inline-block;padding:12px 18px;border-radius:6px;background:{{ $buttonBackground }};color:{{ $buttonText }};text-decoration:none;">Open sheet</a></p>
<p style="color:#647681;font-size:12px;">Sign in with an account that has access to this sheet to view it.</p>
</td></tr></table>
</body></html>
    