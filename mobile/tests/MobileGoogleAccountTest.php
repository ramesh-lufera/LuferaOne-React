<?php

// From backend: php vendor/bin/phpunit ../mobile/tests/MobileGoogleAccountTest.php

use App\Models\User;
use App\Services\GoogleIdentityVerifier;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

final class MobileGoogleAccountTest extends TestCase
{
    use RefreshDatabase;

    private const ORIGIN = 'https://reactapp.luferatech.com';

    protected function beforeRefreshingDatabase(): void
    {
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
        $this->assertEmpty(config('database.connections.sqlite.url'));
    }

    #[TestWith(['signin', 'signup'])]
    #[TestWith(['signup', 'signin'])]
    public function test_both_mobile_buttons_share_one_web_account_and_one_welcome_email(string $first, string $second): void
    {
        config([
            'cors.allowed_origins' => [self::ORIGIN],
            'cors.mobile_web_origin' => self::ORIGIN,
            'services.google.client_id' => 'test-client',
            'services.google.client_secret' => 'test-secret',
            'mail.default' => 'array',
            'mail.mailers.smtp.username' => '',
            'mail.mailers.smtp.password' => '',
            'cache.stores.file.driver' => 'array',
        ]);
        Http::preventStrayRequests();
        Http::fake(['https://oauth2.googleapis.com/token' => Http::response(['id_token' => 'test-id-token'])]);
        $this->mock(GoogleIdentityVerifier::class)->shouldReceive('verify')
            ->twice()->with('test-id-token', null)->andReturn([
                'sub' => 'mobile-google-subject', 'email' => 'mobile@example.test', 'name' => 'Mobile User',
                'email_verified' => true, 'picture' => 'https://example.test/avatar.png',
            ]);

        foreach ([$first, $second] as $mode) {
            $this->app['auth']->forgetGuards();
            $options = ['mode' => $mode, 'remember' => false];
            if ($mode === 'signup') {
                $options['terms'] = true;
            }
            $attempt = $this->postJson('/api/auth/mobile/start', ['provider' => 'google'] + $options)->assertOk()->json();
            parse_str(parse_url($attempt['url'], PHP_URL_FRAGMENT), $params);
            $this->assertSame($mode, $params['mode'] ?? 'signin');
            $headers = ['Origin' => self::ORIGIN, 'X-Requested-With' => 'XMLHttpRequest'];
            $nonce = $this->getJson('/api/auth/google/nonce')->assertOk()->json('nonce');
            $login = $this->postJson('/api/auth/google/code', [
                'code' => 'test-code-'.$mode, 'nonce' => $nonce,
            ] + $options, $headers)->assertOk()->json();
            $code = $this->postJson('/api/auth/mobile/authorize', ['state' => $params['state']], [
                'Authorization' => 'Bearer '.$login['token'],
            ] + $headers)->assertOk()->json('code');
            $session = $this->postJson('/api/auth/mobile/exchange', [
                'state' => $attempt['state'], 'verifier' => $attempt['verifier'], 'code' => $code,
            ])->assertOk()->json('token');
            $this->app['auth']->forgetGuards();
            $this->getJson('/api/user', ['Authorization' => 'Bearer '.$session])
                ->assertOk()->assertJsonPath('user.id', $login['user']['id']);

            $user = User::sole();
            $this->assertSame($login['user']['id'], $user->id);
            $this->assertSame('mobile-google-subject', $user->google_id);
            $this->assertSame('mobile@example.test', $user->email);
            $this->assertSame('mobile', $user->username);
            $this->assertNotEmpty($user->user_code);
            $this->assertNotNull($user->email_verified_at);
            $this->assertSame($first === 'signup', $user->terms_accepted_at !== null);
            $this->assertDatabaseHas('activity_logs', ['user_id' => $user->id, 'action' => 'Sign In']);
            $messages = Mail::mailer('array')->getSymfonyTransport()->messages();
            $this->assertCount(1, $messages);
            $welcome = $messages->first()->getOriginalMessage();
            $this->assertSame('Welcome to LuferaOne!', $welcome->getSubject());
            $this->assertSame($user->email, $welcome->getTo()[0]->getAddress());
        }
    }
}
