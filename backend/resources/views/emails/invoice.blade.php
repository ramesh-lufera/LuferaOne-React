@php
    $companyName = $invoice['company']['full_name'] ?? 'LuferaOne';
@endphp
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Invoice {{ $invoice['invoice_number'] }}</title></head>
<body style="margin:0;background:#ffffff;color:#111111;font-family:Arial,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0">
    <tr><td align="center" style="padding:24px 10px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #dddddd;border-radius:8px;box-shadow:0 2px 5px #0000000d;">
            <tr><td align="center" style="padding:24px 20px;border-bottom:1px solid #e5e5e5;">
                @if ($logoMime)
                    <img src="{{ $message->embedData($logo, 'company-logo', $logoMime) }}" width="{{ $logoWidth }}" height="{{ $logoHeight }}" alt="{{ $companyName }}" style="display:block;max-width:100%;height:auto;">
                @else
                    <span style="font-size:26px;font-weight:bold;">{{ $companyName }}</span>
                @endif
            </td></tr>
            <tr><td style="padding:44px 40px 46px;font-size:14px;line-height:24px;">
                <p style="margin:0 0 16px;">Dear <strong>{{ $invoice['customer_name'] }},</strong></p>
                <p style="margin:0 0 20px;">Thank you for your business. Your invoice is attached to this email.</p>
                <table width="100%" cellspacing="0" cellpadding="8" style="border:1px solid #e5e5e5;border-collapse:collapse;font-size:14px;line-height:22px;">
                    <tbody>
                        <tr><th scope="row" align="left" width="58%" style="padding:8px;font-weight:bold;">Invoice Amount</th><td style="padding:8px;">{{ $currencySymbol }}{{ number_format((int) $invoice['total_cents'] / 100, 2) }}</td></tr>
                        <tr><th scope="row" align="left" style="padding:8px;font-weight:bold;">Invoice No</th><td style="padding:8px;">{{ $invoice['invoice_number'] }}</td></tr>
                        <tr><th scope="row" align="left" style="padding:8px;font-weight:bold;">Invoice Date</th><td style="padding:8px;">{{ \Illuminate\Support\Carbon::parse($invoice['issued_on'])->format('d/m/Y') }}</td></tr>
                    </tbody>
                </table>
                <p style="margin:20px 0 0;">Powered by LuferaOne.</p>
                <table role="presentation" align="center" cellspacing="0" cellpadding="0" style="margin:30px auto;">
                    <tr><td align="center" bgcolor="{{ $buttonBackground }}" style="background-color:{{ $buttonBackground }};border-radius:4px;">
                        <a href="{{ $invoiceUrl }}" style="display:inline-block;padding:12px 28px;color:{{ $buttonText }};font-size:14px;font-weight:bold;text-decoration:none;">View Invoice</a>
                    </td></tr>
                </table>
                <p style="margin:0;">If you have any questions, feel free to reply to this email.</p>
            </td></tr>
            <tr><td align="center" style="padding:18px 20px;border-top:1px solid #e5e5e5;color:#767676;font-size:12px;line-height:18px;">
                &copy; {{ $year }} {{ $companyName }}. All rights reserved.
            </td></tr>
        </table>
    </td></tr>
</table>
</body>
</html>
