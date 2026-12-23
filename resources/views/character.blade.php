@extends('layouts.app')

@section('title', $character->name.' - Way of Exile')

@php
    use App\Support\PathPin;

    $url = route('characters.show', $character->slug);
    $pins = $profile->level !== null ? [new PathPin($character->name, $url, $profile->level, $profile->color)] : [];
    $earned = $character->earnedBonusesCount();
    $missed = $character->missedBonusesCount();
    $summaryParts = array_filter([
        $profile->level !== null ? 'Level '.$profile->level : null,
        $character->class_name,
        $profile->sharesAreas && $profile->areaName ? 'in '.$profile->areaName : null,
    ]);
    $characterDescription = $character->name.($summaryParts !== [] ? ': '.implode(' ', $summaryParts) : '').' on Way of Exile.';
@endphp

@section('description', $characterDescription)
@section('canonical', $url)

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
        @if($profile->gear !== null)
            <a href="#gear">Gear and PoB2</a>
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

    @if($profile->gear !== null)
        <section class="sec" id="gear" aria-labelledby="h-gear">
            <div class="sec-head">
                <h2 id="h-gear">Gear and PoB2 stats</h2>
                <span class="grow"></span>
                @if($profile->gear['passiveCount'] > 0)
                    <span class="num muted">{{ $profile->gear['passiveCount'] }} passive nodes</span>
                @endif
                @if($profile->gear['sourceUrl'] !== null)
                    <a class="btn" data-quiet data-small href="{{ $profile->gear['sourceUrl'] }}" target="_blank" rel="noopener noreferrer">Open source guide</a>
                @endif
            </div>

            @if($profile->gear['ascendancy'] || $profile->gear['league'] || $profile->gear['runtimeVersion'] || $profile->gear['bossMode'] || $profile->gear['weaponSetCounts'] !== [])
                <div class="gear-meta">
                    @if($profile->gear['ascendancy'])
                        <span class="chip" data-tone="accent">{{ $profile->gear['ascendancy'] }}</span>
                    @endif
                    @if($profile->gear['league'])
                        <span class="chip">{{ $profile->gear['league'] }}</span>
                    @endif
                    @if($profile->gear['bossMode'])
                        <span class="chip">{{ $profile->gear['bossMode'] }}</span>
                    @endif
                    @if($profile->gear['runtimeVersion'])
                        <span class="chip">PoB2 {{ $profile->gear['runtimeVersion'] }}</span>
                    @endif
                    @foreach($profile->gear['weaponSetCounts'] as $set => $count)
                        <span class="chip">Set {{ $set }}: {{ $count }} nodes</span>
                    @endforeach
                </div>
            @endif

            @if($profile->gear['kpis'] !== [])
                <div class="gear-kpis">
                    @foreach($profile->gear['kpis'] as $kpi)
                        <div class="gear-kpi">
                            <span>{{ $kpi['label'] }}</span>
                            <b class="num">{{ $kpi['value'] }}</b>
                        </div>
                    @endforeach
                </div>
            @endif

            @if($profile->gear['resists'] !== [])
                <div class="gear-resists" aria-label="Resistances">
                    @foreach($profile->gear['resists'] as $res)
                        <div class="gear-res" data-res="{{ $res['key'] }}" @if($res['capped']) data-capped @endif>
                            <span>{{ $res['label'] }}</span>
                            <b class="num">{{ $res['value'] }}@if($res['max'])<small> / {{ $res['max'] }}</small>@endif</b>
                        </div>
                    @endforeach
                </div>
            @endif

            @if($profile->gear['skills'] !== [])
                <div class="gear-sub">
                    <h3>Equipped skills</h3>
                    <div class="scroll-x">
                        <table class="data gear-skills">
                            <thead>
                            <tr>
                                <th scope="col">Skill</th>
                                <th scope="col">Supports</th>
                                <th scope="col">Level</th>
                                <th scope="col">DPS</th>
                                <th scope="col">Share</th>
                                <th scope="col">Speed / Crit</th>
                            </tr>
                            </thead>
                            <tbody>
                            @foreach($profile->gear['skills'] as $skill)
                                <tr @if($skill['active']) data-active @endif>
                                    <td>
                                        <b>{{ $skill['name'] }}</b>
                                        @if($skill['weaponSet'] !== null)
                                            <span class="chip">Set {{ $skill['weaponSet'] }}</span>
                                        @endif
                                    </td>
                                    <td class="wrap-text muted">{{ $skill['supports'] !== [] ? implode(', ', $skill['supports']) : '--' }}</td>
                                    <td class="num">
                                        @if($skill['level'] !== null)
                                            {{ $skill['level'] }}@if($skill['quality'])/{{ $skill['quality'] }}%@endif
                                        @else
                                            --
                                        @endif
                                    </td>
                                    <td class="num">{{ $skill['dps'] ?? '--' }}</td>
                                    <td class="num">{{ $skill['dpsShare'] ?? '--' }}</td>
                                    <td class="num">{{ implode(' · ', array_filter([$skill['speed'], $skill['critChance']])) ?: '--' }}</td>
                                </tr>
                            @endforeach
                            </tbody>
                        </table>
                    </div>
                </div>
            @endif

            @if($profile->gear['items'] !== [])
                <div class="gear-sub">
                    <h3>Equipped gear</h3>
                    <div class="gear-items">
                        @foreach($profile->gear['items'] as $item)
                            @php
                                $itemMods = $item['explicitMods'] !== [] ? $item['explicitMods'] : $item['mods'];
                            @endphp
                            <article class="gear-item" data-rarity="{{ strtolower($item['rarity']) }}">
                                <header class="gear-item-head">
                                    <span class="gear-slot">{{ $item['slot'] }}</span>
                                    <span class="chip">{{ $item['rarity'] }}</span>
                                </header>
                                <div class="gear-item-title">
                                    @if($item['name'] !== '')
                                        <b>{{ $item['name'] }}</b>
                                    @endif
                                    @if($item['base'] !== '')
                                        <span>{{ $item['base'] }}</span>
                                    @endif
                                </div>
                                @if($item['itemLevel'] !== null || $item['quality'] !== null || $item['sockets'] || $item['corrupted'])
                                    <p class="gear-item-meta">
                                        @if($item['itemLevel'] !== null)
                                            <span>iLvl {{ $item['itemLevel'] }}</span>
                                        @endif
                                        @if($item['quality'] !== null && $item['quality'] > 0)
                                            <span>Q{{ $item['quality'] }}%</span>
                                        @endif
                                        @if($item['sockets'])
                                            <span>Sockets {{ $item['sockets'] }}</span>
                                        @endif
                                        @if($item['corrupted'])
                                            <span class="gear-corrupted">Corrupted</span>
                                        @endif
                                    </p>
                                @endif
                                @if($item['enchantMods'] !== [])
                                    <ul class="gear-mods" data-kind="enchant">
                                        @foreach($item['enchantMods'] as $mod)
                                            <li>{{ $mod }}</li>
                                        @endforeach
                                    </ul>
                                @endif
                                @if($item['implicitMods'] !== [])
                                    <ul class="gear-mods" data-kind="implicit">
                                        @foreach($item['implicitMods'] as $mod)
                                            <li>{{ $mod }}</li>
                                        @endforeach
                                    </ul>
                                @endif
                                @if($itemMods !== [])
                                    <ul class="gear-mods">
                                        @foreach($itemMods as $mod)
                                            <li>{{ $mod }}</li>
                                        @endforeach
                                    </ul>
                                @endif
                            </article>
                        @endforeach
                    </div>
                </div>
            @endif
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
