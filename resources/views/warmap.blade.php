@extends('layouts.app')

@section('title', 'War Map · Conquerors of Wraeclast · Way of Exile')

@section('content')
<section class="wrap war-shell" aria-labelledby="war-title">
    <h1 id="war-title">Conquerors of Wraeclast War Map</h1>
    <nav class="war-leagues" aria-label="League">
        @foreach($warmap->leagues as $league)
            <a href="{{ route('warmap', ['league' => $league['slug']]) }}" @if($league['slug'] === $warmap->league['slug']) aria-current="page" @endif>{{ $league['label'] }}</a>
        @endforeach
    </nav>

    @if($warmap->meta['sourceUpdatedAt'] === null)
        <p class="muted">Castle data is unavailable for {{ $warmap->league['label'] }}. Check back after the next update.</p>
    @endif
    @if($warmap->meta['sourceUpdatedAt'] !== null)
        <p>{{ $warmap->meta['castleCount'] }} of {{ $warmap->meta['totalSlots'] }} castles held · {{ number_format($warmap->stats['totalCommanders']) }} commanders · {{ $warmap->stats['underAttackCount'] }} under attack</p>
        <ul class="war-standings" aria-label="Faction territory">
            @foreach($warmap->stats['factions'] as $name => $standing)
                <li style="--faction: {{ $standing['color'] }}; background-image: linear-gradient(transparent, var(--sd-canvas) 80%), url('/art/warmap/banner-{{ strtolower($name) }}.webp')">
                    <h2>{{ $name }}</h2>
                    <p>{{ $standing['castles'] }} {{ Str::plural('castle', $standing['castles']) }} · {{ number_format($standing['commanders']) }} {{ Str::plural('commander', $standing['commanders']) }}</p>
                </li>
            @endforeach
        </ul>
        <p class="muted">
            @if($warmap->meta['stale']) Updates delayed. @endif
            Grinding Gear Games last updated the map <time datetime="{{ $warmap->meta['sourceUpdatedAt'] }}">{{ \Carbon\CarbonImmutable::parse($warmap->meta['sourceUpdatedAt'])->diffForHumans() }}</time>.
        </p>
    @endif
</section>
@endsection
