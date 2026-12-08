<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('installs', function (Blueprint $table): void {
            $table->id();
            $table->string('install_id', 40)->unique();
            $table->char('token_hash', 64)->unique();
            $table->string('app_version', 32);
            $table->string('platform', 32);
            $table->string('account_name', 64)->nullable();
            $table->timestampTz('linked_at')->nullable();
            $table->timestampTz('last_seen_at')->nullable();
            $table->timestampsTz();
        });

        Schema::create('link_codes', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('install_id')->constrained('installs')->cascadeOnDelete();
            $table->char('code_hash', 64)->unique();
            $table->timestampTz('expires_at');
            $table->timestampTz('used_at')->nullable();
            $table->timestampTz('created_at');
            $table->index(['install_id', 'used_at']);
        });

        Schema::create('characters', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('install_id')->constrained('installs')->cascadeOnDelete();
            $table->string('slug', 96)->unique();
            $table->string('name', 80);
            $table->string('class_name', 64)->nullable();
            $table->smallInteger('level')->nullable();
            $table->string('patch', 32)->nullable();
            $table->string('area_id', 96)->nullable();
            $table->string('area_name', 120)->nullable();
            $table->jsonb('shared_groups');
            $table->bigInteger('session_secs')->nullable();
            $table->double('load_secs')->nullable();
            $table->bigInteger('xp_per_hour')->nullable();
            $table->integer('deaths')->nullable();
            $table->integer('maps_completed')->nullable();
            $table->integer('map_avg_secs')->nullable();
            $table->jsonb('visited_areas')->nullable();
            $table->jsonb('level_times')->nullable();
            $table->jsonb('rewards_earned')->nullable();
            $table->jsonb('campaign_bonuses')->nullable();
            $table->jsonb('map_runs')->nullable();
            $table->jsonb('build_summary')->nullable();
            $table->integer('sync_count')->default(0);
            $table->timestampTz('last_synced_at')->nullable();
            $table->timestampsTz();
            $table->unique(['install_id', 'name']);
            $table->index('last_synced_at');
            $table->index('level');
        });

        Schema::create('sync_logs', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('install_id')->constrained('installs')->cascadeOnDelete();
            $table->foreignId('character_id')->nullable()->constrained('characters')->nullOnDelete();
            $table->jsonb('groups');
            $table->jsonb('refused_groups');
            $table->integer('payload_bytes');
            $table->timestampTz('created_at');
            $table->index(['install_id', 'created_at']);
        });
    }
};
