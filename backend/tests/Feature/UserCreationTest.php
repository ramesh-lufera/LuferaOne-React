<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\ActivityLogger;
use App\Services\SignInCredentials;
use App\Services\SignupEmail;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class UserCreationTest extends TestCase
{
    use DatabaseMigrations;

    public function test_creates_customer_with_empty_optional_fields_and_sends_one_branded_welcome(): void
    {
        $this->travelTo(now()->setYear(2031));
        Storage::fake('local')->put(SignInCredentials::EMAIL_LOGO_PATH, $this->image()->getContent());
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $payload = ['email' => ' NEW.CUSTOMER@example.test ', 'password' => 'Example-Password-123', 'business_name' => '', 'phone' => ''];

        $response = $this->postJson('/api/users/customer', $payload + ['role' => 'super_admin'])
            ->assertCreated()->assertJsonPath('email_sent', true)->assertJsonPath('user.role', 'user')
            ->assertJsonPath('user.email', 'new.customer@example.test')->assertJsonMissingPath('user.password');
        $this->postJson('/api/users/customer', $payload)->assertUnprocessable()->assertJsonValidationErrors('email');

        $this->assertDatabaseHas('users', ['email' => 'new.customer@example.test', 'username' => 'new.customer', 'email_verified_at' => null, 'phone' => null]);
        $this->assertDatabaseHas('user_details', ['user_id' => $response->json('user.id'), 'business_name' => null]);
        $messages = Mail::mailer('array')->getSymfonyTransport()->messages();
        $this->assertCount(1, $messages);
        $message = $messages->first()->getOriginalMessage();
        $this->assertSame(['new.customer@example.test'], array_map(fn ($address) => $address->getAddress(), $message->getTo()));
        $this->assertSame([], $message->getCc());
        $this->assertSame([], $message->getBcc());
        $this->assertStringContainsString('cid:', $message->getHtmlBody());
        $this->assertStringContainsString('2031 Lufera Infotech', $message->getHtmlBody());
        $this->assertStringContainsString('A LuferaOne account was created for you.', $message->getTextBody());
    }

    public function test_customer_mail_is_sent_only_after_a_successful_commit(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->mock(ActivityLogger::class, function ($mock): void {
            $mock->shouldReceive('record')->andThrow(new \RuntimeException('Audit unavailable'));
        });
        $this->mock(SignupEmail::class, function ($mock): void {
            $mock->shouldNotReceive('sendCustomerWelcome');
        });

        $this->postJson('/api/users/customer', ['email' => 'rolled-back@example.test', 'password' => 'Example-Password-123'])->assertServerError();
        $this->assertDatabaseMissing('users', ['email' => 'rolled-back@example.test']);
    }

    public function test_customer_requires_a_password_and_stores_fields_in_the_requested_columns(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $email = 'password-customer@example.test';
        $password = 'Example-Password-123';
        User::factory()->create(['username' => 'password-customer']);
        $this->postJson('/api/users/customer', ['email' => $email])
            ->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->postJson('/api/users/customer', ['email' => $email, 'password' => 'weak'])
            ->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->assertDatabaseMissing('users', ['email' => $email]);
        $this->assertCount(0, Mail::mailer('array')->getSymfonyTransport()->messages());
        $response = $this->postJson('/api/users/customer', [
            'email' => $email, 'password' => $password, 'business_name' => 'Example Co', 'phone' => '+919876543210',
        ])->assertCreated();

        $user = User::findOrFail($response->json('user.id'));
        $this->assertTrue(Hash::check($password, $user->password));
        $this->assertSame('password-customer-2', $user->username);
        $this->assertSame('+919876543210', $user->phone);
        $this->assertDatabaseHas('user_details', ['user_id' => $user->id, 'business_name' => 'Example Co']);
    }

    public function test_customer_record_is_preserved_and_mail_failure_is_reported(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->mock(SignupEmail::class, function ($mock): void {
            $mock->shouldReceive('sendCustomerWelcome')->once()->andReturn(false);
        });

        $this->postJson('/api/users/customer', ['email' => 'saved@example.test', 'password' => 'Example-Password-123'])
            ->assertCreated()->assertJsonPath('email_sent', false);

        $this->assertDatabaseHas('users', ['email' => 'saved@example.test']);
    }

    private function payload(array $overrides = []): array
    {
        return array_replace([
            'name' => 'Created User', 'email' => 'new@example.test', 'username' => 'new.user', 'password' => 'Example-Password-123',
            'phone' => '+919876543210', 'business_name' => 'Example Business', 'gstin' => '33AEZPA0582L1Z7',
            'date_of_birth' => '1995-02-14', 'address' => '10 Test Road', 'city' => 'Trichy', 'state' => 'Tamil Nadu', 'country' => 'India', 'pincode' => '620001',
        ], $overrides);
    }

    private function image(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('profile.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOuUAAAAASUVORK5CYII='));
    }

    public function test_creating_users_requires_permission(): void
    {
        $this->postJson('/api/users', $this->payload())->assertUnauthorized();
        $this->actingAs(User::factory()->create(), 'sanctum')->postJson('/api/users', $this->payload())->assertForbidden();
        $this->assertDatabaseCount('user_details', 0);
    }

    public function test_creates_user_and_linked_details_with_hashed_password_and_profile_image(): void
    {
        Storage::fake('local');
        $admin = User::factory()->create(['role' => 'super_admin']);
        $response = $this->actingAs($admin, 'sanctum')->postJson('/api/users', $this->payload(['email' => ' NEW@example.test ', 'username' => ' NEW.USER ', 'gstin' => '33aezpa0582l1z7']) + ['profile_image' => $this->image()])
            ->assertCreated()->assertJsonPath('user.role', 'user')->assertJsonPath('user.email', 'new@example.test')->assertJsonMissingPath('user.password');
        $id = $response->json('user.id');
        $this->assertTrue(Hash::check('Example-Password-123', User::findOrFail($id)->password));
        $this->assertDatabaseHas('users', ['id' => $id, 'username' => 'new.user']);
        $this->assertDatabaseHas('user_details', ['user_id' => $id, 'business_name' => 'Example Business', 'gstin' => '33AEZPA0582L1Z7', 'date_of_birth' => '1995-02-14', 'address' => '10 Test Road', 'city' => 'Trichy', 'state' => 'Tamil Nadu', 'country' => 'India', 'pincode' => '620001']);
        Storage::disk('local')->assertExists(DB::table('user_details')->where('user_id', $id)->value('profile_image_path'));
        $this->assertDatabaseHas('activity_logs', ['action' => 'Create', 'module' => 'Users', 'entity_id' => (string) $id]);
        $this->postJson('/api/login', ['email' => 'new@example.test', 'password' => 'Example-Password-123'])->assertOk()->assertJsonPath('user.role', 'user');
    }

    public function test_validates_duplicates_optional_details_and_rejects_privilege_injection(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->postJson('/api/users', $this->payload(['password' => 'short', 'gstin' => 'invalid', 'date_of_birth' => now()->addDay()->toDateString()]))
            ->assertUnprocessable()->assertJsonValidationErrors(['password', 'gstin', 'date_of_birth']);
        $this->postJson('/api/users', $this->payload(['role' => 'super_admin']))->assertUnprocessable()->assertJsonValidationErrors('role');
        $minimal = ['name' => 'Minimal User', 'email' => 'minimal@example.test', 'username' => 'minimal', 'password' => 'Example-Password-123', 'date_of_birth' => '   '];
        $this->postJson('/api/users', $minimal)->assertCreated();
        $this->postJson('/api/users', $minimal)->assertUnprocessable()->assertJsonValidationErrors(['email', 'username']);
        $this->assertDatabaseCount('user_details', 1);
        $this->assertDatabaseHas('user_details', ['date_of_birth' => null]);
    }

    public function test_new_passwords_require_length_mixed_case_numbers_and_a_symbol(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        foreach (['Short1!', 'alllowercase1!', 'ALLUPPERCASE1!', 'NoNumbersHere!', 'NoSymbolsHere12', 'UpperLower12 '] as $password) {
            $this->postJson('/api/users', $this->payload(['password' => $password]))
                ->assertUnprocessable()->assertJsonValidationErrors('password');
        }
        $this->assertDatabaseMissing('users', ['email' => 'new@example.test']);
    }

    public function test_audit_failure_rolls_back_both_records_and_uploaded_image(): void
    {
        Storage::fake('local');
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->mock(ActivityLogger::class, function ($mock): void {
            $mock->shouldReceive('record')->andThrow(new \RuntimeException('Audit unavailable'));
        });
        $this->postJson('/api/users', $this->payload() + ['profile_image' => $this->image()])->assertServerError();
        $this->assertDatabaseMissing('users', ['email' => 'new@example.test']);
        $this->assertDatabaseCount('user_details', 0);
        $this->assertSame([], Storage::disk('local')->allFiles('users'));
    }
}
