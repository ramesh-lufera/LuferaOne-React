@extends('emails.cart')

@section('introduction')
    User <strong>{{ $buyerName }}</strong> (<a href="mailto:{{ $buyerEmail }}" style="color:#0066ff;text-decoration:underline;">{{ $buyerEmail }}</a>) has sent a payment request. Order details are below:
@endsection

@section('action', 'Review Payment Request')

@section('closing')
    Thank you,<br>
    <strong>LuferaOne</strong>
@endsection

@section('reason')
    You're receiving this email because a user submitted a payment request.
@endsection
