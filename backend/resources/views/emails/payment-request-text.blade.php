Payment Request Email

Hello {{ $name }},

User {{ $buyerName }} ({{ $buyerEmail }}) has sent a payment request. Order details are below:

@foreach ($details as $label => $value)
{{ $label }}: {{ $value }}
@endforeach

Review Payment Request: {{ $ordersUrl }}

Thank you,
LuferaOne

You're receiving this email because a user submitted a payment request.
© {{ $year }} {{ $companyName }}. All rights reserved.
