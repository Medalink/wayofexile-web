@extends('layouts.app')

@section('title', $character->name.' - Way of Exile')

@php
    use App\Support\PathPin;

    $url = route('characters.show', $character->slug);
    $pins = $profile->level !== null ? [new PathPin($character->name, $url, $profile->level, $profile->color)] : [];
    $earned = $character->earnedBonusesCount();
    $missed = $character->missedBonusesCount();
@endphp

@section('content')
<section class="cx-stage art" style="--cls: {{ $profile->color }}; background-image: url({{ $profile->artUrl }})" aria-labelledby="ch-name">
    <div class="wrap">
        <b class="numeral">{{ $profile->level ?? '--' }}</b>
        <div>
            <h1 id="ch-name" class="cx-name">{{ $character->name }}</h1>
            <p class="cx-line">
                <i class="cls"></i>
                @if($character->class_name)
                    <b>{{ $character->class_name }}</b>
                @endif
                @if($profile->areaName)
                    <span>{{ $profile->areaName }}</span>
                @endif
                @if($profile->tierLine)
                    <span class="muted">{{ $profile->tierLine }}</span>
                @endif
                @if($character->patch)
                    <span class="muted">Patch {{ $character->patch }}</span>
                @endif
            </p>
            <p class="cx-links">
                @if($character->install->account_name)
                    <span class="chip" data-tone="accent" title="Self-reported display label">Label: {{ $character->install->account_name }} (unverified)</span>
                @endif
                <a href="{{ url('/api/v1/public/characters/'.$character->slug) }}">JSON</a>
                <a href="{{ route('home') }}">All characters</a>
            </p>
        </div>
        @if($profile->figures !== [])
            <div class="figs">
                @foreach($profile->figures as $figure)
                    <div class="fig"><span>{{ $figure['label'] }}</span><b>{{ $figure['value'] }}</b></div>
                @endforeach
            </div>
        @endif
    </div>
</section>

<div class="wrap cx-body" style="--cls: {{ $profile->color }}">
    <section class="sec sec-first" aria-label="Path to level 100" style="--acts-h: 132px">
        @include('partials.path', ['pins' => $pins, 'level' => $profile->level, 'compact' => true])
    </section>

    <nav class="secnav" aria-label="Character sections">
        @if($profile->sharesRewards)
            <a href="#bonuses">Campaign bonuses</a>
        @endif
        @if($profile->sharesAreas)
            <a href="#maps">Waystone maps</a>
        @endif
        @if($profile->splits !== [])
            <a href="#levels">Level splits</a>
        @endif
        @if($profile->build !== null)
            <a href="#build">Build</a>
        @endif
        <a href="#groups">Sync groups</a>
    </nav>

    @if($profile->sharesRewards)
        <section class="sec" id="bonuses" aria-labelledby="h-bonuses">
            <div class="sec-head">
                <h2 id="h-bonuses">Permanent campaign bonuses</h2>
                <span class="grow"></span>
                <span class="num muted">{{ $earned }} of {{ $character->totalBonusesCount() }} earned, {{ $missed }} missed</span>
            </div>
            @forelse($profile->bonusActs as $act)
                <div class="bn-act">
                    <div class="bn-art art" style="background-image: url({{ $act['art'] }})">
                        <div><b>{{ $act['name'] }}</b><span class="num">{{ $act['earned'] }} of {{ $act['total'] }}</span></div>
                    </div>
                    <div class="bn-tiles">
                        @foreach($act['tiles'] as $tile)
                            <div class="bn" data-state="{{ $tile['state'] }}">
                                <i class="mk"></i>
                                <b>{{ $tile['reward'] }}</b>
                                <span>{{ $tile['where'] }}</span>
                                <span>{{ $tile['boss'] }}</span>
                                <span class="st">{{ ucfirst($tile['state']) }}</span>
                            </div>
                        @endforeach
                    </div>
                </div>
            @empty
                <p class="empty">No campaign bonus stops recorded yet.</p>
            @endforelse
        </section>
    @endif

    @if($profile->sharesAreas)
        <section class="sec" id="maps" aria-labelledby="h-maps">
            <div class="sec-head">
                <h2 id="h-maps">Waystone map runs</h2>
                <span class="grow"></span>
                <span class="num muted">{{ count($profile->runs) }} recorded</span>
            </div>
            @if($profile->runs === [])
                <p class="empty">No Waystone map runs recorded yet.</p>
            @else
                <div class="scroll-x">
                    <div class="runs" role="table" aria-labelledby="h-maps" @if($profile->sharesDeaths) data-deaths @endif>
                        <div class="run-head" role="row">
                            <span role="columnheader">Tier</span>
                            <span role="columnheader">Map</span>
                            <span role="columnheader">Clear time</span>
                            <span aria-hidden="true"></span>
                            <span role="columnheader">Portals</span>
                            @if($profile->sharesDeaths)
                                <span role="columnheader">Deaths</span>
                            @endif
                            <span role="columnheader">State</span>
                        </div>
                        @foreach($profile->runs as $run)
                            <div class="run" role="row" @if($run['active']) data-active @endif>
                                <span class="tier" role="cell">{{ $run['tier'] }}</span>
                                <span class="run-name" role="cell"><b>{{ $run['name'] }}</b><span>Area level {{ $run['level'] }}</span></span>
                                <span class="run-bar" aria-hidden="true" style="--p: {{ $run['share'] }}"><i></i></span>
                                <span class="num run-time" role="cell">{{ $run['duration'] }}</span>
                                <span class="num run-portals" role="cell" data-label="Portals">{{ $run['portals'] }}</span>
                                @if($profile->sharesDeaths)
                                    <span class="num run-deaths" role="cell" data-label="Deaths" @if($run['deaths'] > 0) data-bad @endif>{{ $run['deaths'] }}</span>
                                @endif
                                <span class="run-state" role="cell"><span class="chip" @if($run['active']) data-tone="accent" @endif>{{ $run['active'] ? 'In progress' : 'Completed' }}</span></span>
                            </div>
                        @endforeach
                    </div>
                </div>
            @endif
        </section>
    @endif

    @if($profile->splits !== [])
        <section class="sec" id="levels" aria-labelledby="h-levels">
            <div class="sec-head">
                <h2 id="h-levels">Time per level</h2>
                <span class="grow"></span>
                <span class="num muted">{{ count($profile->splits) }} levels</span>
            </div>
            <div class="scroll-x">
                <div class="splits">
                    @foreach($profile->splits as $split)
                        <div class="split" @if($split['current']) data-now @endif>
                            <span class="num">{{ $split['duration'] }}</span>
                            <i style="--p: {{ $split['share'] }}"></i>
                            <b>{{ $split['level'] }}</b>
                            @if($profile->sharesDeaths)
                                <em>{{ $split['deaths'] > 0 ? $split['deaths'].($split['deaths'] === 1 ? ' death' : ' deaths') : '' }}</em>
                            @endif
                        </div>
                    @endforeach
                </div>
            </div>
        </section>
    @endif

    @if($profile->build !== null)
        <section class="sec" id="build" aria-labelledby="h-build">
            <div class="sec-head">
                <h2 id="h-build">Active build</h2>
                <span class="grow"></span>
                @if($profile->build['url'] !== null)
                    <a class="btn" data-quiet data-small href="{{ $profile->build['url'] }}" target="_blank" rel="noopener noreferrer">Open source guide</a>
                @endif
            </div>
            <div class="build">
                <div>
                    <div class="build-name">{{ $profile->build['name'] }}</div>
                    <div class="build-chips">
                        @foreach($profile->build['chips'] as $chip)
                            <span class="chip">{{ $chip }}</span>
                        @endforeach
                    </div>
                </div>
                <div class="build-counts">
                    <div><b>{{ $profile->build['skills'] }}</b><span>skills</span></div>
                    <div><b>{{ $profile->build['items'] }}</b><span>items</span></div>
                    <div><b>{{ $profile->build['passives'] }}</b><span>passives</span></div>
                </div>
            </div>
        </section>
    @endif

    <section class="sec sec-last" id="groups" aria-labelledby="h-groups">
        <div class="sec-head">
            <h2 id="h-groups">Shared sync groups</h2>
            <span class="grow"></span>
            <span class="num muted">Last synced {{ $character->last_synced_at?->toIso8601String() ?? '--' }}</span>
        </div>
        <div class="groups">
            @forelse($character->shared_groups as $groupKey)
                <span class="chip">{{ $groupKey }}</span>
            @empty
                <span class="muted">No optional groups currently shared.</span>
            @endforelse
        </div>
    </section>
</div>
@endsection
