<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;

class RoleAccess
{
    /** @return list<string> */
    public function modules(User $user): array
    {
        $role = DB::table('roles')->where('name', $user->role ?? 'user')->where('active', true)->first();

        $modules = $role ? json_decode($role->modules, true) : [];
        if (in_array('*', $modules, true)) {
            return $modules;
        }

        $grants = DB::table('user_category_grants')->where('user_id', $user->id)->orderBy('category_id')->pluck('category_id')
            ->map(fn ($id): string => 'category:'.$id)->all();

        return array_values(array_unique([...$modules, ...$grants]));
    }

    /** @param list<int|string> $categoryIds */
    public function grantCategories(User $user, array $categoryIds): void
    {
        $modules = $this->modules($user);
        if (in_array('*', $modules, true)) {
            return;
        }

        $rows = [];
        foreach (array_unique($categoryIds) as $id) {
            if (! in_array('category:'.$id, $modules, true)) {
                $rows[] = ['user_id' => $user->id, 'category_id' => $id];
            }
        }
        if ($rows !== []) {
            DB::table('user_category_grants')->insert($rows);
        }
    }

    public function allows(User $user, string $module): bool
    {
        $modules = $this->modules($user);

        return in_array('*', $modules, true) || in_array($module, $modules, true);
    }

    /** @return list<string> */
    public function selectedCategoryIds(User $user): array
    {
        $ids = [];
        foreach ($this->modules($user) as $module) {
            if (preg_match('/^category:([1-9][0-9]*)$/D', $module, $matches)) {
                $ids[] = $matches[1];
            }
        }

        return $ids;
    }
}
