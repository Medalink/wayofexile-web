<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('guilds', static function (Blueprint $table): void {
            $table->id();
            $table->string('slug', 96)->unique();
            $table->string('name', 64);
            $table->string('tag', 12)->nullable();
            $table->string('description', 280)->nullable();
            $table->char('invite_hash', 64)->unique();
            $table->foreignId('owner_install_id')->constrained('installs')->cascadeOnDelete();
            $table->timestampsTz();
        });

        Schema::create('guild_members', static function (Blueprint $table): void {
            $table->id();
            $table->foreignId('guild_id')->constrained('guilds')->cascadeOnDelete();
            $table->foreignId('install_id')->constrained('installs')->cascadeOnDelete();
            $table->string('role', 16);
            $table->timestampTz('joined_at');
            $table->timestampsTz();
            $table->unique(['guild_id', 'install_id']);
            $table->index(['install_id', 'created_at']);
        });
    }
};
