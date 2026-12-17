<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('warmap_snapshots', static function (Blueprint $table): void {
            $table->id();
            $table->string('league_slug', 16);
            $table->string('league_name', 64);
            $table->timestampTz('source_updated_at');
            $table->timestampTz('fetched_at');
            $table->smallInteger('castle_count');
            $table->smallInteger('ezomyte_count');
            $table->smallInteger('maraketh_count');
            $table->smallInteger('karui_count');
            $table->integer('total_commanders');
            $table->smallInteger('under_attack_count');
            $table->smallInteger('bloodmoon_count');
            $table->jsonb('castles')->nullable();
            $table->timestampsTz();
            $table->unique(['league_slug', 'source_updated_at']);
            $table->index(['league_slug', 'source_updated_at']);
        });

        Schema::create('warmap_events', static function (Blueprint $table): void {
            $table->id();
            $table->string('league_slug', 16);
            $table->foreignId('snapshot_id')->constrained('warmap_snapshots')->cascadeOnDelete();
            $table->smallInteger('castle_index');
            $table->smallInteger('block_x');
            $table->smallInteger('block_y');
            $table->string('event_type', 24);
            $table->string('from_faction', 24)->nullable();
            $table->string('to_faction', 24);
            $table->string('from_account', 80)->nullable();
            $table->string('to_account', 80);
            $table->double('relative_strength');
            $table->integer('commanders');
            $table->timestampTz('occurred_at');
            $table->index(['league_slug', 'occurred_at']);
            $table->index(['league_slug', 'castle_index', 'occurred_at']);
        });
    }
};
