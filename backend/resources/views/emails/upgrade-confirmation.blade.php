<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Upgrade Confirmation</title></head>
<body style="margin:0;background:#f4f4f4;color:#111111;font-family:Arial,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f4f4;">
    <tr><td align="center" style="padding:22px 12px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #dddddd;border-radius:8px;box-shadow:0 2px 5px #0000000d;">
            <tr><td align="center" style="padding:22px 20px;border-bottom:1px solid #e5e5e5;">
                @if ($logoMime)
                    <img src="{{ $message->embedData($logo, 'upgrade-logo', $logoMime) }}" width="{{ $logoWidth }}" height="{{ $logoHeight }}" alt="{{ $companyName }}" style="display:block;max-width:100%;height:auto;">
                @else
                    <span style="color:#006e70;font-size:28px;font-weight:bold;">{{ $companyName }}</span>
                @endif
            </td></tr>
            <tr><td style="padding:34px 40px 44px;font-size:14px;line-height:24px;">
                <h1 style="margin:0 0 18px;font-size:20px;line-height:28px;font-weight:500;">Upgrade Confirmation</h1>
                <p style="margin:0 0 16px;">Hello <strong>{{ $name }}</strong>,</p>
                <p style="margin:0 0 20px;">Thank you for your upgrade order! Here are the details of your order:</p>
                <table width="100%" cellspacing="0" cellpadding="8" style="border:1px solid #e5e5e5;border-collapse:collapse;font-size:14px;line-height:22px;">
                    <tbody>
                        @foreach (['Plan' => $plan, 'Previous Plan' => $previousPlan, 'Receipt / Order ID' => $receipt, 'Duration' => $duration, 'Price' => $price, $taxLabel => $tax, 'Total Price' => $total, 'Existing Plan Balance' => '−'.$credit, 'Amount To Pay' => $amountDue, 'Payment Status' => $paymentStatus] as $label => $value)
                            <tr><th scope="row" align="left" width="44%" style="padding:8px;vertical-align:top;font-weight:bold;">{{ $label }}</th><td style="padding:8px;vertical-align:top;overflow-wrap:anywhere;">{{ $value }}</td></tr>
                        @endforeach
                    </tbody>
                </table>
                <p style="margin:16px 0 0;color:#555555;font-size:13px;">Your existing-plan balance is credit from {{ $unusedDays }} unused days of {{ $previousPlan }}.</p>
                @if ($active)
                    <p style="margin:20px 0 0;">Your upgraded plan is now active. You can check your order details anytime in your dashboard.</p>
                @else
                    <p style="margin:20px 0 0;">Your upgrade order has been received and is awaiting payment. Your previous plan has moved to Inactive Plans. Your upgraded plan can be activated when the upgrade order is approved. You can check your order status anytime in your dashboard.</p>
                @endif
                <table role="presentation" align="center" cellspacing="0" cellpadding="0" style="margin:30px auto;">
                    <tr><td align="center" bgcolor="{{ $buttonBackground }}" style="background-color:{{ $buttonBackground }};border-radius:4px;">
                        <a href="{{ $ordersUrl }}" style="display:inline-block;padding:12px 28px;color:{{ $buttonText }};font-size:14px;font-weight:bold;text-decoration:none;">View My Orders</a>
                    </td></tr>
                </table>
                <p style="margin:0;">If you have any questions, feel free to reply to this email.</p>
            </td></tr>
            <tr><td align="center" style="padding:20px;border-top:1px solid #e5e5e5;color:#767676;font-size:12px;line-height:16px;">
                You’re receiving this email because you placed an upgrade order at <strong>LuferaOne</strong>.<br>
                &copy; {{ $year }} {{ $companyName }}. All rights reserved.
            </td></tr>
        </table>
    </td></tr>
</table>
</body>
</html>
