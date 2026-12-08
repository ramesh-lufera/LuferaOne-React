<?php

namespace App\Services;

use App\Models\Sheet;
use App\Models\SheetAttachment;
use App\Models\SheetComment;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class BuilderFormSubmission
{
    /** @return list<array{label: string, value: string}> */
    public function save(Sheet $sheet, array $fields, array $headers, array $answers, int $userId, bool $atTop): array
    {
        $values = [];
        foreach ($fields as $index => $field) {
            $values[] = $this->validatedAnswer($field, $headers[$index], $answers[$index] ?? null);
        }

        $content = $sheet->content;
        $files = array_filter($fields, fn (array $field): bool => $field['type'] === 'file');
        $columns = $this->matchColumns($content, array_diff_key($headers, $files));
        $blankIndex = $this->availableRow($sheet, $content['rows']);
        if ($blankIndex !== null) {
            array_splice($content['rows'], $blankIndex, 1);
        }
        $rowIndex = $atTop ? 0 : count($content['rows']);
        while ($rowIndex > 0 && $this->isAvailableRow($sheet, $content['rows'][$rowIndex - 1])) {
            $rowIndex--;
        }
        abort_if(count($content['rows']) >= 200, 409, 'The linked sheet has no available rows. Free a row before submitting again.');
        $rowId = (string) Str::uuid();
        $cells = array_fill(0, count($content['headers']), ['value' => '']);
        $cells[0]['rowId'] = $rowId;
        $entries = [];
        foreach ($values as $index => $value) {
            if ($value instanceof UploadedFile) {
                $value = $this->attachFile($sheet, $rowId, $value, $userId);
            } elseif (isset($columns[$index])) {
                $cells[$columns[$index]]['value'] = $value;
            }
            $entries[] = ['label' => $headers[$index], 'value' => $value];
        }

        array_splice($content['rows'], $rowIndex, 0, [$cells]);
        $sheet->content = $content;
        $sheet->version++;
        $sheet->save();

        return $entries;
    }

    private function validatedAnswer(array $field, string $label, mixed $answer): string|UploadedFile
    {
        $optionText = $field['type'] === 'checkbox' ? ($field['checkboxOptions'] ?? '') : $field['options'];
        $options = array_values(array_filter(array_map(trim(...), explode("\n", $optionText)), fn (string $option): bool => $option !== ''));
        $rules = [$field['required'] ? 'required' : 'nullable'];
        $validation = $field['validation'] ?? null;
        $type = $field['type'];
        $multiple = $type === 'checkbox' && $options !== [];
        if ($multiple) {
            $rules[] = 'array';
        } elseif ($type === 'number') {
            $rules = [...$rules, 'numeric'];
            if ($validation === 'range') {
                foreach (['min', 'max'] as $limit) {
                    if (is_numeric($field[$limit] ?? null)) {
                        $rules[] = $limit.':'.$field[$limit];
                    }
                }
            }
        } elseif ($type === 'file') {
            $limit = $validation === 'size' ? (float) ($field['maxFileSize'] ?? 0) : 0;
            $rules = [...$rules, 'file', 'max:20480'];
            if ($limit > 0 && $answer instanceof UploadedFile && $answer->isValid() && $answer->getSize() > $limit * 1_000_000) {
                throw ValidationException::withMessages(['answer' => "The {$label} file must be no larger than {$limit} MB."]);
            }
        } else {
            $rules = [...$rules, 'string', 'max:2000'];
            if ($type === 'email' || $validation === 'email') {
                $rules[] = 'email';
            } elseif ($type === 'date' || ($type === 'datetime-local' && ($field['dateOnly'] ?? false))) {
                $rules[] = 'date_format:Y-m-d';
            } elseif ($type === 'datetime-local') {
                $rules[] = 'date_format:Y-m-d\TH:i';
            } elseif (in_array($type, ['select', 'radio'], true)) {
                $rules[] = Rule::in($options);
            } elseif ($type === 'checkbox') {
                $rules[] = Rule::in(['Yes']);
            }
        }

        Validator::make(['answer' => $answer], [
            'answer' => $rules,
            ...($multiple ? ['answer.*' => ['required', 'string', 'distinct', Rule::in($options)]] : []),
        ], [], ['answer' => $label, 'answer.*' => $label])->validate();

        if ($answer instanceof UploadedFile) {
            return $answer;
        }
        $value = is_array($answer) ? implode("\n", $answer) : (string) ($answer ?? ($type === 'checkbox' && ! $multiple ? 'No' : ''));
        if (mb_strlen($value) > 2000) {
            throw ValidationException::withMessages(['answer' => "The {$label} answer must not exceed 2000 characters."]);
        }

        return $value;
    }

    private function availableRow(Sheet $sheet, array $rows): ?int
    {
        foreach ($rows as $index => $row) {
            if ($this->isAvailableRow($sheet, $row)) {
                return $index;
            }
        }

        return null;
    }

    private function isAvailableRow(Sheet $sheet, array $row): bool
    {
        $id = $row[0]['rowId'] ?? '';
        if (! str_starts_with($id, 'form-sheet-')) {
            return false;
        }
        $blank = array_fill(0, count($row), ['value' => '']);
        $blank[0]['rowId'] = $id;

        return $row == $blank &&
            ! SheetComment::where('sheet_id', $sheet->id)->where('row_id', $id)->exists() &&
            ! SheetAttachment::where('sheet_id', $sheet->id)->where('row_id', $id)->exists();
    }

    /** @return array<int, int> */
    private function matchColumns(array &$content, array $labels): array
    {
        $headers = $content['headers'] ?? [];
        $widths = $content['columnWidths'] ?? [];
        $count = max(count($headers), ...array_map(count(...), $content['rows']));
        for ($column = 0; $column < $count; $column++) {
            $headers[$column] ??= $column === 0 ? 'Tasks' : 'Column Field '.$column;
            $widths[$column] ??= $column === 0 ? 180 : 260;
        }
        $available = [];
        foreach ($headers as $column => $header) {
            if ($column !== 0 || $header !== 'Tasks') {
                $available[$header][] = $column;
            }
        }
        $columns = [];
        foreach ($labels as $index => $label) {
            if (! empty($available[$label])) {
                $columns[$index] = array_shift($available[$label]);

                continue;
            }
            $columns[$index] = count($headers);
            $headers[] = $label;
            $widths[] = 260;
        }
        foreach ($content['rows'] as &$cells) {
            $cells = array_pad($cells, count($headers), ['value' => '']);
        }
        $content['headers'] = $headers;
        $content['columnWidths'] = $widths;

        return $columns;
    }

    private function attachFile(Sheet $sheet, string $rowId, UploadedFile $file, int $userId): string
    {
        $path = $file->store('sheet-attachments/'.$sheet->id, 'local');
        abort_unless($path, 500, 'The file could not be stored.');
        DB::afterRollBack(fn () => Storage::disk('local')->delete($path));
        $name = mb_substr(basename(str_replace('\\', '/', $file->getClientOriginalName())), 0, 255);
        SheetAttachment::create([
            'sheet_id' => $sheet->id, 'row_id' => $rowId, 'user_id' => $userId,
            'name' => $name, 'path' => $path, 'mime_type' => $file->getMimeType() ?: 'application/octet-stream',
            'size' => $file->getSize(),
        ]);

        return $name;

    }
}
