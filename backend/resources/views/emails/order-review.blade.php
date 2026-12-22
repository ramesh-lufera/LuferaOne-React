<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{{ $subject }}</title></head>
<body style="margin:0;background:#f5f5f5;color:#000;font-family:Arial,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f5f5;">
    <tr><td align="center" style="padding:21px 12px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border:1px solid #dfdfdf;border-radius:8px;">
            <tr><td align="center" style="padding:22px 20px;border-bottom:1px solid #eaeaea;">
                @if ($logoMime)
                    <img src="{{ $message->embedData($logo, 'order-review-logo', $logoMime) }}" width="{{ $logoWidth }}" height="{{ $logoHeight }}" alt="{{ $companyName }}" style="display:block;max-width:100%;height:auto;">
                @else
                    <span style="color:#006e70;font-size:28px;font-weight:bold;">{{ $companyName }}</span>
                @endif
            </td></tr>
            <tr><td style="padding:32px 40px 46px;font-size:15px;line-height:24px;">
                <h1 style="margin:0 0 17px;font-size:20px;line-height:28px;font-weight:500;color:{{ $headingColor ?? '#000000' }};">{{ $subject }}</h1>
                <p style="margin:0 0 15px;">Hello <strong>{{ $name }}</strong>,</p>
                <p style="margin:0 0 20px;">@yield('introduction')</p>
                <table width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #eaeaea;border-collapse:collapse;font-size:14px;line-height:23px;">
                    @foreach ($details as $label => $value)
                        <tr><th scope="row" align="left" width="50%" style="padding:8px;vertical-align:top;">{{ $label }}</th><td style="padding:8px;vertical-align:top;overflow-wrap:anywhere;">{{ $value }}</td></tr>
                    @endforeach
                </table>
                <p style="margin:20px 0 0;">@yield('status')</p>
                <table role="presentation" align="center" cellspacing="0" cellpadding="0" style="margin:30px auto;">
                    <tr><td align="center" bgcolor="{{ $buttonBackground }}" style="background-color:{{ $buttonBackground }};border-radius:4px;">
                        <a href="{{ $actionUrl }}" style="display:inline-block;padding:12px 28px;color:{{ $buttonText }};font-size:15px;line-height:24px;font-weight:bold;text-decoration:none;">@yield('action')</a>
                    </td></tr>
                </table>
                <p style="margin:0;">@yield('closing')</p>
            </td></tr>
            <tr><td align="center" style="padding:20px;border-top:1px solid #eaeaea;color:#747986;font-size:12px;line-height:18px;">
                @yield('reason')<br>
                &copy; {{ $year }} {{ $companyName }}. All rights reserved.
            </td></tr>
        </table>
    </td></tr>
</table>
</body>
</html>
