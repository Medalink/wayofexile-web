@extends('layouts.app')

@section('title', 'Way of Exile: Path of Exile 2 companion and sync database')

@php
    use App\Enums\UploadGroup;
    use App\Support\Format;

    $featured = $characters->first();
    $isSample = $featured === null;
    $featuredName = $isSample ? 'Ashbreaker' : $featured->name;
    $featuredLevel = $isSample ? 84 : $featured->level;
    $featuredClass = $isSample ? 'Titan' : ($featured->class_name ?? 'Exile');
    $featuredColor = Format::classColor($featuredClass);
    $featuredArea = $isSample
        ? 'Rustbowl'
        : ($featured->sharesGroup(UploadGroup::Areas) ? $featured->area_name : null);
    $featuredMaps = $isSample
        ? '14'
        : ($featured->sharesGroup(UploadGroup::Areas) ? number_format((int) ($featured->maps_completed ?? 0)) : '--');
    $featuredBonuses = $isSample
        ? '19 / 23'
        : ($featured->sharesGroup(UploadGroup::Rewards) && $featured->totalBonusesCount() > 0
            ? $featured->earnedBonusesCount().' / '.$featured->totalBonusesCount()
            : '--');
    $featuredXp = $isSample
        ? '18.50M/h'
        : ($featured->sharesGroup(UploadGroup::Levels) ? Format::xpRate($featured->xp_per_hour) : '--');
@endphp

@section('content')
<div class="wrap lp">
    <section class="lp-hero" aria-labelledby="lp-h1">
        <div>
            <h1 id="lp-h1" class="sc-title lp-h1">Track every act, bonus, and map in Path of Exile 2</h1>
            <p class="lp-lead">
                Way of Exile is a free Windows companion and transparent overlay that reads your local Client.txt log for live XP pace, permanent campaign bonuses, Waystone map runs, and build steps, with opt-in web sync.
            </p>
            <div class="lp-cta">
                <a class="sc-btn lp-btn-lg" href="{{ $downloadUrl }}" target="_blank" rel="noopener noreferrer">Download v{{ $releaseVersion }}</a>
                <a class="sc-btn quiet lp-btn-lg" href="{{ route('link.show') }}">Link desktop app</a>
            </div>
            <ul class="lp-facts">
                <li>Client.txt only</li>
                <li>Zero memory reading</li>
                <li>Opt-in per-group sync</li>
            </ul>
        </div>

        <div class="lp-replay sc-panel" style="--cls: {{ $featuredColor }}">
            <div class="lp-replay-bar">
                <p class="lp-replay-title">
                    <span class="sc-cls" style="--cls: {{ $featuredColor }}"></span>
                    <b>{{ $featuredName }}</b>
                    @if($featuredLevel !== null) · Lv {{ $featuredLevel }} @endif
                    {{ $featuredClass }}
                    @if($featuredArea !== null) · {{ $featuredArea }} @endif
                </p>
                @if(! $isSample)
                    <a class="sc-btn quiet small" href="{{ route('characters.show', $featured->slug) }}">Open profile</a>
                @else
                    <span class="sc-chip active">Sample preview</span>
                @endif
            </div>

            <div class="lp-stage">
                @if($featuredLevel !== null)
                    <div class="sc-rule100" style="--at: {{ min(100, max(1, $featuredLevel)) }}%" aria-hidden="true">
                        <i></i>
                        <u></u>
                        <span style="left: 0%">1</span>
                        <span style="left: 25%">25</span>
                        <span style="left: 50%">50</span>
                        <span style="left: 65%">65</span>
                        <span style="left: 80%">80</span>
                        <span style="left: 100%">100</span>
                    </div>
                @endif

                <div class="lp-stage-stats">
                    <div class="lp-stage-stat">
                        <span class="sc-label">Waystone maps</span>
                        <span class="sc-num">{{ $featuredMaps }}</span>
                    </div>
                    <div class="lp-stage-stat">
                        <span class="sc-label">Bonuses</span>
                        <span class="sc-num">{{ $featuredBonuses }}</span>
                    </div>
                    <div class="lp-stage-stat">
                        <span class="sc-label">XP pace</span>
                        <span class="sc-num">{{ $featuredXp }}</span>
                    </div>
                </div>
            </div>

            <div class="lp-tape">
                @if($isSample)
                    <p>Client.txt (sample)</p>
                    <p>19:03:10 Generating level 78 area "MapSavannah" with seed 41890211</p>
                    <p>19:10:00 You have entered Rustbowl (Waystone Tier 15)</p>
                    <p>19:13:04 Synced sessions, areas, levels, rewards -> wayofexile.com</p>
                @else
                    <p>Latest sync snapshot</p>
                    <p>Groups: {{ $featured->shared_groups !== [] ? implode(', ', $featured->shared_groups) : 'header only' }}</p>
                    <p>Updated: {{ $featured->last_synced_at?->toIso8601String() ?? '--' }}</p>
                @endif
            </div>
        </div>
    </section>

    <section class="lp-section" aria-label="Live totals">
        <div class="sc-grid" style="--cols: 4">
            <div class="sc-tile">
                <span class="sc-label">Synced characters</span>
                <span class="sc-num">{{ number_format($totalCharacters) }}</span>
                <span class="sc-sub">Opt-in uploads</span>
            </div>
            <div class="sc-tile">
                <span class="sc-label">Waystone maps completed</span>
                <span class="sc-num">{{ number_format($totalMapsCompleted) }}</span>
                <span class="sc-sub">Endgame clears</span>
            </div>
            <div class="sc-tile">
                <span class="sc-label">Sync snapshots received</span>
                <span class="sc-num">{{ number_format($totalSyncs) }}</span>
                <span class="sc-sub">Cumulative syncs</span>
            </div>
            <div class="sc-tile">
                <span class="sc-label">Desktop release</span>
                <span class="sc-num">v{{ $releaseVersion }}</span>
                <span class="sc-sub">Signed Windows installer</span>
            </div>
        </div>
    </section>

    <section class="lp-section" id="characters" aria-labelledby="h-characters">
        <div class="lp-head">
            <h2 id="h-characters" class="sc-h">Synced characters</h2>
            <a class="lp-more" href="{{ url('/api/v1/public/characters') }}">Public JSON</a>
        </div>

        <form class="sc-bigsearch" role="search" method="get" action="{{ route('home') }}">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <circle cx="9" cy="9" r="6"/>
                <path d="M13.5 13.5L18 18" stroke-linecap="round"/>
            </svg>
            <label class="sr-only" for="q">Search characters</label>
            <input id="q" type="search" name="q" value="{{ $search }}" placeholder="Search a character, class, or area">
            <button class="sc-btn small" type="submit">Filter</button>
            @if($search !== '')
                <a class="sc-btn quiet small" href="{{ route('home') }}">Clear</a>
            @endif
        </form>

        @if($characters->isEmpty())
            <div class="sc-empty">
                @if($search !== '')
                    <p>No synced characters match "{{ $search }}".</p>
                @else
                    <p>No characters have synced yet. Open Way of Exile on Windows, open Settings, turn on Website sync, and click Sync now.</p>
                @endif
                <div class="lp-cta" style="margin-top: 4px;">
                    <a class="sc-btn" href="{{ $downloadUrl }}" target="_blank" rel="noopener noreferrer">Download Way of Exile v{{ $releaseVersion }}</a>
                    <a class="sc-btn quiet" href="{{ route('privacy') }}">View sync groups</a>
                </div>
            </div>
        @else
            <div class="scroll-x" style="margin-top: 20px;">
                <table class="data">
                    <thead>
                    <tr>
                        <th scope="col">Character</th>
                        <th scope="col">Class</th>
                        <th scope="col" class="n">Level</th>
                        <th scope="col">Current area</th>
                        <th scope="col" class="n">Maps</th>
                        <th scope="col" class="n">Bonuses</th>
                        <th scope="col" class="n">Deaths</th>
                        <th scope="col" class="n">Updated</th>
                    </tr>
                    </thead>
                    <tbody>
                    @foreach($characters as $character)
                        @php($clsColor = Format::classColor($character->class_name))
                        <tr>
                            <td>
                                <span class="sc-cls" style="--cls: {{ $clsColor }}; margin-right: 7px;"></span>
                                <a href="{{ route('characters.show', $character->slug) }}"><b>{{ $character->name }}</b></a>
                                @if($character->install->account_name)
                                    <span class="sc-note" style="margin-left: 8px;" title="Self-reported display label">{{ $character->install->account_name }} (unverified)</span>
                                @endif
                            </td>
                            <td>{{ $character->class_name ?? '--' }}</td>
                            <td class="n sc-mono">{{ $character->level ?? '--' }}</td>
                            <td>
                                @if($character->sharesGroup(UploadGroup::Areas))
                                    {{ $character->area_name ?? '--' }}
                                @else
                                    --
                                @endif
                            </td>
                            <td class="n sc-mono">
                                @if($character->sharesGroup(UploadGroup::Areas))
                                    {{ $character->maps_completed ?? 0 }}
                                @else
                                    --
                                @endif
                            </td>
                            <td class="n sc-mono">
                                @if($character->sharesGroup(UploadGroup::Rewards) && $character->totalBonusesCount() > 0)
                                    {{ $character->earnedBonusesCount() }} / {{ $character->totalBonusesCount() }}
                                @else
                                    --
                                @endif
                            </td>
                            <td class="n sc-mono">
                                @if($character->sharesGroup(UploadGroup::Deaths))
                                    {{ $character->deaths ?? 0 }}
                                @else
                                    --
                                @endif
                            </td>
                            <td class="n sc-mono">{{ $character->last_synced_at?->diffForHumans() ?? '--' }}</td>
                        </tr>
                    @endforeach
                    </tbody>
                </table>
            </div>
        @endif
    </section>

    <section class="lp-section" id="how-it-works" aria-labelledby="lp-h-loop">
        <h2 id="lp-h-loop" class="sc-h">Local log watcher, overlay, and optional web sync</h2>
        <ol class="lp-loop">
            <li class="lp-card">
                <span class="lp-n">01</span>
                <h3 class="lp-h3">Read Client.txt</h3>
                <p>Watches only the official Path of Exile 2 log file for zone transitions, level-ups, permanent rewards, and map seeds.</p>
            </li>
            <li class="lp-card">
                <span class="lp-n">02</span>
                <h3 class="lp-h3">Track live in overlay</h3>
                <p>Displays XP per hour, build steps from Maxroll, Path of Building 2, or poe.ninja, and misses no campaign bonus stop.</p>
            </li>
            <li class="lp-card">
                <span class="lp-n">03</span>
                <h3 class="lp-h3">Sync only what you pick</h3>
                <p>Choose each upload group individually in Settings. Turning a group off clears its stored fields on the next sync.</p>
            </li>
        </ol>
        <div class="lp-privacy">
            <div>
                <b>Off by default</b>
                <span>Website sync stays completely idle until you enable it in Settings.</span>
            </div>
            <div>
                <b>Per-group scrubbing</b>
                <span>Disabled or server-refused groups are cleared across every character of your install.</span>
            </div>
            <div>
                <b>No chat or paths</b>
                <span>Chat messages, whispers, passwords, and Windows file paths never leave your PC.</span>
            </div>
        </div>
    </section>

    <section class="lp-band" id="download" aria-labelledby="lp-h-dl">
        <h2 id="lp-h-dl" class="sc-h">Download Way of Exile free for Windows</h2>
        <p class="lp-lead">
            Signed Windows installer with built-in updates, transparent in-game overlay, and local build planner. Uploading stays off until you turn it on.
        </p>
        <div class="lp-cta">
            <a class="sc-btn lp-btn-lg" href="{{ $downloadUrl }}" target="_blank" rel="noopener noreferrer">Download v{{ $releaseVersion }}</a>
            <a class="sc-btn quiet lp-btn-lg" href="{{ route('privacy') }}">Read API and privacy</a>
        </div>
        <p class="lp-meta">Version {{ $releaseVersion }} · Windows 10/11 · Signed installer · GPL-3.0</p>
    </section>
</div>
@endsection
