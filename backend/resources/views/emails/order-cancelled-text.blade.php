Order Cancelled

Hello {{ $name }},

We regret to inform you that your order has been cancelled by the admin.
Here are the details:

@foreach ($details as $label => $value)
{{ $label }}: {{ $value }}
@endforeach

If this was unexpected, please contact our support team for clarification.

Contact Support: {{ $actionUrl }}

We're sorry for any inconvenience caused.

You're receiving this email because your order was cancelled by the LuferaOne.
© {{ $year }} {{ $companyName }}. All rights reserved.
