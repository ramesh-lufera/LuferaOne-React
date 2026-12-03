<?php

namespace App\Http\Controllers;

use App\Models\Promotion;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class PromotionController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(['data' => $this->records(Promotion::latest('id')->get())]);
    }

    public function options(Request $request, string $catalog): JsonResponse
    {
        $request->validate(['page' => ['sometimes', 'integer', 'min:1']]);

        return response()->json(DB::table($catalog)->select('id', 'name')->orderBy('id')->paginate(50));
    }

    public function store(Request $request): JsonResponse
    {
        return $this->save($request, new Promotion);
    }

    public function update(Request $request, Promotion $promotion): JsonResponse
    {
        return $this->save($request, $promotion);
    }

    private function save(Request $request, Promotion $promotion): JsonResponse
    {
        if (is_string($request->input('code'))) {
            $request->merge(['code' => Str::upper(trim($request->input('code')))]);
        }

        $applies = $request->input('applies');
        $applies = is_array($applies) ? $applies : [];
        $data = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'code' => ['required', 'string', 'max:150', Rule::unique('promotions')->ignore($promotion)],
            'description' => ['nullable', 'string', 'max:2000'],
            'type' => ['required', Rule::in(['Percentage', 'Fixed Amount'])],
            'discount' => ['required', 'numeric', 'decimal:0,2', 'min:0.01', $request->input('type') === 'Percentage' ? 'max:100' : 'max:9999999999.99'],
            'start' => ['required', 'date_format:Y-m-d'],
            'end' => ['required', 'date_format:Y-m-d', 'after:start'],
            'active' => ['required', 'boolean'],
            'applies' => ['required', 'array', 'list', 'min:1'],
            'applies.*' => ['required', 'string', 'distinct', Rule::in(['Packages', 'Products', 'Add-on Services'])],
            'packageIds' => [in_array('Packages', $applies, true) ? 'required' : 'prohibited', 'array', 'list'],
            'packageIds.*' => ['required', 'integer', 'distinct', 'exists:packages,id'],
            'productIds' => [in_array('Products', $applies, true) ? 'required' : 'prohibited', 'array', 'list'],
            'productIds.*' => ['required', 'integer', 'distinct', 'exists:products,id'],
        ]);

        $created = ! $promotion->exists;
        try {
            $promotion = DB::transaction(function () use ($promotion, $data): Promotion {
                if ($promotion->exists) {
                    $promotion = Promotion::query()->lockForUpdate()->findOrFail($promotion->id);
                }
                $promotion->fill($data);
                $promotion->applies_to_addons = in_array('Add-on Services', $data['applies'], true);
                $promotion->save();

                $this->replaceTargets($promotion->id, 'packages', 'package_id', $data['packageIds'] ?? []);
                $this->replaceTargets($promotion->id, 'products', 'product_id', $data['productIds'] ?? []);

                return $promotion;
            });
        } catch (UniqueConstraintViolationException $exception) {
            if (! Promotion::where('code', $data['code'])->where('id', '!=', $promotion->id ?? 0)->exists()) {
                throw $exception;
            }
            throw ValidationException::withMessages(['code' => 'This coupon code is already in use.']);
        }

        return response()->json(['promotion' => $this->records(collect([$promotion]))->first()], $created ? 201 : 200);
    }

    private function replaceTargets(int $promotionId, string $catalog, string $foreignKey, array $ids): void
    {
        $table = DB::table("promotion_{$catalog}");
        $table->where('promotion_id', $promotionId)->delete();
        foreach (array_chunk($ids, 500) as $chunk) {
            $table->insert(array_map(fn ($id) => ['promotion_id' => $promotionId, $foreignKey => $id], $chunk));
        }
    }

    private function records(Collection $promotions): Collection
    {
        $ids = $promotions->pluck('id');
        $packages = $this->catalogTargets($ids, 'packages', 'package_id');
        $products = $this->catalogTargets($ids, 'products', 'product_id');

        return $promotions->map(function (Promotion $promotion) use ($packages, $products): array {
            $selectedPackages = $packages->get($promotion->id, collect());
            $selectedProducts = $products->get($promotion->id, collect());
            $applies = array_values(array_filter([
                $selectedPackages->isNotEmpty() ? 'Packages' : null,
                $selectedProducts->isNotEmpty() ? 'Products' : null,
                $promotion->applies_to_addons ? 'Add-on Services' : null,
            ]));

            return $promotion->toArray() + [
                'applies' => $applies,
                'packageIds' => $selectedPackages->pluck('id')->map(fn ($id) => (string) $id),
                'productIds' => $selectedProducts->pluck('id')->map(fn ($id) => (string) $id),
                'selectedPackages' => $selectedPackages->map(fn ($item) => ['id' => $item->id, 'name' => $item->name]),
                'selectedProducts' => $selectedProducts->map(fn ($item) => ['id' => $item->id, 'name' => $item->name]),
            ];
        });
    }

    private function catalogTargets(Collection $promotionIds, string $catalog, string $foreignKey): Collection
    {
        return DB::table("promotion_{$catalog} as targets")
            ->join($catalog, "{$catalog}.id", '=', "targets.{$foreignKey}")
            ->whereIntegerInRaw('targets.promotion_id', $promotionIds)
            ->orderBy("{$catalog}.id")
            ->get(['targets.promotion_id', "{$catalog}.id", "{$catalog}.name"])
            ->groupBy('promotion_id');
    }
}
