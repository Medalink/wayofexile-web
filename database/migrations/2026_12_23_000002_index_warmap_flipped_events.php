<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public $withinTransaction = false;

    public function up(): void
    {
        $invalid = DB::selectOne(
            'SELECT 1
             FROM pg_index i
             JOIN pg_class c ON c.oid = i.indexrelid
             JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = current_schema()
               AND c.relname = ?
               AND NOT i.indisvalid',
            ['warmap_events_league_flipped_occurred_idx'],
        );
        if ($invalid !== null) {
            DB::statement('DROP INDEX CONCURRENTLY IF EXISTS warmap_events_league_flipped_occurred_idx');
        }

        DB::statement("CREATE INDEX CONCURRENTLY IF NOT EXISTS warmap_events_league_flipped_occurred_idx ON warmap_events (league_slug, occurred_at) WHERE event_type = 'flipped'");
    }
};
