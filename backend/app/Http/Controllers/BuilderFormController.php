<?php

namespace App\Http\Controllers;

use App\Models\Sheet;
use App\Services\BuilderFormSubmission;
use App\Services\SignupEmail;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Mail\Message;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use stdClass;
use Throwable;

class BuilderFormController extends Controller
{
    private const FIELD_LABELS = [
        'text' => 'Text (single line)', 'textarea' => 'Paragraph', 'number' => 'Number',
        'email' => 'Email', 'tel' => 'Phone', 'select' => 'Dropdown', 'radio' => 'Radio',
        'checkbox' => 'Checkbox', 'file' => 'File Upload', 'date' => 'Date',
        'datetime-local' => 'Date / Time', 'signature' => 'Digital Signature',
    ];

    public function index(Request $request): JsonResponse
    {
        $forms = $this->ownedForms($request)->orderByDesc('id')->get()->map($this->serialize(...));

        return response()->json(['forms' => $forms]);
    }

    public function show(Request $request, int $form): JsonResponse
    {
        return response()->json(['form' => $this->serializeWithSheet($this->ownedForms($request)->where('id', $form)->firstOrFail())]);
    }

    public function shareEmail(Request $request, SignupEmail $mail): JsonResponse
    {
        $details = $request->validate([
            'recipient' => ['required', 'email', 'max:254'],
            'subject' => ['nullable', 'string', 'max:255', 'not_regex:/[\r\n]/'],
            'message' => ['nullable', 'string', 'max:10000'],
            'cc' => ['required', 'boolean'],
        ]);
        $draft = $this->validatedDraft($request);
        abort_unless($draft['active'], 409, 'Turn on Active before sharing this form.');
        unset($draft['emailAdmin'], $draft['adminEmailRecipients'], $draft['adminEmailMessage'], $draft['savedFromWizard']);

        $url = $mail->frontendOrigin($request->header('Origin')).'/form-builder#'.http_build_query([
            'view-form' => json_encode($draft, JSON_THROW_ON_ERROR),
        ], '', '&', PHP_QUERY_RFC3986);
        $subject = $details['subject'] ?? ($draft['title'] ?: 'Untitled form');
        $bodyText = $details['message'] ?? '';
        $sender = $request->user();
        $plainText = ($bodyText !== '' ? $bodyText."\n\n" : '')."Form link: {$url}";

        try {
            $sent = $mail->signupMailer()->send(['html' => 'emails.builder-form-share', 'raw' => $plainText], [
                'bodyText' => $bodyText,
                'formUrl' => $url,
            ], function (Message $message) use ($details, $subject, $sender): void {
                $message->to($details['recipient'])->subject($subject);
                if ($details['cc']) {
                    $message->cc($sender->email);
                }
            });
            if ($sent === null) {
                return response()->json(['message' => 'The form email could not be sent.'], 503);
            }
        } catch (Throwable $error) {
            Log::warning('Unable to send form share email.', ['user_id' => $sender->id, 'exception_type' => $error::class]);

            return response()->json(['message' => 'The form email could not be sent. Try again later.'], 503);
        }

        return response()->json(['message' => 'Form email sent.']);
    }

    public function store(Request $request): JsonResponse
    {
        $draft = $this->validatedDraft($request);
        $now = now();
        $id = DB::transaction(function () use ($request, $draft, $now): int {
            $userId = $request->user()->id;
            $sheet = $this->createSheet($userId, $draft);

            return DB::table('builder_forms')->insertGetId([
                'user_id' => $userId,
                'sheet_id' => $sheet->id,
                'draft' => json_encode($draft, JSON_THROW_ON_ERROR),
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }, 3);

        return response()->json(['form' => $this->serializeWithSheet($this->ownedForms($request)->where('id', $id)->firstOrFail())], 201);
    }

    public function update(Request $request, int $form): JsonResponse
    {
        $record = DB::transaction(function () use ($request, $form): stdClass {
            $query = $this->ownedForms($request)->where('id', $form);
            $record = $query->lockForUpdate()->firstOrFail();
            $draft = $this->validatedDraft($request);
            $previousDraft = $this->serialize($record)['draft'];
            if ($previousDraft['savedFromWizard'] ?? false) {
                $draft['savedFromWizard'] = true;
            }
            $sheet = $record->sheet_id === null ? null : Sheet::whereKey($record->sheet_id)->lockForUpdate()->first();
            if ($sheet === null) {
                $sheet = $this->createSheet($request->user()->id, $draft);
            } else {
                $this->refreshBlankSheet($sheet, $previousDraft, $draft);
            }
            $query->update([
                'sheet_id' => $sheet->id,
                'draft' => json_encode($draft, JSON_THROW_ON_ERROR),
                'updated_at' => now(),
            ]);

            return $this->ownedForms($request)->where('id', $form)->firstOrFail();
        }, 3);

        return response()->json(['form' => $this->serializeWithSheet($record)]);
    }

    public function updateActive(Request $request, int $form): JsonResponse
    {
        $data = $request->validate(['active' => ['required', 'boolean']]);
        DB::transaction(function () use ($request, $form, $data): void {
            $query = $this->ownedForms($request)->where('id', $form);
            $record = $query->lockForUpdate()->firstOrFail();
            $draft = $this->serialize($record)['draft'];
            $draft['active'] = (bool) $data['active'];
            $query->update(['draft' => json_encode($draft, JSON_THROW_ON_ERROR), 'updated_at' => now()]);
        }, 3);

        return response()->json(['message' => 'Form settings saved']);
    }

    public function reviewField(Request $request, int $form): JsonResponse
    {
        $data = $request->validate([
            'fieldId' => ['required_without:bulk', 'missing_with:bulk', 'string', 'max:100'],
            'bulk' => ['required_with:fieldIds', 'boolean', Rule::in([1])],
            'fieldIds' => ['sometimes', 'array', 'list', 'min:1', 'max:250'],
            'fieldIds.*' => ['required', 'string', 'max:100', 'distinct:strict'],
            'decision' => ['required', Rule::in(['approved', 'rejected'])],
        ]);

        $record = DB::transaction(function () use ($request, $form, $data): stdClass {
            $query = $this->ownedForms($request)->where('id', $form);
            $record = $query->lockForUpdate()->firstOrFail();
            $draft = $this->serialize($record)['draft'];
            abort_unless($draft['savedFromWizard'] ?? false, 404);
            $indexes = array_keys($draft['fields']);
            if (! isset($data['bulk'])) {
                $index = array_search($data['fieldId'], array_column($draft['fields'], 'id'), true);
                abort_if($index === false, 404);
                $indexes = [$index];
            } elseif (isset($data['fieldIds'])) {
                $indexes = array_keys(array_filter($draft['fields'], fn (array $field): bool => in_array($field['id'], $data['fieldIds'], true)));
                abort_unless(count($indexes) === count($data['fieldIds']), 404);
            }

            foreach ($indexes as $index) {
                $draft['fields'][$index]['wizardReview'] = $data['decision'];
            }
            $record->draft = json_encode($draft, JSON_THROW_ON_ERROR);
            $query->update(['draft' => $record->draft, 'updated_at' => now()]);

            return $record;
        }, 3);

        return response()->json(['form' => $this->serialize($record)]);
    }

    public function submit(Request $request, int $form, BuilderFormSubmission $submission, SignupEmail $mail): JsonResponse
    {
        $data = $request->validate([
            'revision' => ['required', 'string', 'size:64'],
            'answers' => ['sometimes', 'array'],
            'copyEmail' => ['sometimes', 'required', 'email', 'max:254'],
        ]);
        $copy = DB::transaction(function () use ($request, $form, $submission, $data): ?array {
            $record = $this->ownedForms($request)->where('id', $form)->lockForUpdate()->firstOrFail();
            $saved = $this->serialize($record);
            abort_unless($saved['draft']['active'], 409, 'This form is inactive.');
            abort_unless(hash_equals($saved['revision'], $data['revision']), 409, 'This form changed. Refresh it before submitting again.');
            abort_if($saved['sheetId'] === null, 409, 'Save this form in Form Builder to create its linked sheet first.');
            $sheet = Sheet::whereKey($saved['sheetId'])->lockForUpdate()->firstOrFail();
            $fields = $saved['draft']['fields'];
            $draft = $saved['draft'];
            abort_if(isset($data['copyEmail']) && ! ($draft['emailSubmitter'] ?? false), 422, 'This form does not offer response copies.');
            $entries = $submission->save(
                $sheet, $fields, $this->fieldHeaders($fields), $data['answers'] ?? [], $request->user()->id,
                atTop: ($saved['draft']['submissionRowPosition'] ?? 'bottom') === 'top',
            );

            return isset($data['copyEmail']) ? [
                'title' => $this->sheetName($draft),
                'message' => $draft['submitterEmailMessage'] ?? 'Thank you for submitting your entry.',
                'entries' => $entries,
                'adminRecipients' => ($draft['emailAdmin'] ?? false) ? ($draft['adminEmailRecipients'] ?? []) : [],
                'adminMessage' => $draft['adminEmailMessage'] ?? '',
            ] : null;
        }, 3);

        $response = ['message' => 'Your response was saved to the linked sheet.'];
        if ($copy !== null && ! $this->sendSubmissionCopy($mail, $data['copyEmail'], $copy, $form)) {
            $response['emailWarning'] = 'Your response was saved, but the email copy could not be sent.';
        }
        if ($copy !== null) {
            $adminCopy = [...$copy, 'message' => $copy['adminMessage']];
            foreach ($copy['adminRecipients'] as $recipient) {
                if (! $this->sendSubmissionCopy($mail, $recipient, $adminCopy, $form)) {
                    $response['emailWarning'] ??= 'Your response was saved, but an admin email copy could not be sent.';
                }
            }
        }

        return response()->json($response, 201);
    }

    private function sendSubmissionCopy(SignupEmail $mail, string $recipient, array $copy, int $form): bool
    {
        $plainText = $copy['message']."\n\n".$copy['title']."\n\n".implode("\n", array_map(
            fn (array $entry): string => $entry['label'].': '.$entry['value'],
            $copy['entries'],
        ));
        try {
            $theme = $mail->emailBranding();

            return $mail->signupMailer()->send(['html' => 'emails.builder-form-submission', 'raw' => $plainText], [
                'title' => $copy['title'],
                'entries' => $copy['entries'],
                'bodyText' => $copy['message'],
                'headerColor' => $theme['buttonBackground'],
                'headerText' => $theme['buttonText'],
            ], fn (Message $message) => $message->to($recipient)->subject('Form submission: '.str_replace(["\r", "\n"], ' ', $copy['title']))) !== null;
        } catch (Throwable $error) {
            Log::warning('Unable to email a form submission copy.', ['form_id' => $form, 'exception_type' => $error::class]);

            return false;
        }
    }

    private function createSheet(int $userId, array $draft): Sheet
    {
        $sheet = new Sheet(['name' => $this->sheetName($draft)]);
        $sheet->created_by = $userId;
        $sheet->content = $this->blankSheetContent($draft);
        $sheet->save();

        return $sheet;
    }

    private function refreshBlankSheet(Sheet $sheet, array $previousDraft, array $draft): void
    {
        if ($sheet->name !== $this->sheetName($previousDraft) || (
            $sheet->content != $this->blankSheetContent($previousDraft) &&
            $sheet->content != $this->blankSheetContent($previousDraft, includeFiles: true) &&
            $sheet->content != $this->blankSheetContent($previousDraft, includeTasks: false, includeFiles: true)
        )) {
            return;
        }
        $sheet->name = $this->sheetName($draft);
        $sheet->content = $this->blankSheetContent($draft);
        if ($sheet->isDirty(['name', 'content'])) {
            $sheet->version++;
            $sheet->save();
        }
    }

    private function sheetName(array $draft): string
    {
        return $draft['title'] === '' ? 'Untitled form' : $draft['title'];
    }

    private function blankSheetContent(array $draft, bool $includeTasks = true, bool $includeFiles = false): array
    {
        $fields = $draft['fields'];
        $headers = array_values($this->fieldHeaders($fields, $includeFiles));
        if ($fields === []) {
            $headers = ['Tasks', 'Column Field 1', 'Column Field 2', 'Column Field 3'];
        } elseif ($includeTasks) {
            array_unshift($headers, 'Tasks');
        }
        $rows = [];
        for ($row = 1; $row <= 10; $row++) {
            $cells = array_fill(0, count($headers), ['value' => '']);
            $cells[0]['rowId'] = 'form-sheet-'.$row;
            $rows[] = $cells;
        }

        return [
            'headers' => $headers,
            'rows' => $rows,
            'columnWidths' => [180, ...array_fill(0, count($headers) - 1, 260)],
        ];
    }

    private function fieldHeaders(array $fields, bool $includeFiles = true): array
    {
        if (! $includeFiles) {
            $fields = array_filter($fields, fn (array $field): bool => $field['type'] !== 'file');
        }

        return array_map(
            fn (array $field): string => trim($field['label']) === '' ? self::FIELD_LABELS[$field['type']] : trim($field['label']),
            $fields,
        );
    }

    private function ownedForms(Request $request): Builder
    {
        return DB::table('builder_forms')->where('user_id', $request->user()->id);
    }

    /** @return array{id: int, createdAt: string, sheetId: int|null, revision: string, draft: array} */
    private function serialize(stdClass $record): array
    {
        return [
            'id' => (int) $record->id,
            'createdAt' => Carbon::parse($record->created_at)->toISOString(),
            'sheetId' => $record->sheet_id === null ? null : (int) $record->sheet_id,
            'revision' => hash('sha256', $record->draft),
            'draft' => json_decode($record->draft, true, 512, JSON_THROW_ON_ERROR),
        ];
    }

    private function serializeWithSheet(stdClass $record): array
    {
        return [
            ...$this->serialize($record),
            'sheetName' => $record->sheet_id === null ? null : Sheet::whereKey($record->sheet_id)->value('name'),
        ];
    }

    /** @return array{title: string, description: string, active: bool, fields: array} */
    private function validatedDraft(Request $request): array
    {
        $draft = $request->validate([
            'title' => ['present', 'nullable', 'string', 'max:255'],
            'description' => ['present', 'nullable', 'string', 'max:5000'],
            'savedFromWizard' => ['sometimes', 'boolean'],
            'submissionAction' => ['sometimes', Rule::in(['confirmation', 'reload', 'link'])],
            'submissionRedirectUrl' => ['sometimes', 'nullable', 'url:http,https', 'max:2048'],
            'submissionRowPosition' => ['sometimes', Rule::in(['bottom', 'top'])],
            'emailSubmitter' => ['sometimes', 'boolean'],
            'submitterEmailMessage' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'emailAdmin' => ['sometimes', 'boolean'],
            'adminEmailRecipients' => ['sometimes', 'array', 'list'],
            'adminEmailRecipients.*' => ['required', 'email', 'max:254'],
            'adminEmailMessage' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'confirmationMessage' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'active' => ['required', 'boolean'],
            'fields' => ['present', 'array', 'list', 'max:250'],
            'fields.*' => ['required', 'array:id,type,label,required,options,placeholder,checkboxOptions,validation,min,max,maxFileSize,dateOnly,wizardReview'],
            'fields.*.id' => ['required', 'string', 'max:100', 'distinct'],
            'fields.*.type' => ['required', Rule::in(array_keys(self::FIELD_LABELS))],
            'fields.*.label' => ['present', 'nullable', 'string', 'max:255'],
            'fields.*.required' => ['required', 'boolean'],
            'fields.*.options' => ['present', 'nullable', 'string', 'max:10000'],
            'fields.*.placeholder' => ['nullable', 'string', 'max:500'],
            'fields.*.checkboxOptions' => ['nullable', 'string', 'max:10000'],
            'fields.*.validation' => ['nullable', 'in:email,range,size'],
            'fields.*.min' => ['nullable', 'numeric'],
            'fields.*.max' => ['nullable', 'numeric'],
            'fields.*.maxFileSize' => ['nullable', 'numeric', 'min:0'],
            'fields.*.dateOnly' => ['sometimes', 'boolean'],
            'fields.*.wizardReview' => ['sometimes', Rule::in(['approved', 'rejected'])],
        ]);

        $draft['title'] ??= '';
        $draft['description'] ??= '';
        $draft['active'] = (bool) $draft['active'];
        if (array_key_exists('savedFromWizard', $draft)) {
            $draft['savedFromWizard'] = (bool) $draft['savedFromWizard'];
        }
        if (array_key_exists('emailSubmitter', $draft)) {
            $draft['emailSubmitter'] = (bool) $draft['emailSubmitter'];
        }
        if (array_key_exists('submitterEmailMessage', $draft)) {
            $draft['submitterEmailMessage'] ??= '';
        }
        if (array_key_exists('emailAdmin', $draft)) {
            $draft['emailAdmin'] = (bool) $draft['emailAdmin'];
        }
        if (array_key_exists('adminEmailRecipients', $draft)) {
            $draft['adminEmailRecipients'] = collect($draft['adminEmailRecipients'])->unique(fn (string $email): string => strtolower($email))->values()->all();
        }
        foreach ($draft['fields'] as &$field) {
            $field['label'] ??= '';
            $field['options'] ??= '';
            $field['required'] = (bool) $field['required'];
            if (array_key_exists('dateOnly', $field)) {
                $field['dateOnly'] = (bool) $field['dateOnly'];
            }
            foreach (['placeholder', 'checkboxOptions', 'validation', 'min', 'max', 'maxFileSize'] as $key) {
                if (array_key_exists($key, $field)) {
                    $field[$key] = (string) $field[$key];
                }
            }
        }

        return $draft;
    }
}
