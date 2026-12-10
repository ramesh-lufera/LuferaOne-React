<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class CheckoutQuote
{
    public function calculate(array $items, ?string $code): array
    {
        $code = Str::upper(trim($code ?? ''));
        $promotion = $code !== '' ? DB::table('promotions')->where('code', $code)->first() : null;
        $today = now('Asia/Kolkata')->toDateString();
        if ($code !== '' && (! $promotion || ! $promotion->active || $promotion->start > $today || $promotion->end < $today)) {
            throw ValidationException::withMessages(['promo_code' => 'This promo code is invalid, inactive, or outside its valid dates.']);
        }
        $packageIds = $promotion ? DB::table('promotion_packages')->where('promotion_id', $promotion->id)->pluck('package_id')->all() : [];
        $productIds = $promotion ? DB::table('promotion_products')->where('promotion_id', $promotion->id)->pluck('product_id')->all() : [];
        $components = [];
        $seen = [];
        foreach ($items as $index => $entry) {
            $kind = $entry['kind'];
            $key = $kind.':'.$entry['filename'];
            if (isset($seen[$key])) {
                throw ValidationException::withMessages(['items' => 'The cart contains a duplicate item.']);
            }
            $seen[$key] = true;
            $record = DB::table($kind)->where('page_slug', $entry['filename'])->first();
            if (! $record) {
                throw ValidationException::withMessages(['items' => 'A cart item is no longer available. Remove it and try again.']);
            }
            if ($kind === 'packages') {
                $terms = json_decode($record->durations, true, flags: JSON_THROW_ON_ERROR);
                $term = $terms[$entry['selected']] ?? null;
                if (! $term) {
                    throw ValidationException::withMessages(['items' => 'The selected package duration is no longer available. Reload your cart.']);
                }
            } else {
                if ((int) $entry['selected'] !== 0) {
                    throw ValidationException::withMessages(['items' => 'The selected product duration is invalid.']);
                }
                $term = ['value' => $record->duration_value, 'unit' => $record->duration_unit, 'price' => $record->price];
            }
            $eligible = in_array($record->id, $kind === 'packages' ? $packageIds : $productIds);
            $components[] = $this->component($record, $term, $key, $kind, false, $eligible);
            $addonIds = array_map('intval', $entry['addonIds'] ?? []);
            $allowed = json_decode($record->addon_product_ids ?? '[]', true, flags: JSON_THROW_ON_ERROR);
            if (($kind === 'products' && in_array((int) $record->id, $addonIds, true)) || count($addonIds) !== count(array_unique($addonIds)) || array_diff($addonIds, $allowed)) {
                throw ValidationException::withMessages(['items' => 'An add-on is no longer offered for this package. Reload your cart.']);
            }
            $addons = DB::table('products')->whereIn('id', $addonIds)->get();
            if ($addons->count() !== count($addonIds)) {
                throw ValidationException::withMessages(['items' => 'An add-on is no longer available. Reload your cart.']);
            }
            foreach ($addons as $addon) {
                $components[] = $this->component($addon, ['value' => $addon->duration_value, 'unit' => $addon->duration_unit, 'price' => $addon->price], $key, 'products', true,
                    $promotion && ($promotion->applies_to_addons || in_array($addon->id, $productIds)));
            }
        }
        $eligibleCents = array_sum(array_column(array_filter($components, fn (array $part): bool => $part['eligible']), 'price_cents'));
        if ($promotion && $eligibleCents <= 0) {
            throw ValidationException::withMessages(['promo_code' => 'This promo code does not apply to the selected items in your cart.']);
        }
        $discountCents = ! $promotion ? 0 : ($promotion->type === 'Percentage'
            ? (int) round($eligibleCents * (float) $promotion->discount / 100)
            : min($eligibleCents, (int) round((float) $promotion->discount * 100)));
        $allocated = 0;
        $eligibleSoFar = 0;
        $subtotal = 0;
        $taxTotal = 0;
        $total = 0;
        $lines = [];
        foreach ($components as $part) {
            $partDiscount = 0;
            if ($part['eligible'] && $eligibleCents > 0) {
                $eligibleSoFar += $part['price_cents'];
                $target = (int) round($discountCents * $eligibleSoFar / $eligibleCents);
                $partDiscount = $target - $allocated;
                $allocated = $target;
            }
            $original = $this->amounts($part['price_cents'], $part['tax']);
            $discounted = $this->amounts($part['price_cents'] - $partDiscount, $part['tax']);
            $subtotal += $original['total'];
            $taxTotal += $discounted['tax'];
            $total += $discounted['total'];
            $lines[] = [
                'key' => $part['key'], 'id' => $part['id'], 'kind' => $part['kind'], 'name' => $part['name'],
                'is_addon' => $part['is_addon'], 'duration' => $part['duration'], 'eligible' => $part['eligible'],
                'subtotal' => $this->money($original['total']), 'discount' => $this->money($original['total'] - $discounted['total']),
                'base_amount' => $this->money($discounted['base']), 'tax_amount' => $this->money($discounted['tax']),
                'total' => $this->money($discounted['total']), 'tax' => $part['tax'],
            ];
        }

        return ['currency' => 'INR', 'promo_code' => $promotion?->code, 'promotion_id' => $promotion?->id,
            'subtotal' => $this->money($subtotal), 'discount' => $this->money($subtotal - $total),
            'tax' => $this->money($taxTotal), 'total' => $this->money($total), 'items' => $lines];
    }

    private function component(object $record, array $term, string $key, string $kind, bool $isAddon, bool $eligible): array
    {
        $tax = $record->tax_id ? DB::table('taxes')->select('name', 'rate', 'type')->find($record->tax_id) : null;

        return ['key' => $key, 'id' => $record->id, 'kind' => $kind, 'name' => $record->name,
            'is_addon' => $isAddon, 'duration' => ['value' => $term['value'], 'unit' => $term['unit']],
            'price_cents' => (int) round((float) $term['price'] * 100), 'tax' => $tax ? (array) $tax : null, 'eligible' => $eligible];
    }

    public function taxInclusivePrice(string|float $price, ?array $tax): string
    {
        return $this->money($this->amounts((int) round((float) $price * 100), $tax)['total']);
    }

    private function amounts(int $price, ?array $tax): array
    {
        $rate = (int) round((float) ($tax['rate'] ?? 0) * 100);
        $inclusive = ($tax['type'] ?? '') === 'inclusive';
        $taxCents = (int) round($price * $rate / ($inclusive ? 10000 + $rate : 10000));

        return ['base' => $inclusive ? $price - $taxCents : $price, 'tax' => $taxCents, 'total' => $inclusive ? $price : $price + $taxCents];
    }

    private function money(int $cents): string
    {
        return number_format($cents / 100, 2, '.', '');
    }
}
