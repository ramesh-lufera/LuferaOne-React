<?php

namespace App\Http\Controllers;

use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SheetReminderNotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['before' => ['sometimes', 'integer', 'min:1']]);
        $query = DB::table('sheet_reminder_notifications as n')
            ->join('sheet_reminder_schedules as r', 'r.id', 'n.schedule_id')
            ->join('sheets as s', 's.id', 'r.sheet_id')
            ->where('n.user_id', $request->user()->id)->whereNull('n.viewed_at');
        $total = $query->count();
        $items = $query->when($data['before'] ?? null, fn ($query, $before) => $query->where('n.id', '<', $before))
            ->orderByDesc('n.id')->limit(20)
            ->get(['n.id', 'n.created_at', 'r.reminder_at', 'r.note', 'r.sheet_id', 's.name as sheet_name'])
            ->map(fn (object $row): array => [
                ...get_object_vars($row),
                'created_at' => CarbonImmutable::parse($row->created_at, 'UTC')->toISOString(),
                'reminder_at' => CarbonImmutable::parse($row->reminder_at, 'UTC')->toISOString(),
            ]);

        return response()->json(['notifications' => $items, 'total' => $total])->header('Cache-Control', 'private, no-store');
    }

    public function viewed(Request $request): JsonResponse
    {
        $data = $request->validate(['ids' => ['required', 'array', 'max:100'], 'ids.*' => ['integer', 'min:1']]);
        DB::table('sheet_reminder_notifications')->where('user_id', $request->user()->id)
            ->whereIn('id', $data['ids'])->whereNull('viewed_at')->update(['viewed_at' => now()]);

        return response()->json(['message' => 'Reminder notifications marked as viewed.']);
    }
}
