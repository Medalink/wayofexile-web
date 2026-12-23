@extends('layouts.app')

@section('title', 'Guilds - Way of Exile')
@section('description', 'Shared Path of Exile 2 guild rosters built from linked Way of Exile desktop installs.')
@section('canonical', route('guilds.index'))

@section('content')
<div class="wrap page">
    <section class="page-head" aria-labelledby="h-guilds">
        <div class="sec-head guild-head-row">
            <h1 id="h-guilds">Guilds</h1>
            <span class="grow"></span>
            <a href="{{ url('/api/v1/public/guilds') }}">Public JSON</a>
        </div>
        <p>Shared rosters built from linked Way of Exile installs. Every character follows its own opt-in sync group settings.</p>
    </section>

    <section class="doc-section" aria-label="Guild directory">
        <form class="bigsearch" role="search" method="get" action="{{ route('guilds.index') }}">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <circle cx="9" cy="9" r="6"/>
                <path d="M13.5 13.5L18 18" stroke-linecap="round"/>
            </svg>
            <label class="sr-only" for="guild-q">Search guilds</label>
            <input id="guild-q" type="search" name="q" value="{{ $search }}" placeholder="Search a guild name or tag">
            @if($search !== '')
                <a class="btn" data-quiet data-small href="{{ route('guilds.index') }}">Clear</a>
            @endif
            <button class="btn" data-small type="submit">Filter</button>
        </form>

        @if($guilds === [])
            <div class="empty">
                @if($search !== '')
                    <p>No guilds match "{{ $search }}".</p>
                @else
                    <p>No guilds have been created yet. Create or join a guild from the Way of Exile desktop app or via <code>POST /api/v1/guilds</code>.</p>
                @endif
            </div>
        @else
            <div class="guild-grid">
                @foreach($guilds as $guild)
                    <a class="guild-card" href="{{ route('guilds.show', $guild['slug']) }}">
                        <div class="guild-card-top">
                            @if($guild['tag'])
                                <span class="chip" data-tone="accent">[{{ $guild['tag'] }}]</span>
                            @endif
                            <h2>{{ $guild['name'] }}</h2>
                        </div>
                        @if($guild['description'])
                            <p class="guild-desc">{{ $guild['description'] }}</p>
                        @endif
                        <dl class="guild-stats">
                            <div><dt>Members</dt><dd class="num">{{ number_format($guild['memberCount']) }}</dd></div>
                            <div><dt>Characters</dt><dd class="num">{{ number_format($guild['characterCount']) }}</dd></div>
                            <div><dt>Top level</dt><dd class="num">{{ $guild['topLevel'] ?? '--' }}</dd></div>
                            <div><dt>Maps</dt><dd class="num">{{ number_format($guild['totalMapsCompleted']) }}</dd></div>
                        </dl>
                    </a>
                @endforeach
            </div>
        @endif
    </section>
</div>
@endsection
