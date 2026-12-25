@extends('layouts.app')

@section('title', 'Way of Exile: Path of Exile 2 companion and sync database')
@section('description', 'Path of Exile 2 companion and overlay with opt-in character tracking, campaign bonuses, Waystone map runs and War Map.')
@section('canonical', route('home'))

@php
    use App\Support\ZoneArt;

    $stage = $page->stage;
    $acts = ZoneArt::acts();
@endphp

@section('content')
<section class="hero" aria-labelledby="hero-h1">
    <div class="hero-art art" style="background-image: url({{ ZoneArt::actUrl($acts[0]) }})"></div>
    <div class="wrap hero-grid">
        <div>
            <h1 id="hero-h1">Track every act, bonus, and map in Path of Exile 2</h1>
            <p class="lead">Way of Exile is a free Windows companion and overlay. It reads your local Client.txt log for XP pace, permanent campaign bonuses, Waystone map runs and build steps. If you turn on its XP bar hotkey, each press reads that bar from your screen once.</p>
            <div class="cta">
                <a class="btn" href="{{ $download->url }}" target="_blank" rel="noopener noreferrer">{{ $download->label() }}</a>
                <a class="btn" data-quiet href="{{ route('link.show') }}">Link desktop app</a>
            </div>
            <ul class="facts">
                <li>Reads Client.txt</li>
                <li>No memory reading</li>
                <li>Sync is opt-in</li>
            </ul>
        </div>

        <div class="stage art" style="--cls: {{ $stage->color }}; background-image: url({{ $stage->artUrl }})">
            <div class="stage-top">
                <i class="cls"></i>
                @if($stage->url !== null)
                    <a href="{{ $stage->url }}"><b>{{ $stage->name }}</b></a>
                @else
                    <b>{{ $stage->name }}</b>
                @endif
                <span class="muted">{{ $stage->className }}</span>
                <span class="grow"></span>
                @if($stage->sample)
                    <span class="chip" data-tone="accent">Sample</span>
                @endif
            </div>
            <div class="stage-main">
                <b class="numeral">{{ $stage->level }}</b>
                <div>
                    @if($stage->place !== null)
                        <span class="now">Now in {{ $stage->place }}</span>
                    @endif
                    <span class="zone">{{ $stage->zone }}</span>
                    @if($stage->tier !== null)
                        <div class="pips" role="img" aria-label="{{ $stage->tierLabel() }}">
                            @for($at = 0; $at < $stage::TIERS; $at++)
                                <i data-s="{{ $at < $stage->tier - 1 ? 'done' : ($at === $stage->tier - 1 ? 'now' : '') }}"></i>
                            @endfor
                        </div>
                        <span class="muted">{{ $stage->tierLabel() }}, area level {{ $stage->areaLevel }}</span>
                    @endif
                </div>
            </div>
            <div class="figs">
                @foreach($stage->figures as $figure)
                    <div class="fig"><span>{{ $figure['label'] }}</span><b>{{ $figure['value'] }}</b></div>
                @endforeach
            </div>
            <div class="tape" @if(! $stage->sample) data-wrap @endif>
                @if($stage->sample)
                    <p>19:03:10 Generating level 79 area "MapRustbowl" with seed 41890211</p>
                    <p>19:03:14 [SCENE] Set Source [Rustbowl]</p>
                    <p>19:13:04 <b>Synced</b> sessions, areas, levels, rewards</p>
                @else
                    <p>Latest sync snapshot</p>
                    <p>Groups: {{ $stage->groups }}</p>
                    <p>Updated: {{ $stage->updated }}</p>
                @endif
            </div>
        </div>
    </div>
</section>

<div class="wrap">
    @if($warmapSummary !== null)
        <section class="war-strip" aria-labelledby="war-heading">
            <div class="war-heading">
                <h2 id="war-heading">Conquerors of Wraeclast</h2>
                <span class="chip" @if($warmapSummary->sieges) data-tone="pending" @endif>
                    {{ $warmapSummary->sieges }} active {{ Str::plural('siege', $warmapSummary->sieges) }}
                </span>
                <span class="muted">Softcore · <time datetime="{{ $warmapSummary->updatedAt }}">{{ \Carbon\CarbonImmutable::parse($warmapSummary->updatedAt)->diffForHumans() }}</time></span>
            </div>
            <div class="war-territory" aria-hidden="true">
                @foreach(\App\Enums\WarmapFaction::cases() as $faction)
                    <span style="width: {{ $warmapSummary->counts[$faction->value] }}%; background: color-mix(in oklab, {{ $faction->color() }} 90%, var(--sd-fg))"></span>
                @endforeach
            </div>
            <ul class="war-counts" aria-label="Castles held">
                @foreach(\App\Enums\WarmapFaction::cases() as $faction)
                    <li>
                        <i class="cls" style="--cls: color-mix(in oklab, {{ $faction->color() }} 90%, var(--sd-fg))" aria-hidden="true"></i>
                        {{ $faction->value }}
                        <strong class="num">{{ $warmapSummary->counts[$faction->value] }}</strong>
                        @if($warmapSummary->delta !== null)
                            <span class="muted">{{ sprintf('%+d', $warmapSummary->delta[$faction->value]) }} in 24h</span>
                        @endif
                    </li>
                @endforeach
            </ul>
            <a class="btn" data-small data-quiet href="{{ route('warmap') }}">Open War Map</a>
        </section>
    @endif

    <section class="sec sec-first" aria-labelledby="h-path">
        <div class="sec-head">
            <h2 id="h-path">Synced characters on the path to level 100</h2>
            <span class="grow"></span>
            @if($page->sample)
                <span class="chip" data-tone="accent">Sample data</span>
            @endif
        </div>
        @include('partials.path', ['pins' => $page->pins])
        <dl class="totals" aria-label="Live totals">
            <div><dt>synced characters</dt><dd>{{ number_format($totalCharacters) }}</dd></div>
            <div><dt>Waystone maps completed</dt><dd>{{ number_format($totalMapsCompleted) }}</dd></div>
            <div><dt>sync snapshots</dt><dd>{{ number_format($totalSyncs) }}</dd></div>
            @if($download->version !== null)
                <div><dt>desktop release</dt><dd>v{{ $download->version }}</dd></div>
            @endif
        </dl>
    </section>

    <section class="sec" id="characters" aria-labelledby="h-characters">
        <div class="sec-head">
            <h2 id="h-characters">Synced characters</h2>
            <span class="grow"></span>
            <a href="{{ url('/api/v1/public/characters') }}">Public JSON</a>
        </div>

        <form class="bigsearch" role="search" method="get" action="{{ route('home') }}">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <circle cx="9" cy="9" r="6"/>
                <path d="M13.5 13.5L18 18" stroke-linecap="round"/>
            </svg>
            <label class="sr-only" for="q">Search characters</label>
            <input id="q" type="search" name="q" value="{{ $search }}" placeholder="Search a character, class, or area">
            @if($search !== '')
                <a class="btn" data-quiet data-small href="{{ route('home') }}">Clear</a>
            @endif
            <button class="btn" data-small type="submit">Filter</button>
        </form>

        @if($page->cards === [])
            <div class="empty">
                @if($search !== '')
                    <p>No synced characters match "{{ $search }}".</p>
                @else
                    <p>No characters have synced yet. Open Way of Exile on Windows, open Settings, turn on Website sync, and click Sync now.</p>
                @endif
                <div class="cta">
                    <a class="btn" href="{{ $download->url }}" target="_blank" rel="noopener noreferrer">{{ $download->label('Download Way of Exile') }}</a>
                    <a class="btn" data-quiet href="{{ route('privacy') }}">View sync groups</a>
                </div>
            </div>
        @else
            <div class="cards">
                @foreach($page->cards as $card)
                    <a class="card" href="{{ $card->url }}" style="--cls: {{ $card->color }}">
                        @if($card->artUrl !== null)
                            <div class="card-art art" style="background-image: url({{ $card->artUrl }})">
                                <b class="numeral">{{ $card->level }}</b>
                                <span class="where"><b>{{ $card->areaName }}</b><span>{{ $card->where }}</span></span>
                            </div>
                        @else
                            <div class="card-art" data-noart>
                                <b class="numeral">{{ $card->level }}</b>
                                @if(! $card->areasShared)
                                    <span class="where"><span>Area not shared</span></span>
                                @endif
                            </div>
                        @endif
                        <div class="card-body">
                            <div class="card-id"><i class="cls"></i><b>{{ $card->name }}</b><span class="muted">{{ $card->className }}</span></div>
                            <div class="card-facts">
                                <div><span>Maps</span><b>{{ $card->maps }}</b></div>
                                <div><span>Bonuses</span><b>{{ $card->bonuses }}</b></div>
                                <div><span>Deaths</span><b>{{ $card->deaths }}</b></div>
                            </div>
                            @if($card->total > 0)
                                <div class="pips" role="img" aria-label="{{ $card->earned }} of {{ $card->total }} earned, {{ $card->missed }} missed">
                                    @for($at = 0; $at < $card->total; $at++)
                                        <i data-s="{{ $card->pipState($at) === 'upcoming' ? '' : $card->pipState($at) }}"></i>
                                    @endfor
                                </div>
                            @else
                                <div class="pips"></div>
                            @endif
                            <span class="card-foot">Synced {{ $card->synced }}</span>
                        </div>
                    </a>
                @endforeach
            </div>
        @endif
    </section>

    <section class="sec" id="how-it-works" aria-labelledby="h-loop">
        <div class="sec-head"><h2 id="h-loop">Local log watcher, overlay, and optional web sync</h2></div>
        <ol class="steps">
            <li class="step">
                <div class="vig">
                    <div class="tape">
                        <p>Generating level 11 area "G1_12" with seed 1043922</p>
                        <p>[SCENE] Set Source [Freythorn]</p>
                        <p>: Thornmaid (Huntress) is now level 12</p>
                        <p>: You have received 2 Passive Skill Points.</p>
                    </div>
                </div>
                <div class="step-body">
                    <span class="n">1</span>
                    <h3>Read Client.txt</h3>
                    <p>Watches the official Path of Exile 2 log file for zone changes, level-ups, permanent rewards and map seeds.</p>
                </div>
            </li>
            <li class="step">
                <div class="vig art" data-art style="background-image: url(/art/zones/zone-village.webp)">
                    <div class="obar">
                        <svg viewBox="0 0 40 18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 15l8-2 7-6 8 3 7-7 8-1"/></svg>
                        <b class="num">150K/h</b>
                        <span>Act 1</span>
                        <span class="bar"><i></i></span>
                        <b class="num">4/7</b>
                    </div>
                </div>
                <div class="step-body">
                    <span class="n">2</span>
                    <h3>Track live in the overlay</h3>
                    <p>Shows XP per hour, build steps from Maxroll, Path of Building 2 or poe.ninja, and every campaign bonus stop.</p>
                </div>
            </li>
            <li class="step">
                <div class="vig">
                    <div class="toggles">
                        @foreach(['sessions' => true, 'areas' => true, 'levels' => true, 'deaths' => false, 'rewards' => true, 'builds' => false] as $group => $on)
                            <div><span>{{ $group }}</span><i class="sw" @if($on) data-on @endif></i></div>
                        @endforeach
                    </div>
                </div>
                <div class="step-body">
                    <span class="n">3</span>
                    <h3>Sync only what you pick</h3>
                    <p>Choose each upload group in Settings. Turning a group off clears its stored fields on the next sync.</p>
                </div>
            </li>
        </ol>
        <div class="privacy">
            <div><b>Off by default</b><span>Website sync stays idle until you enable it in Settings.</span></div>
            <div><b>Per-group scrubbing</b><span>Disabled groups are cleared across every character of your install.</span></div>
            <div><b>No chat or paths</b><span>Chat, whispers, passwords and Windows file paths never leave your PC.</span></div>
        </div>
    </section>
</div>

<section class="band art" id="download" aria-labelledby="h-download" style="background-image: url({{ ZoneArt::actUrl($acts[3]) }})">
    <div class="wrap">
        <h2 id="h-download">Download Way of Exile free for Windows</h2>
        <p class="lead">Signed Windows installer with built-in updates, an in-game overlay and a local build planner. Uploading stays off until you turn it on.</p>
        <div class="cta">
            <a class="btn" href="{{ $download->url }}" target="_blank" rel="noopener noreferrer">{{ $download->label() }}</a>
            <a class="btn" data-quiet href="{{ route('privacy') }}">Read API and privacy</a>
        </div>
        <p class="meta">
            @if($download->version !== null)Version {{ $download->version }} ·@endif
            Windows 10/11 · Signed installer · GPL-3.0</p>
    </div>
</section>
@endsection
