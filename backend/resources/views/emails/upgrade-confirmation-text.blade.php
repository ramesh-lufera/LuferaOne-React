Upgrade Confirmation

Hello {{ $name }},

Thank you for your upgrade order! Here are the details of your order:

Plan: {{ $plan }}
Previous Plan: {{ $previousPlan }}
Receipt / Order ID: {{ $receipt }}
Duration: {{ $duration }}
Price: {{ $price }}
{{ $taxLabel }}: {{ $tax }}
Total Price: {{ $total }}
Existing Plan Balance: -{{ $credit }}
Amount To Pay: {{ $amountDue }}
Payment Status: {{ $paymentStatus }}

Your existing-plan balance is credit from {{ $unusedDays }} unused days of {{ $previousPlan }}.
@if ($active)
Your upgraded plan is now active. You can check your order details anytime in your dashboard.
@else
Your upgrade order has been received and is awaiting payment. Your previous plan has moved to Inactive Plans. Your upgraded plan can be activated when the upgrade order is approved.
@endif

View My Orders: {{ $ordersUrl }}

If you have any questions, feel free to reply to this email.

You’re receiving this email because you placed an upgrade order at LuferaOne.
© {{ $year }} {{ $companyName }}. All rights reserved.
