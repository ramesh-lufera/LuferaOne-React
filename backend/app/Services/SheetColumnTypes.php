<?php

namespace App\Services;

use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class SheetColumnTypes
{
    public const TYPES = ['text', 'number', 'email', 'phone', 'dropdown', 'checkbox', 'file', 'date', 'datetime'];

    public function validate(array $content, ?int $sheetId = null): void
    {
        $rules = [];
        foreach ($content['columnSettings'] ?? [] as $column => $settings) {
            $type = $settings['type'] ?? 'text';
            if ($column === 0) {
                $rules['content.columnSettings.0.type'] = ['sometimes', Rule::in(['text'])];
            }
            if ($type === 'dropdown') {
                $rules["content.columnSettings.{$column}.options"] = ['required', 'array', 'min:1', 'max:100'];
                $rules["content.columnSettings.{$column}.options.*"] = ['required', 'string', 'max:255', 'distinct:strict'];
            }
            foreach ($content['rows'] as $row => $cells) {
                $key = "content.rows.{$row}.{$column}.value";
                $rules[$key] = match ($type) {
                    'number' => ['nullable', 'numeric'],
                    'email' => ['nullable', 'email', 'max:254'],
                    'phone' => ['nullable', 'regex:/^[+\d\s().-]{3,30}$/', 'regex:/^(?:\D*\d){3}/'],
                    'dropdown' => ['nullable', Rule::in($settings['options'] ?? [])],
                    'checkbox' => ['nullable', Rule::in(['true', 'false'])],
                    'date' => ['nullable', 'date_format:Y-m-d'],
                    'datetime' => ['nullable', 'date_format:Y-m-d\TH:i,Y-m-d\TH:i:s'],
                    default => ['nullable', 'string'],
                };
                if ($type === 'file') {
                    $rowId = $cells[0]['rowId'] ?? 'legacy-'.$sheetId.'-'.$row;
                    $rules["content.rows.{$row}.{$column}.attachmentId"] = [
                        "required_with:{$key}", 'nullable', 'integer',
                        Rule::exists('sheet_attachments', 'id')->where('sheet_id', $sheetId)->where('row_id', $rowId),
                    ];
                }
            }
        }
        Validator::make(['content' => $content], $rules)->validate();
    }
}
