@extends('emails.cart')

@section('introduction', 'Thank you for your purchase! Here are the details of your order:')

@section('status')
    <p style="margin:18px 0 0;">Your service will be activated shortly. You can check your order status anytime in your dashboard.</p>
@endsection

@section('action', 'View My Orders')

@section('closing', 'If you have any questions, feel free to reply to this email.')

@section('reason')
    You're receiving this email because you made a purchase at <strong>LuferaOne</strong>.
@endsection
