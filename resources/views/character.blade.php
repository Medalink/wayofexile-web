@extends('layouts.app')

@section('title', $character->name.' - Way of Exile')

@php
    use App\Enums\UploadGroup;
    use App\Support\Format;

    $clsColor = Format::classColor($character->class_name);
    $levelPct = min(100, max(1, (int) ($character->level ?? 1)));
    $sharesSessions = $character->sharesGroup(UploadGroup::Sessions);
    $sharesAreas = $character->sharesGroup(UploadGroup::Areas);
    $sharesLevels = $character->sharesGroup(UploadGroup::Levels);
    $sharesDeaths = $character->sharesGroup(UploadGroup::Deaths);
    $sharesRewards = $character->sharesGroup(UploadGroup::Rewards);
    $sharesBuilds = $character->sharesGroup(UploadGroup::Builds);
    $build = $sharesBuilds && is_array($character->build_summary) ? $character->build_summary : null;
    $buildUrl = $build !== null ? Format::safeHttpsUrl($build['sourceUrl'] ?? null) : null;
    $mapRuns = $sharesAreas && is_array($character->map_runs) ? $character->map_runs : [];
    $bonuses = $sharesRewards && is_array($character->campaign_bonuses) ? $character->campaign_bonuses : [];
    $groupedBonuses = Format::groupBonuses($bonuses);
    $levelTimes = $sharesLevels && is_array($character->level_times) ? $character->level_times : [];

    $tiles = [];
    if ($sharesSessions) {
        $tiles[] = ['label' => 'Session time', 'value' => Format::duration($character->session_secs), 'sub' => $character->load_secs !== null ? number_format($character->load_secs, 1).'s loading' : 'Current session'];
    }
    if ($sharesLevels) {
        $tiles[] = ['label' => 'XP per hour', 'value' => Format::xpRate($character->xp_per_hour), 'sub' => count($levelTimes).' level splits'];
    }
    if ($sharesAreas) {
        $tiles[] = ['label' => 'Waystone maps', 'value' => number_format($character->maps_completed ?? 0), 'sub' => count($mapRuns).' recent runs'];
        $tiles[] = ['label' => 'Average map clear', 'value' => Format::duration($character->map_avg_secs), 'sub' => 'Completed maps'];
    }
    if ($sharesDeaths) {
        $tiles[] = ['label' => 'Deaths', 'value' => number_format($character->deaths ?? 0), 'sub' => 'Recorded total'];
    }
    if ($sharesRewards && $bonuses !== []) {
        $tiles[] = ['label' => 'Campaign bonuses', 'value' => $character->earnedBonusesCount().' / '.$character->totalBonusesCount(), 'sub' => 'Permanent stops'];
    }
@endphp

@section('content')
<div class="wrap ch-wrap" style="--cls: {{ $clsColor }}">
    <section aria-labelledby="ch-name">
        <h1 id="ch-name" class="sc-name">{{ $character->name }}</h1>
        <p class="ch-line">
            @if($character->level !== null)
                <span>Level {{ $character->level }}</span>
            @endif
            @if($character->class_name)
                <span>{{ $character->class_name }}</span>
            @endif
            @if($sharesAreas && $character->area_name)
                <span>· {{ $character->area_name }}</span>
            @endif
            @if($character->patch)
                <span>· Patch {{ $character->patch }}</span>
            @endif
            @if($character->install->account_name)
                <span class="sc-chip active" title="Self-reported display label">Label: {{ $character->install->account_name }} (unverified)</span>
            @endif
            <span>· <a href="{{ url('/api/v1/public/characters/'.$character->slug) }}">JSON</a></span>
            <span>· <a href="{{ route('home') }}">All characters</a></span>
        </p>

        @if($character->level !== null)
            <div class="sc-rule100" style="--at: {{ $levelPct }}%" aria-hidden="true">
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

        @if($tiles !== [])
            <div class="sc-grid" style="--cols: {{ min(count($tiles), 6) }}; margin-top: 28px;">
                @foreach($tiles as $tile)
                    <div class="sc-tile">
                        <span class="sc-label">{{ $tile['label'] }}</span>
                        <span class="sc-num">{{ $tile['value'] }}</span>
                        <span class="sc-sub">{{ $tile['sub'] }}</span>
                    </div>
                @endforeach
            </div>
        @endif
    </section>

    <nav class="sc-secnav" aria-label="Character sections">
        @if($build !== null)
            <a href="#build">Build</a>
        @endif
        @if($sharesAreas)
            <a href="#maps">Waystone maps</a>
        @endif
        @if($sharesRewards)
            <a href="#bonuses">Campaign bonuses</a>
        @endif
        @if($sharesLevels && $levelTimes !== [])
            <a href="#levels">Level splits</a>
        @endif
        <a href="#groups">Sync groups</a>
    </nav>

    @if($build !== null)
        <section class="sc-sec" id="build" aria-labelledby="h-build">
            <div class="sc-sec-head">
                <h2 id="h-build">Active build</h2>
                @if($buildUrl !== null)
                    <a class="sc-btn quiet small" href="{{ $buildUrl }}" target="_blank" rel="noopener noreferrer">Open source guide</a>
                @endif
            </div>
            <div class="sc-panel ch-build-card">
                <div>
                    <div class="ch-build-name">{{ (string) ($build['name'] ?? 'Unnamed build') }}</div>
                    <div class="ch-build-meta">
                        @if(! empty($build['ascendancy']))
                            <span class="sc-chip">{{ (string) $build['ascendancy'] }}</span>
                        @endif
                        @if(! empty($build['format']))
                            <span class="sc-chip">{{ strtoupper((string) $build['format']) }}</span>
                        @endif
                        @if(! empty($build['author']))
                            <span class="sc-chip">Author: {{ (string) $build['author'] }}</span>
                        @endif
                    </div>
                </div>
                <div class="ch-chips">
                    <span class="sc-chip">{{ (int) ($build['skillCount'] ?? 0) }} skills</span>
                    <span class="sc-chip">{{ (int) ($build['itemCount'] ?? 0) }} items</span>
                    <span class="sc-chip">{{ (int) ($build['passiveCount'] ?? 0) }} passives</span>
                </div>
            </div>
        </section>
    @endif

    @if($sharesAreas)
        <section class="sc-sec" id="maps" aria-labelledby="h-maps">
            <div class="sc-sec-head">
                <h2 id="h-maps">Endgame Waystone map runs</h2>
                <span class="sc-mono">{{ count($mapRuns) }} recorded</span>
            </div>
            @if($mapRuns === [])
                <p class="sc-empty">No Waystone map runs recorded yet.</p>
            @else
                <div class="scroll-x">
                    <table class="data">
                        <thead>
                        <tr>
                            <th scope="col">Map</th>
                            <th scope="col" class="n">Tier</th>
                            <th scope="col" class="n">Area level</th>
                            <th scope="col" class="n">Duration</th>
                            <th scope="col" class="n">Portals</th>
                            @if($sharesDeaths)
                                <th scope="col" class="n">Deaths</th>
                            @endif
                            <th scope="col" class="n">State</th>
                        </tr>
                        </thead>
                        <tbody>
                        @foreach($mapRuns as $run)
                            <tr>
                                <td><b>{{ (string) ($run['areaName'] ?? $run['areaId'] ?? '--') }}</b></td>
                                <td class="n sc-mono">T{{ (int) ($run['tier'] ?? 0) }}</td>
                                <td class="n sc-mono">{{ (int) ($run['areaLevel'] ?? 0) }}</td>
                                <td class="n sc-mono">{{ Format::duration(isset($run['secs']) ? (int) $run['secs'] : null) }}</td>
                                <td class="n sc-mono">{{ (int) ($run['portals'] ?? 0) }}</td>
                                @if($sharesDeaths)
                                    <td class="n sc-mono">{{ (int) ($run['deaths'] ?? 0) }}</td>
                                @endif
                                <td class="n">
                                    @if(! empty($run['active']))
                                        <span class="sc-chip active">In progress</span>
                                    @else
                                        <span class="sc-chip">Completed</span>
                                    @endif
                                </td>
                            </tr>
                        @endforeach
                        </tbody>
                    </table>
                </div>
            @endif
        </section>
    @endif

    @if($sharesRewards)
        <section class="sc-sec" id="bonuses" aria-labelledby="h-bonuses">
            <div class="sc-sec-head">
                <h2 id="h-bonuses">Permanent campaign bonuses</h2>
                <span class="sc-mono">{{ $character->earnedBonusesCount() }} / {{ $character->totalBonusesCount() }} earned</span>
            </div>

            @if($groupedBonuses === [])
                <p class="sc-empty">No campaign bonus stops recorded yet.</p>
            @else
                <div class="sc-bars" style="margin-bottom: 24px;">
                    @foreach($groupedBonuses as $act => $rows)
                        @php
                            $actEarned = count(array_filter($rows, static fn (array $r): bool => ($r['status'] ?? null) === 'earned'));
                            $actTotal = max(1, count($rows));
                            $actPct = (int) round(($actEarned / $actTotal) * 100);
                        @endphp
                        <div class="row">
                            <span>{{ $act }}</span>
                            <b class="sc-mono">{{ $actEarned }} / {{ count($rows) }}</b>
                            <i style="--w: {{ $actPct }}%; --c: {{ $actEarned === count($rows) ? 'var(--good)' : 'var(--accent)' }}"></i>
                        </div>
                    @endforeach
                </div>

                @foreach($groupedBonuses as $act => $rows)
                    <h3 class="ch-act-head">{{ $act }}</h3>
                    <div class="scroll-x">
                        <table class="data">
                            <thead>
                            <tr>
                                <th scope="col">Area</th>
                                <th scope="col" class="n">Level</th>
                                <th scope="col">Reward</th>
                                <th scope="col">Boss</th>
                                <th scope="col" class="n">Status</th>
                            </tr>
                            </thead>
                            <tbody>
                            @foreach($rows as $bonus)
                                @php($status = (string) ($bonus['status'] ?? 'upcoming'))
                                <tr>
                                    <td>{{ (string) ($bonus['areaName'] ?? '--') }}</td>
                                    <td class="n sc-mono">{{ (int) ($bonus['level'] ?? 0) }}</td>
                                    <td>{{ (string) ($bonus['reward'] ?? '--') }}</td>
                                    <td>{{ ! empty($bonus['boss']) ? (string) $bonus['boss'] : '--' }}</td>
                                    <td class="n">
                                        @if($status === 'earned')
                                            <span class="sc-chip earned">Earned</span>
                                        @elseif($status === 'missed')
                                            <span class="sc-chip missed">Missed</span>
                                        @else
                                            <span class="sc-chip">Upcoming</span>
                                        @endif
                                    </td>
                                </tr>
                            @endforeach
                            </tbody>
                        </table>
                    </div>
                @endforeach
            @endif
        </section>
    @endif

    @if($sharesLevels && $levelTimes !== [])
        <section class="sc-sec" id="levels" aria-labelledby="h-levels">
            <div class="sc-sec-head">
                <h2 id="h-levels">Level splits</h2>
                <span class="sc-mono">{{ count($levelTimes) }} levels</span>
            </div>
            <div class="scroll-x">
                <table class="data">
                    <thead>
                    <tr>
                        <th scope="col">Level</th>
                        <th scope="col" class="n">Duration</th>
                        @if($sharesDeaths)
                            <th scope="col" class="n">Deaths</th>
                        @endif
                        <th scope="col" class="n">State</th>
                    </tr>
                    </thead>
                    <tbody>
                    @foreach($levelTimes as $split)
                        <tr>
                            <td class="sc-mono">Lv {{ (int) ($split['level'] ?? 0) }}</td>
                            <td class="n sc-mono">{{ Format::duration(isset($split['secs']) ? (int) $split['secs'] : null) }}</td>
                            @if($sharesDeaths)
                                <td class="n sc-mono">{{ (int) ($split['deaths'] ?? 0) }}</td>
                            @endif
                            <td class="n">{{ ! empty($split['done']) ? 'Complete' : 'Current' }}</td>
                        </tr>
                    @endforeach
                    </tbody>
                </table>
            </div>
        </section>
    @endif

    <section class="sc-sec" id="groups" aria-labelledby="h-groups">
        <div class="sc-sec-head">
            <h2 id="h-groups">Shared sync groups</h2>
            <span class="sc-mono">Last synced {{ $character->last_synced_at?->toIso8601String() ?? '--' }}</span>
        </div>
        <div class="ch-chips">
            @forelse($character->shared_groups as $groupKey)
                <span class="sc-chip">{{ $groupKey }}</span>
            @empty
                <span class="sc-note">No optional groups currently shared.</span>
            @endforelse
        </div>
    </section>
</div>
@endsection
