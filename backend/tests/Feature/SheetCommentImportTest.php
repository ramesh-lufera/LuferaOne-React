<?php

namespace Tests\Feature;

use App\Models\Sheet;
use App\Models\SheetComment;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Tests\TestCase;

class SheetCommentImportTest extends TestCase
{
    use DatabaseMigrations;

    private function payload(): array
    {
        return [
            'version' => 0,
            'content' => ['headers' => ['Tasks', 'Name'], 'rows' => [
                [['value' => '', 'rowId' => 'first'], ['value' => 'First']],
                [['value' => '', 'rowId' => 'second'], ['value' => 'Second']],
            ]],
            'comments' => [
                ['source_id' => '12', 'parent_source_id' => '10', 'row_id' => 'second', 'body' => 'Reply', 'created_at' => '2020-02-03 04:05:06'],
                ['source_id' => '10', 'parent_source_id' => null, 'row_id' => 'second', 'body' => 'Parent', 'created_at' => '2020-01-02 03:04:05'],
                ['source_id' => '13', 'parent_source_id' => '12', 'row_id' => 'second', 'body' => 'Nested reply', 'created_at' => '2020-03-04 05:06:07'],
                ['source_id' => '20', 'parent_source_id' => null, 'row_id' => 'first', 'body' => 'Other row', 'created_at' => '2019-01-01 00:00:00'],
            ],
        ];
    }

    public function test_replacement_restores_threads_timestamps_and_row_counts_without_touching_other_sheets(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $sheet = Sheet::factory()->create();
        $other = SheetComment::factory()->create();
        $this->putJson('/api/sheets/'.$sheet->id, $this->payload())->assertOk()
            ->assertJsonPath('row_activity.comments.second', 3)->assertJsonPath('row_activity.comments.first', 1);
        $parent = SheetComment::where('sheet_id', $sheet->id)->where('body', 'Parent')->firstOrFail();
        $reply = SheetComment::where('sheet_id', $sheet->id)->where('body', 'Reply')->firstOrFail();
        $this->assertSame($parent->id, $reply->parent_id);
        $this->assertSame('2020-02-03 04:05:06', $reply->created_at->format('Y-m-d H:i:s'));
        $this->assertTrue($reply->created_at->equalTo($reply->updated_at));
        $this->assertNull($reply->user_id);
        $this->assertDatabaseHas('sheet_comments', ['sheet_id' => $sheet->id, 'body' => 'Nested reply', 'parent_id' => $reply->id]);
        $this->assertDatabaseHas('sheet_comments', ['id' => $other->id, 'body' => $other->body]);
        $this->getJson('/api/sheets/'.$sheet->id.'/rows/second/comments')->assertOk()->assertJsonCount(3, 'comments');
        $this->putJson('/api/sheets/'.$sheet->id, $this->payload())->assertConflict();
        $this->assertDatabaseCount('sheet_comments', 5);
    }

    public function test_new_sheet_import_restores_comments_and_accepts_files_without_comments(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $payload = $this->payload();
        unset($payload['version']);
        $payload['name'] = 'Imported';
        $id = $this->postJson('/api/sheets/import', $payload)->assertCreated()->json('sheet.id');
        $this->assertSame(4, SheetComment::where('sheet_id', $id)->count());
        unset($payload['comments']);
        $this->postJson('/api/sheets/import', $payload)->assertCreated();
    }

    public function test_invalid_comment_relationships_and_fields_roll_back_the_entire_import(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $sheet = Sheet::factory()->create();
        $original = $sheet->content;
        foreach (['missing', 'cycle', 'different-row', 'missing-row', 'duplicate', 'date'] as $failure) {
            $payload = $this->payload();
            if ($failure === 'missing') {
                $payload['comments'][0]['parent_source_id'] = '999';
            } elseif ($failure === 'cycle') {
                $payload['comments'][1]['parent_source_id'] = '12';
            } elseif ($failure === 'different-row') {
                $payload['comments'][0]['row_id'] = 'first';
            } elseif ($failure === 'missing-row') {
                $payload['comments'][0]['row_id'] = 'absent';
            } elseif ($failure === 'duplicate') {
                $payload['comments'][0]['source_id'] = '10';
            } else {
                $payload['comments'][0]['created_at'] = 'invalid';
            }
            $this->putJson('/api/sheets/'.$sheet->id, $payload)->assertUnprocessable();
            $this->assertSame(0, $sheet->fresh()->version);
            $this->assertSame($original, $sheet->fresh()->content);
            $this->assertDatabaseCount('sheet_comments', 0);
        }
    }
}
