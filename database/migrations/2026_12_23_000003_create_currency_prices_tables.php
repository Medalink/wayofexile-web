<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('currency_price_hours', static function (Blueprint $table): void {
            $table->id();
            $table->string('league', 120);
            $table->string('league_slug', 120);
            $table->timestampTz('hour');
            $table->double('divine_in_exalts');
            $table->double('chaos_in_exalts')->nullable();
            $table->integer('item_count');
            $table->timestampTz('fetched_at');
            $table->timestampsTz();
            $table->unique(['league_slug', 'hour']);
            $table->index('hour');
        });

        Schema::create('currency_prices', static function (Blueprint $table): void {
            $table->id();
            $table->foreignId('price_hour_id')->constrained('currency_price_hours')->cascadeOnDelete();
            $table->string('item_id', 255);
            $table->double('ex');
            $table->double('low');
            $table->double('high');
            $table->double('volume');
            $table->boolean('thin')->default(false);
            $table->unique(['price_hour_id', 'item_id']);
        });
    }
};
