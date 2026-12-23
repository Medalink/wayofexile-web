@extends('layouts.app')

@section('title', 'War Map · Conquerors of Wraeclast · Way of Exile')
@section('description', 'Conquerors of Wraeclast War Map for '.$warmap->league['label'].': castle holdings, active sieges, and replay timeline.')
@section('canonical', route('warmap', ['league' => $warmap->league['slug']]))

@section('head')
    @vite(['resources/css/warmap.css', 'resources/js/warmap/main.js'])
@endsection

@section('content')
<section class="war" aria-labelledby="war-title" style="--chrome:url(/art/warmap/chrome.webp)">
    <header class="war-header">
        <h1 id="war-title">War Map</h1>
        <nav class="war-switch" aria-label="League">
            @foreach($warmap->leagues as $league)
                <a href="{{ route('warmap', ['league' => $league['slug']]) }}" data-league="{{ $league['slug'] }}" title="{{ $league['label'] }}" @if($league['slug'] === $warmap->league['slug']) aria-current="page" @endif>{{ $league['shortLabel'] }}</a>
            @endforeach
        </nav>
        <input type="search" id="castle-search" aria-label="Find castles by account, number or coordinates" placeholder="Account, # or x,y">
        <div class="war-update">
            <span id="updated" role="status">{{ $warmap->meta['sourceUpdatedAt'] ?? 'Awaiting castle data' }}</span>
            <button id="replay" aria-pressed="false" aria-controls="timeline" hidden>Replay</button>
            <button id="refresh" hidden>Refresh</button>
            <button id="tactics" aria-pressed="true" hidden>Tactics</button>
            <button id="filters" aria-expanded="false" aria-controls="filters-panel" hidden>Filters</button>
            <button id="collapse" aria-controls="intel" aria-expanded="true" hidden>Hide panel</button>
        </div>
    </header>

    <div class="war-stats">
        @foreach($warmap->stats['factions'] as $name => $standing)
            <div data-standing="{{ $name }}" style="--team: {{ $standing['color'] }}; --painting:url(/art/warmap/banner-{{ strtolower($name) }}.webp)">
                <button data-filter="{{ $name }}" aria-pressed="false"><i></i>{{ $name }} <b>{{ $standing['castles'] }}</b><span class="war-delta"></span></button>
                <div class="ranks" role="group" aria-label="{{ $name }} castles by strength"></div>
            </div>
        @endforeach
    </div>

    <div class="war-share" aria-hidden="true">
        @foreach($warmap->stats['factions'] as $standing)
            <i style="--team: {{ $standing['color'] }}; flex-grow: {{ $standing['castles'] }}"></i>
        @endforeach
    </div>
    <div class="war-tools" id="filters-panel" hidden>
        <button data-filter="siege" aria-pressed="false">Under Attack</button>
        <button data-filter="front" aria-pressed="false">Frontline</button>
        <button data-filter="weak" aria-pressed="false">Weak &lt; 25%</button>
    </div>
    <div class="war-workspace" hidden>
        <div class="war-map">
            <div class="war-viewport">
                <div class="war-stage" tabindex="0" role="region" aria-label="War Map. Arrow keys pan, plus and minus zoom, zero fits the map, Escape clears selection.">
                    <canvas id="flat" aria-hidden="true"></canvas>
                    <canvas id="territory" hidden aria-hidden="true"></canvas>
                    <canvas id="labels" aria-hidden="true"></canvas>
                </div>
                <div id="tactical-summary" hidden>
                    <details id="leaders" open>
                        <summary>Castles by strength <span>Commanders</span></summary>
                        <div></div>
                    </details>
                    <div class="war-key">
                        <span>Strength rank · 1+ commander</span>
                        <span>▼ &nbsp; Weak &lt; 25%</span>
                        <span>1+ commander, ≥75% strength ➜ Weakest unlocked enemy</span>
                        <span>Flipped &lt; 1 hour</span>
                    </div>
                </div>
                <div class="war-footer">
                    <output id="map-status"></output>
                    <div class="war-total">
                        <span id="commanders">{{ number_format($warmap->stats['totalCommanders']) }} commanders</span>
                        <span id="sieges">{{ $warmap->stats['underAttackCount'] }} under attack</span>
                    </div>
                    <div class="war-controls">
                        <button id="perspective" aria-label="3D view" aria-pressed="false" disabled><span>2D</span><span>3D</span></button>
                        <button id="zoom-in" aria-label="Zoom in">+</button>
                        <button id="zoom-out" aria-label="Zoom out">−</button>
                        <button id="fit">Fit</button>
                    </div>
                </div>
            </div>
            <section id="timeline" aria-label="Replay Timeline" hidden>
                <p id="replay-message" role="status"></p>
                <div id="replay-controls" hidden>
                    <div class="war-times">
                        <time id="frame-time"></time>
                        <span id="local-time"></span>
                        <strong id="flips"></strong>
                    </div>
                    <div class="war-track">
                        <input id="scrub" type="range" step="1" aria-label="Replay time">
                        <span id="ticks" aria-hidden="true"></span>
                    </div>
                    <button id="play">Play</button>
                    <button id="speed" aria-label="Playback speed">1x</button>
                    <button id="copy-link">Copy link</button>
                </div>
                <button id="live">Back to Live</button>
            </section>
        </div>
        <aside id="intel" aria-label="Castle intelligence">
            <div class="war-tabs" role="tablist" aria-label="War map details">
                <button id="inspect-tab" role="tab" aria-controls="inspect" aria-selected="true">Inspector</button>
                <button id="attack-tab" role="tab" aria-controls="attack" aria-selected="false" tabindex="-1">Attack Plan</button>
                <button id="feed-tab" role="tab" aria-controls="feed" aria-selected="false" tabindex="-1">War Feed</button>
            </div>
            <section id="inspect" role="tabpanel" tabindex="0" aria-labelledby="inspect-tab"></section>
            <section id="attack" role="tabpanel" tabindex="0" aria-labelledby="attack-tab" hidden>
                <section id="war-room" aria-label="War Room"></section>
                <h2>Your faction and start</h2>
                <div class="war-switch" role="group" aria-label="Your faction">
                    <button data-faction="" aria-pressed="true">None</button>
                    @foreach($warmap->stats['factions'] as $name => $standing)
                        <button style="--team: {{ $standing['color'] }}" data-faction="{{ $name }}" aria-pressed="false">{{ $name }}</button>
                    @endforeach
                </div>
                <label for="my-account">Your full account tag</label>
                <input id="my-account" placeholder="Name#1234" autocomplete="off" maxlength="80">
                <div id="targets"></div>
            </section>
            <section id="feed" role="tabpanel" tabindex="0" aria-labelledby="feed-tab" hidden></section>
        </aside>
    </div>
    <noscript>Enable JavaScript to explore the War Map and plan attacks.</noscript>
</section>
<script type="application/json" id="warmap-data">{!! Js::encode($warmap) !!}</script>
@endsection
