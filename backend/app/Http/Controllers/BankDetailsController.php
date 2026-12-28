<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class BankDetailsController extends Controller
{
    public function show(): JsonResponse
    {
        return response()->json(['bank_details' => $this->details()])->header('Cache-Control', 'no-store');
    }

    public function checkout(): JsonResponse
    {
        $details = $this->details();
        unset($details['version']);

        return response()->json(['bank_details' => $details])->header('Cache-Control', 'private, no-store');
    }

    public function update(Request $request): JsonResponse
    {
        $values = $request->validate([
            'bank_name' => ['required', 'string', 'max:255'],
            'account_name' => ['required', 'string', 'max:255'],
            'account_number' => ['required', 'string', 'max:100', 'regex:/^[a-zA-Z0-9 -]+$/D'],
            'branch' => ['required', 'string', 'max:255'],
            'ifsc_code' => ['nullable', 'string', 'regex:/^[A-Z]{4}0[A-Z0-9]{6}$/D'],
            'micr' => ['nullable', 'string', 'regex:/^[0-9]{9}$/D'],
            'swift_code' => ['nullable', 'string', 'regex:/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/D'],
            'version' => ['required', 'integer', 'min:0'],
        ]);
        $details = DB::transaction(function () use ($request, $values): array {
            DB::table('bank_details')->insertOrIgnore([
                'id' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            $current = DB::table('bank_details')->where('id', 1)->lockForUpdate()->firstOrFail();
            abort_unless((int) $current->version === (int) $values['version'], 409, 'Bank details changed while you were editing. Reload the saved details and try again.');
            DB::table('bank_details')->where('id', 1)->update([
                ...$values,
                'ifsc_code' => $values['ifsc_code'] ?? '',
                'micr' => $values['micr'] ?? '',
                'swift_code' => $values['swift_code'] ?? '',
                'version' => $current->version + 1,
                'updated_by' => $request->user()->id,
                'updated_at' => now(),
            ]);

            return $this->details();
        });

        return response()->json(['message' => 'Bank details updated successfully.', 'bank_details' => $details])->header('Cache-Control', 'no-store');
    }

    /** @return array<string, int|string> */
    private function details(): array
    {
        $record = DB::table('bank_details')->where('id', 1)->first();

        return [
            'bank_name' => $record?->bank_name ?? '', 'account_name' => $record?->account_name ?? '',
            'account_number' => $record?->account_number ?? '', 'branch' => $record?->branch ?? '',
            'ifsc_code' => $record?->ifsc_code ?? '', 'micr' => $record?->micr ?? '',
            'swift_code' => $record?->swift_code ?? '', 'version' => (int) ($record?->version ?? 0),
        ];
    }
}
