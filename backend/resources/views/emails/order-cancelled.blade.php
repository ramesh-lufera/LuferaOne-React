@extends('emails.order-review', [
    'headingColor' => '#ff2020',
    'buttonBackground' => '#d92d2d',
    'buttonText' => '#ffffff',
])

@section('introduction')
    We regret to inform you that your order has been <strong style="color:#ff2020;">cancelled</strong> by the admin.<br>
    Here are the details:
@endsection

@section('status', 'If this was unexpected, please contact our support team for clarification.')
@section('action', 'Contact Support')

@section('closing')
    We're sorry for any inconvenience caused.
@endsection

@section('reason')
    You're receiving this email because your order was cancelled by the <strong>LuferaOne</strong>.
@endsection
