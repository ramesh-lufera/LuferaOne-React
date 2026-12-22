Purchase Confirmation

Hello {{ $name }},

Thank you for your purchase! Here are the details of your order:

@foreach ($details as $label => $value)
{{ $label }}: {{ $value }}
@endforeach

Your service will be activated shortly. You can check your order status anytime in your dashboard.

View My Orders: {{ $ordersUrl }}

If you have any questions, feel free to reply to this email.

You're receiving this email because you made a purchase at LuferaOne.
© {{ $year }} {{ $companyName }}. All rights reserved.
