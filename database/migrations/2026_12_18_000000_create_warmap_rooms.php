<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('warmap_rooms', static function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('league_slug', 16)->index();
            $table->string('faction', 24);
            $table->string('invite_hash', 64);
            $table->unsignedInteger('revision')->default(1);
            $table->jsonb('plan');
            $table->timestampTz('expires_at')->index();
            $table->timestampsTz();
        });

        Schema::create('warmap_room_members', static function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('room_id')->constrained('warmap_rooms')->cascadeOnDelete();
            $table->string('token_hash', 64)->unique();
            $table->string('display_name', 24);
            $table->string('role', 16);
            $table->timestampsTz();
            $table->index(['room_id', 'created_at']);
        });
    }
};
