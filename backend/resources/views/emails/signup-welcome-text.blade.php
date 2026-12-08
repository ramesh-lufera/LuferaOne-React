Welcome, {{ $name }}!

We’re excited to have you on board at LuferaOne.

@if ($verified)
Your account has been successfully created and verified. You can now log in and start exploring our platform.
@else
A LuferaOne account was created for you. Contact the team that created your account for help getting access.
@endif

Go to Login: {{ $loginUrl }}

If you have any questions, feel free to reply to this email.

You’re receiving this email because your account has been successfully {{ $verified ? 'verified' : 'created' }}.
© {{ $year }} Lufera Infotech. All rights reserved.
