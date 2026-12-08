<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>{{ $title }}</title>
</head>
<body style="margin:0;background:#f4f4f4;font:14px Arial,sans-serif;color:#111827;">
    <table role="presentation" style="width:100%;max-width:640px;margin:32px auto;background:#fff;border-collapse:collapse;">
        <tr>
            <td bgcolor="{{ $headerColor }}" style="padding:20px;background-color:{{ $headerColor }};color:{{ $headerText }};font-size:22px;font-weight:bold;">Lufera Infotech</td>
        </tr>
        <tr>
            <td style="padding:20px;">
                @if ($bodyText !== '')
                    <p style="margin:0 0 24px;">{!! nl2br(e($bodyText)) !!}</p>
                @endif
                <h1 style="margin:0 0 20px;font-size:20px;">{{ $title }}</h1>
                <table style="width:100%;border-collapse:collapse;text-align:left;">
                    @foreach ($entries as $entry)
                        <tr>
                            <th scope="row" style="width:36%;padding:8px 12px 8px 0;vertical-align:top;overflow-wrap:anywhere;">{{ $entry['label'] }}</th>
                            <td style="padding:8px 0;vertical-align:top;overflow-wrap:anywhere;">{!! nl2br(e($entry['value'])) !!}</td>
                        </tr>
                    @endforeach
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
