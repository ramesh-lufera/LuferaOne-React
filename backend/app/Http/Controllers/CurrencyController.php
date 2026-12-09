<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class CurrencyController extends Controller
{
    private const DEFAULT_CODE = 'USD';

    public function index(): JsonResponse
    {
        return response()->json(['data' => $this->currencies()]);
    }

    public function active(): JsonResponse
    {
        $currency = DB::table('currencies')->where('active', true)->orderBy('id')
            ->first(['code', 'symbol']);
        abort_unless($currency, 503, 'No active currency is available.');

        return response()->json(['currency' => $currency]);
    }

    public function store(Request $request): JsonResponse
    {
        return $this->save($request);
    }

    public function update(Request $request, string $currency): JsonResponse
    {
        return $this->save($request, $currency);
    }

    public function destroy(string $currency): JsonResponse
    {
        return DB::transaction(function () use ($currency): JsonResponse {
            $this->lockDefault();
            $this->findEditable($currency);
            DB::table('currencies')->where('id', $currency)->delete();
            $this->refreshDefaultStatus();

            return $this->index();
        }, 5);
    }

    private function save(Request $request, ?string $currency = null): JsonResponse
    {
        if (is_string($request->input('code'))) {
            $request->merge(['code' => strtoupper($request->input('code'))]);
        }

        return DB::transaction(function () use ($request, $currency): JsonResponse {
            $this->lockDefault();
            $record = $currency === null ? null : $this->findEditable($currency);
            $presence = $record ? ['sometimes', 'required'] : ['required'];
            $codeRule = Rule::unique('currencies', 'code');
            if ($record) {
                $codeRule->ignore($record->id);
            }
            $data = $request->validate([
                'name' => [...$presence, 'string', 'max:80'],
                'code' => [...$presence, 'string', 'regex:/^[A-Z0-9]{2,10}$/D', $codeRule],
                'symbol' => [...$presence, 'string', 'max:8'],
                'type' => [...$presence, Rule::in(['Fiat', 'Cryptocurrency'])],
                'active' => [...$presence, 'boolean'],
            ]);

            if (! empty($data['active'])) {
                DB::table('currencies')->where('active', true)
                    ->when($record, fn ($query) => $query->where('id', '!=', $record->id))
                    ->update(['active' => false, 'updated_at' => now()]);
            }

            $fields = [...$data, 'updated_at' => now()];
            if ($record) {
                DB::table('currencies')->where('id', $record->id)->update($fields);
            } else {
                DB::table('currencies')->insert($fields + ['created_at' => $fields['updated_at']]);
            }
            $this->refreshDefaultStatus();

            return response()->json(['data' => $this->currencies()], $record ? 200 : 201);
        }, 5);
    }

    private function lockDefault(): void
    {
        DB::table('currencies')->where('code', self::DEFAULT_CODE)->lockForUpdate()->first();
    }

    private function findEditable(string $currency): object
    {
        $record = DB::table('currencies')->find($currency);
        abort_unless($record, 404);
        abort_if($record->code === self::DEFAULT_CODE, 422, 'The default currency cannot be edited or deleted.');

        return $record;
    }

    private function refreshDefaultStatus(): void
    {
        $activeId = DB::table('currencies')->where('code', '!=', self::DEFAULT_CODE)
            ->where('active', true)->orderBy('id')->value('id')
            ?? DB::table('currencies')->where('code', self::DEFAULT_CODE)->value('id');

        DB::table('currencies')->where('id', '!=', $activeId)->where('active', true)
            ->update(['active' => false, 'updated_at' => now()]);
        DB::table('currencies')->where('id', $activeId)->where('active', false)
            ->update(['active' => true, 'updated_at' => now()]);
    }

    private function currencies(): array
    {
        return DB::table('currencies')->orderBy('id')->get(['id', 'name', 'code', 'symbol', 'type', 'active'])
            ->map(fn (object $record): array => [
                ...((array) $record),
                'active' => (bool) $record->active,
                'isDefault' => $record->code === self::DEFAULT_CODE,
            ])->all();
    }
}
