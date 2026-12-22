<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{{ $subject }}</title></head>
<body style="margin:0;background:#f5f5f5;color:#000;font-family:Arial,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f5f5;">
    <tr><td align="center" style="padding:15px 12px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background:#fff;border:1px solid #dfdfdf;border-radius:8px;">
            <tr><td align="center" style="padding:20px;border-bottom:1px solid #eaeaea;">
                @if ($logoMime)
                    <img src="{{ $message->embedData($logo, 'cart-logo', $logoMime) }}" width="{{ $logoWidth }}" height="{{ $logoHeight }}" alt="{{ $companyName }}" style="display:block;max-width:100%;height:auto;">
                @else
                    <span style="color:#006e70;font-size:28px;font-weight:bold;">{{ $companyName }}</span>
                @endif
            </td></tr>
            <tr><td style="padding:29px 36px 41px;font-size:14px;line-height:21px;">
                <h1 style="margin:0 0 15px;font-size:18px;line-height:24px;font-weight:500;">{{ $subject }}</h1>
                <p style="margin:0 0 14px;">Hello <strong>{{ $name }}</strong>,</p>
                <p style="margin:0 0 20px;">@yield('introduction')</p>
                <table width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #eaeaea;border-collapse:collapse;font-size:13px;line-height:18.5px;">
                    @foreach ($details as $label => $value)
                        <tr><th scope="row" align="left" width="40%" style="padding:8px;vertical-align:top;">{{ $label }}</th><td style="padding:8px;vertical-align:top;overflow-wrap:anywhere;">{{ $value }}</td></tr>
                    @endforeach
                </table>
                @yield('status')
                <table role="presentation" align="center" cellspacing="0" cellpadding="0" style="margin:28px auto 26px;">
                    <tr><td align="center" bgcolor="{{ $buttonBackground }}" style="background-color:{{ $buttonBackground }};border-radius:4px;">
                        <a href="{{ $ordersUrl }}" style="display:inline-block;padding:11px 25px;color:{{ $buttonText }};font-size:14px;line-height:21px;font-weight:bold;text-decoration:none;">@yield('action')</a>
                    </td></tr>
                </table>
                <p style="margin:0;">@yield('closing')</p>
            </td></tr>
            <tr><td align="center" style="padding:18px;border-top:1px solid #eaeaea;color:#747986;font-size:11px;line-height:16px;">
                @yield('reason')<br>
                &copy; {{ $year }} {{ $companyName }}. All rights reserved.
            </td></tr>
        </table>
    </td></tr>
</table>
</body>
</html>
