<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreSheetRequest;
use App\Models\Sheet;
use App\Models\SheetAttachment;
use App\Models\SheetComment;
use App\Services\SheetColumnTypes;
use App\Services\SheetReminderEmail;
use App\Services\SheetReminderSchedule;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class SheetController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'search' => ['nullable', 'string', 'max:255'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', Rule::in([10, 20, 50])],
        ]);
        $sheets = Sheet::query()->select('id', 'name', 'created_at', 'updated_at')
            ->when($data['search'] ?? '', fn (Builder $query, string $search): Builder => $query->where('name', 'like', '%'.$search.'%'))
            ->orderByDesc('id')->paginate($data['per_page'] ?? 10);

        return response()->json($sheets);
    }

    public function store(StoreSheetRequest $request): JsonResponse
    {
        $sheet = new Sheet($request->validated());
        $sheet->created_by = $request->user()->id;
        $sheet->save();
        request()->attributes->set('activity_entity_id', $sheet->id);

        return response()->json(['sheet' => $sheet->only(['id', 'name', 'created_at']), 'message' => 'Sheet created successfully.'], 201);
    }

    public function show(Sheet $sheet): JsonResponse
    {
        return response()->json([
            'sheet' => $sheet->only(['id', 'name', 'content', 'version', 'updated_at']),
            'row_activity' => [
                'comments' => SheetComment::where('sheet_id', $sheet->id)->selectRaw('row_id, COUNT(*) as total')->groupBy('row_id')->pluck('total', 'row_id'),
                'attachments' => SheetAttachment::where('sheet_id', $sheet->id)->selectRaw('row_id, COUNT(*) as total')->groupBy('row_id')->pluck('total', 'row_id'),
            ],
        ]);
    }

    public function rename(StoreSheetRequest $request, Sheet $sheet): JsonResponse
    {
        $sheet->update($request->validated());
        $request->attributes->set('activity_entity_id', $sheet->id);

        return response()->json(['sheet' => $sheet->only(['id', 'name', 'created_at', 'updated_at']), 'message' => 'Sheet renamed successfully.']);
    }

    public function destroy(Request $request, Sheet $sheet): JsonResponse
    {
        $request->attributes->set('activity_entity_id', $sheet->id);
        DB::transaction(function () use ($sheet): void {
            $lockedSheet = Sheet::whereKey($sheet->id)->lockForUpdate()->firstOrFail();
            $paths = SheetAttachment::where('sheet_id', $sheet->id)->pluck('path')->all();
            $lockedSheet->delete();
            DB::afterCommit(fn () => Storage::disk('local')->delete($paths));
        });

        return response()->json(['message' => 'Sheet deleted successfully.']);
    }

    private function contentRules(int $maxColumns = 51): array
    {
        return [
            'content' => ['required', 'array:rows,headers,columnWidths,columnSettings'],
            'content.rows' => ['required', 'array', 'list', 'min:1'],
            'content.rows.*' => ['required', 'array', 'list', 'min:1', 'max:'.$maxColumns],
            'content.rows.*.*' => ['required', 'array:value,bold,italic,underline,strikethrough,fontFamily,fontSize,color,backgroundColor,textAlign,rowId,locked,reminderAt,reminderNote,reminderEmail,reminderTimezone,attachmentId'],
            'content.rows.*.0.rowId' => ['sometimes', 'required', 'string', 'max:100', 'regex:/^[a-zA-Z0-9_-]+$/', 'distinct'],
            'content.rows.*.0.locked' => ['sometimes', 'boolean'],
            'content.rows.*.0.reminderAt' => ['sometimes', 'nullable', 'date'],
            'content.rows.*.0.reminderTimezone' => ['sometimes', 'nullable', 'timezone:ALL_WITH_BC'],
            'content.rows.*.0.reminderEmail' => ['sometimes', 'nullable', 'email', 'max:254'],
            'content.rows.*.0.reminderNote' => ['sometimes', 'nullable', 'string', 'max:1000'],
            'content.rows.*.*.value' => ['present', 'nullable', 'string'],
            'content.rows.*.*.attachmentId' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'content.rows.*.*.bold' => ['sometimes', 'boolean'],
            'content.rows.*.*.italic' => ['sometimes', 'boolean'],
            'content.rows.*.*.underline' => ['sometimes', 'boolean'],
            'content.rows.*.*.strikethrough' => ['sometimes', 'boolean'],
            'content.rows.*.*.fontFamily' => ['sometimes', Rule::in(['Arial', 'Georgia', 'Verdana'])],
            'content.rows.*.*.fontSize' => ['sometimes', 'integer', Rule::in([12, 14, 16, 18, 24])],
            'content.rows.*.*.color' => ['sometimes', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'content.rows.*.*.backgroundColor' => ['sometimes', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'content.rows.*.*.textAlign' => ['sometimes', Rule::in(['left', 'center', 'right'])],
            'content.columnSettings' => ['sometimes', 'array', 'list', 'max:'.$maxColumns],
            'content.columnSettings.*' => ['array:locked,hidden,type,options'],
            'content.columnSettings.*.type' => ['sometimes', Rule::in(SheetColumnTypes::TYPES)],
            'content.columnSettings.*.options' => ['sometimes', 'array', 'list', 'max:100'],
            'content.columnSettings.*.options.*' => ['required', 'string', 'max:255'],
            'content.columnSettings.*.locked' => ['sometimes', 'boolean'],
            'content.columnSettings.*.hidden' => ['sometimes', 'boolean'],
            'content.headers' => ['sometimes', 'array', 'list', 'min:1', 'max:'.$maxColumns],
            'content.columnWidths' => ['sometimes', 'array', 'list', 'min:1', 'max:'.$maxColumns],
            'content.columnWidths.*' => ['required', 'integer', 'min:120', 'max:1200'],
            'content.headers.*' => ['required', 'string', 'max:255'],
        ];
    }

    private function commentRules(): array
    {
        return [
            'comments' => ['sometimes', 'array', 'list'],
            'comments.*' => ['required', 'array:source_id,parent_source_id,row_id,body,created_at'],
            'comments.*.source_id' => ['required', 'string', 'max:100', 'distinct:strict'],
            'comments.*.parent_source_id' => ['present', 'nullable', 'string', 'max:100'],
            'comments.*.row_id' => ['required', 'string', 'max:100'],
            'comments.*.body' => ['required', 'string', 'max:5000'],
            'comments.*.created_at' => ['required', 'date'],
        ];
    }

    private function restoreComments(Sheet $sheet, array $comments): void
    {
        $sources = collect($comments)->keyBy('source_id');
        foreach ($comments as $comment) {
            abort_if($sheet->taskRowIndex($comment['row_id']) === null, 422, 'An imported comment refers to a missing row.');
            $seen = [$comment['source_id'] => true];
            $parent = $comment['parent_source_id'];
            while ($parent !== null) {
                abort_if(isset($seen[$parent]), 422, 'Imported comments contain a circular reply relationship.');
                $ancestor = $sources->get($parent);
                abort_unless($ancestor && $ancestor['row_id'] === $comment['row_id'], 422, 'An imported reply has a missing parent or belongs to a different row.');
                $seen[$parent] = true;
                $parent = $ancestor['parent_source_id'];
            }
        }
        $records = [];
        foreach ($comments as $comment) {
            $record = new SheetComment([
                'sheet_id' => $sheet->id, 'row_id' => $comment['row_id'],
                'body' => $comment['body'], 'user_id' => null,
            ]);
            $record->created_at = CarbonImmutable::parse($comment['created_at']);
            $record->updated_at = $record->created_at;
            $record->save();
            $records[$comment['source_id']] = $record;
        }
        foreach ($comments as $comment) {
            if ($comment['parent_source_id'] !== null) {
                $record = $records[$comment['source_id']];
                $record->timestamps = false;
                $record->parent_id = $records[$comment['parent_source_id']]->id;
                $record->save();
            }
        }
    }

    public function import(Request $request): JsonResponse
    {
        if (is_string($request->input('name'))) {
            $request->merge(['name' => trim($request->input('name'))]);
        }
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            ...$this->contentRules(),
            ...$this->commentRules(),
        ]);
        app(SheetColumnTypes::class)->validate($data['content']);
        $sheet = new Sheet(['name' => trim($data['name'])]);
        $sheet->content = $data['content'];
        $sheet->created_by = $request->user()->id;
        DB::transaction(function () use ($sheet, $data): void {
            $sheet->save();
            $this->restoreComments($sheet, $data['comments'] ?? []);
        });
        $request->attributes->set('activity_entity_id', $sheet->id);

        return response()->json(['sheet' => $sheet->only(['id', 'name', 'content', 'version']), 'message' => 'Sheet imported successfully.'], 201);
    }

    public function update(Request $request, Sheet $sheet, SheetReminderEmail $reminderEmail, SheetReminderSchedule $schedules): JsonResponse
    {
        $data = $request->validate([
            'version' => ['required', 'integer', 'min:0'],
            ...$this->contentRules(max(51, count($sheet->content['headers'] ?? []))),
            ...$this->commentRules(),
        ]);
        abort_unless($sheet->version === $data['version'], 409, 'This sheet changed in another session. Reload before saving again.');
        $incomingRows = collect($data['content']['rows'])->keyBy(fn (array $cells, int $index): string => $cells[0]['rowId'] ?? 'legacy-'.$sheet->id.'-'.$index);
        $oldSettings = $sheet->content['columnSettings'] ?? [];
        if (! array_key_exists('columnSettings', $data['content']) && $oldSettings) {
            $data['content']['columnSettings'] = $oldSettings;
        }
        app(SheetColumnTypes::class)->validate($data['content'], $sheet->id);
        foreach ($oldSettings as $column => $settings) {
            if (! ($settings['locked'] ?? false)) {
                continue;
            }
            $originalCount = count($sheet->content['rows'][0] ?? []);
            foreach ($data['content']['rows'] as $incomingRow) {
                abort_unless(count($incomingRow) === $originalCount, 422, 'Unlock columns before changing the column structure.');
            }
            foreach ($incomingRows as $rowId => $incomingRow) {
                if ($sheet->taskRowIndex((string) $rowId) === null) {
                    abort_unless(in_array($incomingRow[$column]['value'] ?? '', ['', null], true), 422, 'Unlock the column before editing its cells.');
                }
            }
            foreach ($sheet->content['rows'] ?? [] as $index => $existingRow) {
                $rowId = $existingRow[0]['rowId'] ?? 'legacy-'.$sheet->id.'-'.$index;
                $incomingRow = $incomingRows->get($rowId);
                abort_unless($incomingRow, 422, 'Unlock columns before deleting rows.');
                $existingCell = $existingRow[$column] ?? ['value' => ''];
                $incomingCell = $incomingRow[$column] ?? ['value' => ''];
                if ($column === 0) {
                    $existingCell['rowId'] = $rowId;
                    $incomingCell['rowId'] = $rowId;
                }
                abort_unless($existingCell == $incomingCell, 422, 'Unlock the column before editing its cells.');
            }
        }
        if (isset($data['content']['columnSettings'])) {
            $settings = $data['content']['columnSettings'];
            $columnCount = count($data['content']['rows'][0]);
            abort_if(count($settings) > $columnCount, 422, 'Column settings do not match the sheet.');
            abort_if(count($settings) === $columnCount && collect($settings)->every(fn (array $column): bool => (bool) ($column['hidden'] ?? false)), 422, 'Keep at least one column visible.');
        }
        foreach ($sheet->content['rows'] ?? [] as $index => $existingRow) {
            if (! ($existingRow[0]['locked'] ?? false)) {
                continue;
            }
            $rowId = $existingRow[0]['rowId'] ?? 'legacy-'.$sheet->id.'-'.$index;
            $incomingRow = $incomingRows->get($rowId);
            abort_unless($incomingRow, 422, 'Unlock the row before deleting it.');
            $existingRow[0]['rowId'] = $rowId;
            $incomingRow[0]['rowId'] = $rowId;
            unset($existingRow[0]['locked'], $incomingRow[0]['locked']);
            abort_unless($existingRow == $incomingRow, 422, 'Unlock the row before changing its cells or reminder.');
        }
        $existingRows = collect($sheet->content['rows'] ?? [])->keyBy(fn (array $cells, int $index): string => $cells[0]['rowId'] ?? 'legacy-'.$sheet->id.'-'.$index);
        $emailRows = [];
        foreach ($data['content']['rows'] as $index => $cells) {
            $reminder = $cells[0];
            if (empty($reminder['reminderAt']) || empty($reminder['reminderEmail'])) {
                continue;
            }
            $rowId = $reminder['rowId'] ?? 'legacy-'.$sheet->id.'-'.$index;
            $previous = $existingRows->get($rowId)[0] ?? [];
            if (empty($previous['reminderAt'])
                || ! CarbonImmutable::parse($previous['reminderAt'])->equalTo(CarbonImmutable::parse($reminder['reminderAt']))
                || ($previous['reminderEmail'] ?? '') !== $reminder['reminderEmail']
                || ($previous['reminderNote'] ?? '') !== ($reminder['reminderNote'] ?? '')) {
                $emailRows[$index] = $cells;
            }
        }
        DB::transaction(function () use ($sheet, $data, $emailRows, $request, $reminderEmail, $schedules): void {
            $updated = Sheet::whereKey($sheet->id)->where('version', $data['version'])->update([
                'content' => json_encode($data['content']), 'version' => $data['version'] + 1, 'updated_at' => now(),
            ]);
            abort_unless($updated, 409, 'This sheet changed in another session. Reload before saving again.');
            $this->restoreComments($sheet->fresh(), $data['comments'] ?? []);
            $schedules->sync($sheet->fresh(), $request->user()->id);
            foreach ($emailRows as $index => $cells) {
                if (! $reminderEmail->send($sheet, $cells, $index + 1, $request->header('Origin'))) {
                    throw new HttpResponseException(response()->json([
                        'code' => 'SHEET_REMINDER_EMAIL_SEND_FAILED',
                        'message' => 'The reminder could not be saved because its email could not be sent. Check the email credentials on the Credentials page and try again.',
                    ], 503));
                }
            }
        });
        $request->attributes->set('activity_entity_id', $sheet->id);

        return response()->json(['sheet' => $sheet->fresh()->only(['id', 'name', 'content', 'version', 'updated_at']), 'row_activity' => [
            'comments' => SheetComment::where('sheet_id', $sheet->id)->selectRaw('row_id, COUNT(*) as total')->groupBy('row_id')->pluck('total', 'row_id'),
            'attachments' => SheetAttachment::where('sheet_id', $sheet->id)->selectRaw('row_id, COUNT(*) as total')->groupBy('row_id')->pluck('total', 'row_id'),
        ], 'message' => 'Sheet saved successfully.']);
    }
}
