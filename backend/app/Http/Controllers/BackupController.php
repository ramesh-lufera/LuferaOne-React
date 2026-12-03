<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\Process\ExecutableFinder;
use Symfony\Component\Process\Process;
use Throwable;

class BackupController extends Controller
{
    public function export(): BinaryFileResponse|JsonResponse
    {
        $connection = DB::connection();
        $config = $connection->getConfig();
        $driver = $connection->getDriverName();
        $environment = [];

        if ($driver === 'sqlite') {
            if ($config['database'] === ':memory:' || ! is_file($config['database'])) {
                return response()->json(['message' => 'SQL export requires a file-backed SQLite database.'], 422);
            }
            $command = ['sqlite3', '-readonly', $config['database'], '.dump'];
        } elseif (in_array($driver, ['mysql', 'mariadb'], true)) {
            $command = [$driver === 'mariadb' ? 'mariadb-dump' : 'mysqldump', '--single-transaction', '--quick', '--hex-blob', '--triggers', '--no-tablespaces'];
            if (! empty($config['unix_socket'])) {
                $command[] = '--socket='.$config['unix_socket'];
            } else {
                $command[] = '--host='.($config['host'] ?? '127.0.0.1');
                $command[] = '--port='.($config['port'] ?? 3306);
            }
            $command[] = '--user='.$config['username'];
            $command[] = '--default-character-set='.($config['charset'] ?? 'utf8mb4');
            $command[] = '--databases';
            $command[] = $config['database'];
            $environment['MYSQL_PWD'] = $config['password'] ?? '';
        } elseif ($driver === 'pgsql') {
            $command = ['pg_dump', '--format=plain', '--no-password', '--host='.($config['host'] ?? '127.0.0.1'), '--port='.($config['port'] ?? 5432), '--username='.$config['username'], '--dbname='.$config['database']];
            $environment['PGPASSWORD'] = $config['password'] ?? '';
            $environment['PGSSLMODE'] = $config['sslmode'] ?? 'prefer';
        } else {
            return response()->json(['message' => 'SQL export is not supported for this database driver.'], 422);
        }

        $path = tempnam(sys_get_temp_dir(), 'lufera-backup-');
        if ($path === false) {
            return response()->json(['message' => 'Unable to prepare the database export.'], 503);
        }
        $output = null;
        try {
            $output = fopen($path, 'wb');
            if ($output === false) {
                throw new \RuntimeException('Unable to open backup file.');
            }
            $process = new Process(array_replace($command, [0 => $this->dumpExecutable($command[0])]), null, $environment, null, 300);
            $process->run(function (string $type, string $buffer) use ($output, $process): void {
                if ($type === Process::OUT && fwrite($output, $buffer) !== strlen($buffer)) {
                    throw new \RuntimeException('Unable to write backup file.');
                }
                $process->clearOutput();
                $process->clearErrorOutput();
            });
            fclose($output);
            $output = null;
            if (! $process->isSuccessful() || filesize($path) === 0) {
                throw new \RuntimeException('Database export command failed.');
            }

            return response()->download($path, 'lufera-backup-'.now()->format('Y-m-d-His').'.sql', [
                'Content-Type' => 'application/sql',
                'Cache-Control' => 'no-store, private',
                'X-Content-Type-Options' => 'nosniff',
            ])->deleteFileAfterSend(true);
        } catch (Throwable) {
            if (is_resource($output)) {
                fclose($output);
            }
            @unlink($path);

            return response()->json(['code' => 'BACKUP_EXPORT_FAILED', 'message' => 'Database export failed. Check that the database dump utility is available and the database account has backup permissions.'], 503);
        }
    }

    private function dumpExecutable(string $name): string
    {
        $configured = config('backup.dump_binary');
        if (is_string($configured) && $configured !== '') {
            if (! is_file($configured) || ! is_executable($configured)) {
                throw new \RuntimeException('The configured database dump utility is not executable.');
            }

            return $configured;
        }

        $directories = [
            '/opt/homebrew/bin',
            '/usr/local/bin',
            '/usr/bin',
            '/usr/local/mysql/bin',
            '/Applications/MAMP/Library/bin/mysql80/bin',
            '/Applications/MAMP/Library/bin/mysql57/bin',
            '/Applications/XAMPP/xamppfiles/bin',
        ];
        $executable = (new ExecutableFinder)->find($name, null, $directories);
        if ($executable === null && $name === 'mariadb-dump') {
            $executable = (new ExecutableFinder)->find('mysqldump', null, $directories);
        }
        if ($executable === null) {
            throw new \RuntimeException('The database dump utility could not be located.');
        }

        return $executable;
    }
}
