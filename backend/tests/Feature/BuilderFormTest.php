<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Http\UploadedFile;
use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class BuilderFormTest extends TestCase
{
    use DatabaseMigrations;

    public function test_wizard_save_metadata_is_listed_and_survives_later_edits(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $draft = ['title' => 'Customer intake', 'description' => '', 'active' => true, 'fields' => []];
        $ordinary = $this->postJson('/api/builder-forms', $draft)
            ->assertCreated()->assertJsonMissingPath('form.draft.savedFromWizard')->json('form.id');
        $wizardDraft = [...$draft, 'fields' => [
            ['id' => 'name', 'type' => 'text', 'label' => 'Name', 'required' => true, 'options' => '', 'wizardReview' => 'approved'],
            ['id' => 'note', 'type' => 'text', 'label' => 'Note', 'required' => false, 'options' => ''],
        ]];
        $wizard = $this->postJson('/api/builder-forms', [...$wizardDraft, 'savedFromWizard' => true])
            ->assertCreated()->assertJsonPath('form.draft.savedFromWizard', true)->json('form.id');

        $this->putJson("/api/builder-forms/{$wizard}", [...$wizardDraft, 'title' => 'Updated intake'])
            ->assertOk()->assertJsonPath('form.draft.savedFromWizard', true);

        $this->getJson('/api/builder-forms')->assertOk()
            ->assertJsonPath('forms.0.id', $wizard)
            ->assertJsonPath('forms.0.draft.title', 'Updated intake')
            ->assertJsonPath('forms.0.draft.savedFromWizard', true)
            ->assertJsonPath('forms.0.draft.fields.0.wizardReview', 'approved')
            ->assertJsonPath('forms.1.id', $ordinary)
            ->assertJsonMissingPath('forms.1.draft.savedFromWizard');

        $review = ['fieldId' => 'name', 'decision' => 'rejected'];
        $this->patchJson("/api/builder-forms/{$ordinary}/field-review", $review)->assertNotFound();
        $this->patchJson("/api/builder-forms/{$wizard}/field-review", $review)
            ->assertOk()->assertJsonPath('form.draft.fields.0.wizardReview', 'rejected');
        $this->getJson("/api/builder-forms/{$wizard}")
            ->assertOk()->assertJsonPath('form.draft.fields.0.wizardReview', 'rejected');

        $this->patchJson("/api/builder-forms/{$wizard}/field-review", ['bulk' => true, 'decision' => 'approved'])
            ->assertOk()
            ->assertJsonPath('form.draft.fields.0.wizardReview', 'approved')
            ->assertJsonPath('form.draft.fields.1.wizardReview', 'approved');
        $this->patchJson("/api/builder-forms/{$wizard}/field-review", ['bulk' => true, 'fieldIds' => ['note'], 'decision' => 'rejected'])
            ->assertOk()
            ->assertJsonPath('form.draft.fields.0.wizardReview', 'approved')
            ->assertJsonPath('form.draft.fields.1.wizardReview', 'rejected');
    }

    public function test_submission_copies_are_sent_only_when_requested_and_enabled(): void
    {
        config(['mail.mailers.smtp.username' => 'sender@example.test', 'mail.mailers.smtp.password' => 'test password']);
        $transport = new ArrayTransport;
        Mail::extend('smtp', fn (): ArrayTransport => $transport);
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $draft = [
            'title' => 'Demo Form', 'description' => '', 'active' => true,
            'emailSubmitter' => true, 'submitterEmailMessage' => 'Thanks for your entry.',
            'emailAdmin' => true, 'adminEmailRecipients' => ['first-admin@example.test', 'second-admin@example.test'],
            'adminEmailMessage' => 'Good Day.',
            'fields' => [['id' => 'name', 'type' => 'text', 'label' => 'Name', 'required' => true, 'options' => '']],
        ];
        $record = $this->postJson('/api/builder-forms', $draft)->assertCreated()->json('form');
        $endpoint = "/api/builder-forms/{$record['id']}/submissions";
        $answer = ['revision' => $record['revision'], 'answers' => ['<Example>']];
        $this->postJson($endpoint, $answer)->assertCreated();
        $this->assertCount(0, $transport->messages());
        $this->postJson($endpoint, [...$answer, 'copyEmail' => 'recipient@example.test'])->assertCreated();
        $this->assertCount(3, $transport->messages());
        $email = $transport->messages()->first()->getOriginalMessage();
        $this->assertSame('recipient@example.test', $email->getTo()[0]->getAddress());
        $this->assertStringContainsString('Thanks for your entry.', $email->getHtmlBody());
        $this->assertStringContainsString('Demo Form', $email->getHtmlBody());
        $this->assertStringContainsString('&lt;Example&gt;', $email->getHtmlBody());
        $this->assertStringContainsString('Name: <Example>', $email->getTextBody());
        foreach (['first-admin@example.test', 'second-admin@example.test'] as $index => $recipient) {
            $adminEmail = $transport->messages()[$index + 1]->getOriginalMessage();
            $this->assertSame([$recipient], array_map(fn ($address) => $address->getAddress(), $adminEmail->getTo()));
            $this->assertStringContainsString('Good Day.', $adminEmail->getHtmlBody());
            $this->assertStringContainsString('Name: <Example>', $adminEmail->getTextBody());
            $this->assertStringNotContainsString('Thanks for your entry.', $adminEmail->getHtmlBody());
        }

        $disabled = $this->putJson("/api/builder-forms/{$record['id']}", [...$draft, 'emailSubmitter' => false])->assertOk()->json('form');
        $this->postJson($endpoint, [...$answer, 'revision' => $disabled['revision'], 'copyEmail' => 'recipient@example.test'])->assertUnprocessable();
        $this->assertCount(3, $transport->messages());
    }

    public function test_submission_order_uses_each_forms_saved_row_position(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $draft = [
            'title' => 'Ordered entries', 'description' => '', 'active' => true,
            'fields' => [['id' => 'entry', 'type' => 'text', 'label' => 'Entry', 'options' => '', 'required' => true]],
        ];
        foreach (['bottom', 'top'] as $position) {
            $record = $this->postJson('/api/builder-forms', [...$draft, 'submissionRowPosition' => $position])
                ->assertCreated()->assertJsonPath('form.draft.submissionRowPosition', $position)->json('form');
            foreach (['First', 'Second'] as $answer) {
                $this->postJson("/api/builder-forms/{$record['id']}/submissions", [
                    'revision' => $record['revision'], 'answers' => [$answer],
                ])->assertCreated();
            }
            $firstTwo = $position === 'bottom' ? ['First', 'Second'] : ['Second', 'First'];
            $this->getJson("/api/sheets/{$record['sheetId']}")->assertOk()
                ->assertJsonPath('sheet.content.rows.0.1.value', $firstTwo[0])
                ->assertJsonPath('sheet.content.rows.1.1.value', $firstTwo[1])
                ->assertJsonPath('sheet.content.rows.2.1.value', '')
                ->assertJsonCount(10, 'sheet.content.rows');
        }
    }

    public function test_sharing_sends_one_email_with_the_form_link_and_optional_sender_cc(): void
    {
        config([
            'mail.mailers.smtp.username' => 'sender@example.test',
            'mail.mailers.smtp.password' => 'test password',
            'cors.allowed_origins' => ['http://localhost:5173'],
        ]);
        $transport = new ArrayTransport;
        Mail::extend('smtp', fn (): ArrayTransport => $transport);
        $sender = User::factory()->create(['role' => 'admin', 'email' => 'owner@example.test']);
        $this->actingAs($sender, 'sanctum');
        $endpoint = '/api/builder-forms/share-email';
        $payload = [
            'title' => 'Team survey',
            'description' => '',
            'active' => true,
            'fields' => [],
            'recipient' => 'recipient@example.test',
            'subject' => 'Please review',
            'message' => "Hello <team>\nPlease fill in the survey.",
            'cc' => true,
        ];
        $this->postJson($endpoint, $payload)->assertOk()->assertJsonPath('message', 'Form email sent.');
        $this->assertCount(1, $transport->messages());
        $email = $transport->messages()->first()->getOriginalMessage();
        $this->assertSame('recipient@example.test', $email->getTo()[0]->getAddress());
        $this->assertSame('owner@example.test', $email->getCc()[0]->getAddress());
        $this->assertSame('Please review', $email->getSubject());
        $this->assertStringContainsString('Hello &lt;team&gt;', $email->getHtmlBody());
        $this->assertStringContainsString('Please fill in the survey.', $email->getTextBody());
        $this->assertStringContainsString('http://localhost:5173/form-builder#view-form=', $email->getTextBody());
        $link = explode('Form link: ', $email->getTextBody(), 2)[1];
        $this->assertStringContainsString('>'.e($link).'</a>', $email->getHtmlBody());
        parse_str(explode('#', $email->getTextBody(), 2)[1], $fragment);
        $this->assertSame('Team survey', json_decode($fragment['view-form'], true, 512, JSON_THROW_ON_ERROR)['title']);

        $this->postJson($endpoint, [...$payload, 'subject' => '', 'message' => '', 'cc' => false])->assertOk();
        $this->assertCount(2, $transport->messages());
        $email = $transport->messages()->last()->getOriginalMessage();
        $this->assertSame('Team survey', $email->getSubject());
        $this->assertSame([], $email->getCc());
        $this->assertStringStartsWith('Form link: ', $email->getTextBody());
        $this->postJson($endpoint, [...$payload, 'recipient' => 'first@example.test,second@example.test'])
            ->assertUnprocessable()->assertJsonValidationErrors('recipient');
        $this->assertCount(2, $transport->messages());
    }

    public function test_submissions_fill_the_linked_sheet_with_answers_and_attachments(): void
    {
        Storage::fake('local');
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $fields = [
            ['type' => 'email', 'label' => 'Contact email'],
            ['type' => 'file', 'label' => 'Supporting file'],
            ['type' => 'checkbox', 'label' => 'Preferences', 'checkboxOptions' => "Email\nPhone"],
        ];
        foreach ($fields as $index => &$field) {
            $field += ['id' => 'field-'.$index, 'required' => true, 'options' => ''];
        }
        $draft = ['title' => 'Contact', 'description' => '', 'active' => true, 'fields' => $fields];
        $form = $this->postJson('/api/builder-forms', $draft)->assertCreated()->json('form');
        $endpoint = "/api/builder-forms/{$form['id']}/submissions";
        $sheet = "/api/sheets/{$form['sheetId']}";
        $this->getJson($sheet)->assertOk()
            ->assertJsonPath('sheet.content.headers', ['Tasks', 'Contact email', 'Preferences'])
            ->assertJsonCount(3, 'sheet.content.rows.0');
        $this->postJson($endpoint, ['revision' => str_repeat('0', 64)])->assertConflict();
        $this->postJson($endpoint, ['revision' => $form['revision'], 'answers' => ['invalid']])->assertUnprocessable();
        $payload = [
            'revision' => $form['revision'],
            'answers' => ['contact@example.com', UploadedFile::fake()->create('notes.txt', 1, 'text/plain'), ['Email', 'Phone']],
        ];
        $this->post($endpoint, $payload, ['Accept' => 'application/json'])->assertCreated();
        $response = $this->getJson($sheet)->assertOk()
            ->assertJsonPath('sheet.content.headers', ['Tasks', 'Contact email', 'Preferences'])
            ->assertJsonPath('sheet.content.rows.0.0.value', '')
            ->assertJsonPath('sheet.content.rows.0.1.value', 'contact@example.com')
            ->assertJsonPath('sheet.content.rows.0.2.value', "Email\nPhone")
            ->assertJsonPath('sheet.content.rows.1.1.value', '');
        $rowId = $response->json('sheet.content.rows.0.0.rowId');
        $this->getJson($sheet."/rows/{$rowId}/attachments")->assertOk()->assertJsonPath('attachments.0.name', 'notes.txt');
        $filePath = DB::table('sheet_attachments')->where('sheet_id', $form['sheetId'])->value('path');
        Storage::disk('local')->assertExists($filePath);
        $otherId = $this->postJson('/api/builder-forms', [...$draft, 'title' => 'Another form'])->assertCreated()->json('form.id');
        $this->patchJson("/api/builder-forms/{$form['id']}/active", ['active' => false])->assertOk();
        $this->getJson('/api/builder-forms/'.$otherId)->assertOk()->assertJsonPath('form.draft.active', true);
        $this->postJson($endpoint, ['revision' => $form['revision']])->assertConflict();
        $this->patchJson("/api/builder-forms/{$form['id']}/active", ['active' => true])->assertOk();
        $this->getJson("/api/builder-forms/{$form['id']}")->assertOk()->assertJsonPath('form.draft.active', true);

        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->postJson($endpoint, ['revision' => $form['revision']])->assertNotFound();
    }

    public function test_forms_are_created_updated_and_listed_for_their_owner(): void
    {
        $draft = [
            'title' => 'Contact',
            'description' => '',
            'submissionAction' => 'confirmation',
            'confirmationMessage' => 'Thank you for your feedback.',
            'active' => true,
            'fields' => [[
                'id' => 'field-1', 'type' => 'checkbox', 'label' => 'Contact methods',
                'required' => true, 'options' => '', 'checkboxOptions' => "Email\nPhone",
            ], [
                'id' => 'field-2', 'type' => 'datetime-local', 'label' => 'Preferred date',
                'required' => false, 'options' => '', 'dateOnly' => true,
            ]],
        ];
        $this->postJson('/api/builder-forms', $draft)->assertUnauthorized();
        $this->actingAs(User::factory()->create(), 'sanctum')->postJson('/api/builder-forms', $draft)->assertForbidden();
        $owner = User::factory()->create(['role' => 'admin']);
        $this->actingAs($owner, 'sanctum');
        $created = $this->postJson('/api/builder-forms', $draft)->assertCreated()->assertJsonPath('form.draft', $draft);
        $id = $created->json('form.id');
        $sheetId = $created->json('form.sheetId');
        $endpoint = '/api/builder-forms/'.$id;
        $sheetEndpoint = '/api/sheets/'.$sheetId;
        $this->assertDatabaseHas('builder_forms', ['id' => $id, 'user_id' => $owner->id, 'sheet_id' => $sheetId]);
        $this->assertDatabaseHas('sheets', ['id' => $sheetId, 'name' => 'Contact', 'created_by' => $owner->id]);
        $this->getJson($sheetEndpoint)->assertOk()
            ->assertJsonPath('sheet.content.headers', ['Tasks', 'Contact methods', 'Preferred date'])
            ->assertJsonPath('sheet.content.columnWidths', [180, 260, 260])
            ->assertJsonCount(10, 'sheet.content.rows')
            ->assertJsonPath('sheet.content.rows.0.1.value', '');
        $this->getJson($endpoint)->assertOk()->assertJsonPath('form.draft', $draft)
            ->assertJsonPath('form.sheetId', $sheetId)->assertJsonPath('form.sheetName', 'Contact');
        $draft['title'] = 'Updated form';
        $draft['fields'][1]['label'] = 'Appointment date';
        $this->putJson($endpoint, $draft)->assertOk()
            ->assertJsonPath('form.draft.title', 'Updated form')->assertJsonPath('form.sheetId', $sheetId)
            ->assertJsonPath('form.sheetName', 'Updated form');
        $sheet = $this->getJson($sheetEndpoint)->assertOk()
            ->assertJsonPath('sheet.content.headers', ['Tasks', 'Contact methods', 'Appointment date'])->json('sheet');
        $sheet['content']['rows'][0][2]['value'] = 'Existing entry';
        $this->putJson($sheetEndpoint, ['content' => $sheet['content'], 'version' => $sheet['version']])->assertOk();
        $draft['fields'][1]['label'] = 'New label';
        $this->putJson($endpoint, $draft)->assertOk()->assertJsonPath('form.sheetId', $sheetId);
        $this->getJson($sheetEndpoint)->assertOk()
            ->assertJsonPath('sheet.content.headers.2', 'Appointment date')
            ->assertJsonPath('sheet.content.rows.0.2.value', 'Existing entry');
        $this->assertDatabaseCount('sheets', 1);
        $this->getJson('/api/builder-forms')->assertOk()->assertJsonCount(1, 'forms')->assertJsonPath('forms.0.draft.title', 'Updated form');
        $this->postJson('/api/builder-forms', [...$draft, 'fields' => [['type' => 'invalid']]])->assertUnprocessable()->assertJsonValidationErrors('fields.0.type');

        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->getJson('/api/builder-forms')->assertOk()->assertJsonCount(0, 'forms');
        $this->getJson($endpoint)->assertNotFound();
        $this->putJson($endpoint, $draft)->assertNotFound();
    }

    public function test_all_form_columns_remain_editable_in_the_linked_sheet(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $draft = [
            'title' => 'Wide form',
            'description' => '',
            'active' => true,
            'fields' => array_map(fn (int $index): array => [
                'id' => 'field-'.$index, 'type' => 'text', 'label' => 'Field '.$index,
                'required' => false, 'options' => '',
            ], range(1, 52)),
        ];
        $id = $this->postJson('/api/builder-forms', $draft)->assertCreated()->json('form.sheetId');
        $endpoint = '/api/sheets/'.$id;
        $sheet = $this->getJson($endpoint)->assertOk()->assertJsonPath('sheet.content.headers.52', 'Field 52')->json('sheet');
        $sheet['content']['rows'][0][52]['value'] = 'Editable';
        $this->putJson($endpoint, ['content' => $sheet['content'], 'version' => $sheet['version']])
            ->assertOk()->assertJsonPath('sheet.content.rows.0.52.value', 'Editable');
    }

    public function test_saving_an_existing_unlinked_form_creates_its_sheet(): void
    {
        $owner = User::factory()->create(['role' => 'admin']);
        $this->actingAs($owner, 'sanctum');
        $draft = ['title' => 'Existing form', 'description' => '', 'active' => true, 'fields' => []];
        $id = DB::table('builder_forms')->insertGetId([
            'user_id' => $owner->id,
            'draft' => json_encode($draft, JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $sheetId = $this->putJson('/api/builder-forms/'.$id, $draft)->assertOk()->json('form.sheetId');
        $this->assertDatabaseHas('builder_forms', ['id' => $id, 'sheet_id' => $sheetId]);
        $this->getJson('/api/sheets/'.$sheetId)->assertOk()
            ->assertJsonPath('sheet.content.headers', ['Tasks', 'Column Field 1', 'Column Field 2', 'Column Field 3'])
            ->assertJsonCount(10, 'sheet.content.rows');
    }
}
