<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>Shared form</title>
</head>
<body>
    @if ($bodyText !== '')
        <p>{!! nl2br(e($bodyText)) !!}</p>
    @endif
    <p><a href="{{ $formUrl }}" style="overflow-wrap: anywhere;">{{ $formUrl }}</a></p>
</body>
</html>
