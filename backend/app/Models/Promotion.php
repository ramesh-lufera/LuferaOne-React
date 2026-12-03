<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Promotion extends Model
{
    protected $fillable = ['name', 'code', 'description', 'type', 'discount', 'start', 'end', 'active', 'applies_to_addons'];

    protected $hidden = ['applies_to_addons', 'created_at', 'updated_at'];

    protected function casts(): array
    {
        return [
            'active' => 'boolean',
            'applies_to_addons' => 'boolean',
            'discount' => 'decimal:2',
            'start' => 'date:Y-m-d',
            'end' => 'date:Y-m-d',
        ];
    }
}
