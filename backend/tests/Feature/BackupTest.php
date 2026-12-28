<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\RoleAccess;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use PDO;
use Tests\TestCase;

class BackupTest extends TestCase
{
    use DatabaseMigrations;

    public function test_export_requires_authentication_and_backup_permission(): void
    {
        $this->postJson('/api/backup/export')->assertUnauthorized();
        $this->actingAs(User::factory()->create(), 'sanctum');
        $this->postJson('/api/backup/export')->assertForbidden();
    }

    public function test_sqlite_export_can_restore_schema_and_records(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->mock(RoleAccess::class)->shouldReceive('allows')->withArgs(fn ($user, $module) => $module === 'backup')->andReturnTrue();
        $path = tempnam(sys_get_temp_dir(), 'backup-test-');
        $original = DB::getDefaultConnection();
        try {
            $source = new PDO('sqlite:'.$path);
            $source->exec('CREATE TABLE examples (id INTEGER PRIMARY KEY, value TEXT)');
            $source->prepare('INSERT INTO examples (value) VALUES (?)')->execute(["Quoted ' value\nnext line"]);
            config(['database.connections.backup_test' => ['driver' => 'sqlite', 'database' => $path, 'prefix' => '']]);
            DB::setDefaultConnection('backup_test');
            $response = $this->postJson('/api/backup/export')->assertOk()->assertHeader('content-type', 'application/sql');
            $dumpPath = $response->baseResponse->getFile()->getPathname();
            try {
                $restored = new PDO('sqlite::memory:');
                $restored->exec(file_get_contents($dumpPath));
                $this->assertSame("Quoted ' value\nnext line", $restored->query('SELECT value FROM examples')->fetchColumn());
                $this->assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
            } finally {
                @unlink($dumpPath);
            }
        } finally {
            DB::setDefaultConnection($original);
            DB::purge('backup_test');
            @unlink($path);
        }
    }

    public function test_in_memory_sqlite_returns_an_actionable_error(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');
        $this->postJson('/api/backup/export')->assertUnprocessable()->assertJsonPath('message', 'SQL export requires a file-backed SQLite database.');
    }

    public function test_backup_rate_limit_is_independent_of_other_api_requests(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum');

        for ($attempt = 0; $attempt < 3; $attempt++) {
            $this->getJson('/api/subscriptions?status=active')->assertOk();
        }

        for ($attempt = 0; $attempt < 3; $attempt++) {
            $this->postJson('/api/backup/export')->assertUnprocessable()
                ->assertJsonPath('message', 'SQL export requires a file-backed SQLite database.');
        }

        $this->postJson('/api/backup/export')->assertTooManyRequests()->assertHeader('Retry-After');
        $this->getJson('/api/subscriptions?status=active')->assertOk();
    }
}
