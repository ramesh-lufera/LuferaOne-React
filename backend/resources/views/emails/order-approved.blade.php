@extends('emails.order-review')

@section('introduction', 'Your order has been approved by the admin. Here are the details:')
@section('status', 'You can now access your purchased service from your dashboard.')
@section('action', 'View My Orders')
@section('closing', 'If you have any questions, feel free to reply to this email.')

@section('reason')
    You're receiving this email because your payment was approved at <strong>LuferaOne</strong>.
@endsection
