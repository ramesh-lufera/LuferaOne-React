Order Approved

Hello {{ $name }},

Your order has been approved by the admin. Here are the details:

@foreach ($details as $label => $value)
{{ $label }}: {{ $value }}
@endforeach

You can now access your purchased service from your dashboard.

View My Orders: {{ $actionUrl }}

If you have any questions, feel free to reply to this email.

You're receiving this email because your payment was approved at LuferaOne.
© {{ $year }} {{ $companyName }}. All rights reserved.
