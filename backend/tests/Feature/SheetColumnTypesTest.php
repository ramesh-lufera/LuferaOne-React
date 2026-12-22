<?php

namespace Tests\Feature;

use App\Models\Sheet;
use App\Models\SheetAttachment;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Tests\TestCase;

class SheetColumnTypesTest extends TestCase
{
    use DatabaseMigrations;

    public function test_saves_and_reloads_all_column_types_and_rejects_invalid_cell_values(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $sheet = Sheet::factory()->create();
        $types = ['text', 'number', 'email', 'phone', 'dropdown', 'checkbox', 'date', 'datetime'];
        $values = ['Description', '-12.5', 'client@example.com', '+91 98765 43210', 'Done', 'true', '2027-01-02', '2027-01-02T17:30'];
        $settings = [[], ...array_map(fn (string $type): array => $type === 'dropdown' ? ['type' => $type, 'options' => ['Open', 'Done']] : ['type' => $type], $types)];
        $content = ['headers' => ['Tasks', ...$types], 'columnSettings' => $settings, 'rows' => [[['value' => '', 'rowId' => 'a'], ...array_map(fn (string $value): array => ['value' => $value], $values)]]];
        $endpoint = '/api/sheets/'.$sheet->id;
        $this->putJson($endpoint, ['version' => 0, 'content' => $content])->assertOk();
        $this->getJson($endpoint)->assertOk()->assertJsonPath('sheet.content.columnSettings.5.options', ['Open', 'Done'])->assertJsonPath('sheet.content.rows.0.6.value', 'true');
        foreach ([2 => 'many', 3 => 'bad-email', 4 => 'letters', 5 => 'Other', 6 => 'yes', 7 => '2027-02-30', 8 => '2027-02-30T17:30'] as $column => $invalid) {
            $changed = $content;
            $changed['rows'][0][$column]['value'] = $invalid;
            $this->putJson($endpoint, ['version' => 1, 'content' => $changed])->assertUnprocessable()->assertJsonValidationErrors("content.rows.0.{$column}.value");
        }
        $this->assertSame(1, $sheet->fresh()->version);
    }

    public function test_dropdown_options_are_required_and_unique_and_types_are_validated_on_import(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $content = ['rows' => [[['value' => ''], ['value' => '']]], 'columnSettings' => [[], ['type' => 'dropdown', 'options' => []]]];
        $this->postJson('/api/sheets/import', ['name' => 'Import', 'content' => $content])->assertUnprocessable();
        $content['columnSettings'][1]['options'] = ['Open', 'Open'];
        $this->postJson('/api/sheets/import', ['name' => 'Import', 'content' => $content])->assertUnprocessable();
        $content['columnSettings'][1] = ['type' => 'unsupported'];
        $this->postJson('/api/sheets/import', ['name' => 'Import', 'content' => $content])->assertUnprocessable();
        $content['columnSettings'][1] = ['type' => 'number'];
        $content['rows'][0][1]['value'] = '10';
        $this->postJson('/api/sheets/import', ['name' => 'Import', 'content' => $content])->assertCreated();
    }

    public function test_file_columns_only_reference_attachments_belonging_to_the_same_sheet_and_row(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $sheet = Sheet::factory()->create();
        $attachment = SheetAttachment::factory()->create(['sheet_id' => $sheet->id, 'row_id' => 'a', 'name' => 'report.pdf']);
        $otherRow = SheetAttachment::factory()->create(['sheet_id' => $sheet->id, 'row_id' => 'b']);
        $otherSheet = SheetAttachment::factory()->create(['row_id' => 'a']);
        $content = ['columnSettings' => [[], ['type' => 'file']], 'rows' => [[['value' => '', 'rowId' => 'a'], ['value' => 'report.pdf', 'attachmentId' => $attachment->id]]]];
        $this->putJson('/api/sheets/'.$sheet->id, ['version' => 0, 'content' => $content])->assertOk();
        foreach ([$otherRow->id, $otherSheet->id] as $invalid) {
            $content['rows'][0][1]['attachmentId'] = $invalid;
            $this->putJson('/api/sheets/'.$sheet->id, ['version' => 1, 'content' => $content])->assertUnprocessable();
        }
        $content['rows'][0][1] = ['value' => '', 'attachmentId' => null];
        $this->putJson('/api/sheets/'.$sheet->id, ['version' => 1, 'content' => $content])->assertOk();
    }
}
