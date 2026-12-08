@extends('layouts.app')

@section('title', $character->name.' - Way of Exile')

@php
    use App\Enums\UploadGroup;
    use App\Support\Format;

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
@endphp

@section('content')
    <section class="wox-page-head">
        <div>
            <h1>{{ $character->name }}</h1>
            <div class="wox-badges" style="margin-block-start: 10px;">
                @if($character->class_name)
                    <span class="wox-pill">{{ $character->class_name }}</span>
                @endif
                @if($character->level !== null)
                    <span class="wox-pill wox-mono">Level {{ $character->level }}</span>
                @endif
                @if($sharesAreas && $character->area_name)
                    <span class="wox-pill">{{ $character->area_name }}</span>
                @endif
                @if($character->patch)
                    <span class="wox-pill wox-mono">Patch {{ $character->patch }}</span>
                @endif
                @if($character->install->account_name)
                    <span class="wox-pill wox-pill-active" title="Self-reported display label">Label: {{ $character->install->account_name }} (unverified)</span>
                @endif
            </div>
        </div>
        <div class="sd-actions">
            <a class="sd-btn" href="{{ route('home') }}">All characters</a>
            <a class="sd-btn sd-btn-ghost" href="{{ url('/api/v1/public/characters/'.$character->slug) }}">JSON</a>
        </div>
    </section>

    <section class="wox-stats" aria-label="Character summary">
        @if($sharesSessions)
            <div class="wox-stat">
                <span class="wox-stat-label">Session time</span>
                <span class="wox-stat-value">{{ Format::duration($character->session_secs) }}</span>
            </div>
        @endif
        @if($sharesLevels)
            <div class="wox-stat">
                <span class="wox-stat-label">XP per hour</span>
                <span class="wox-stat-value">{{ Format::xpRate($character->xp_per_hour) }}</span>
            </div>
        @endif
        @if($sharesAreas)
            <div class="wox-stat">
                <span class="wox-stat-label">Waystone maps</span>
                <span class="wox-stat-value">{{ number_format($character->maps_completed ?? 0) }}</span>
            </div>
            <div class="wox-stat">
                <span class="wox-stat-label">Average map clear</span>
                <span class="wox-stat-value">{{ Format::duration($character->map_avg_secs) }}</span>
            </div>
        @endif
        @if($sharesDeaths)
            <div class="wox-stat">
                <span class="wox-stat-label">Deaths</span>
                <span class="wox-stat-value">{{ number_format($character->deaths ?? 0) }}</span>
            </div>
        @endif
        @if($sharesRewards && $bonuses !== [])
            <div class="wox-stat">
                <span class="wox-stat-label">Campaign bonuses</span>
                <span class="wox-stat-value">{{ $character->earnedBonusesCount() }} / {{ $character->totalBonusesCount() }}</span>
            </div>
        @endif
    </section>

    @if($build !== null)
        <section class="wox-panel">
            <div class="wox-panel-head">
                <h2>Active build</h2>
                @if($buildUrl !== null)
                    <a class="sd-btn sd-btn-sm" href="{{ $buildUrl }}" target="_blank" rel="noopener noreferrer">Open source guide</a>
                @endif
            </div>
            <div class="wox-panel-body">
                <div class="wox-badges" style="margin-block-end: 12px;">
                    <strong style="font-size: 1.125rem;">{{ (string) ($build['name'] ?? 'Unnamed build') }}</strong>
                    @if(! empty($build['ascendancy']))
                        <span class="wox-pill">{{ (string) $build['ascendancy'] }}</span>
                    @endif
                    @if(! empty($build['format']))
                        <span class="wox-pill wox-mono">{{ strtoupper((string) $build['format']) }}</span>
                    @endif
                </div>
                <div class="wox-badges">
                    @if(! empty($build['author']))
                        <span class="wox-pill">Author: {{ (string) $build['author'] }}</span>
                    @endif
                    <span class="wox-pill wox-mono">{{ (int) ($build['skillCount'] ?? 0) }} skills</span>
                    <span class="wox-pill wox-mono">{{ (int) ($build['itemCount'] ?? 0) }} items</span>
                    <span class="wox-pill wox-mono">{{ (int) ($build['passiveCount'] ?? 0) }} passives</span>
                </div>
            </div>
        </section>
    @endif

    @if($sharesAreas)
        <section class="wox-panel">
            <div class="wox-panel-head">
                <h2>Endgame Waystone map runs</h2>
                <span class="wox-pill wox-mono">{{ count($mapRuns) }} recorded</span>
            </div>
            @if($mapRuns === [])
                <div class="wox-empty">
                    <p>No Waystone map runs recorded yet.</p>
                </div>
            @else
                <div class="wox-table-wrap">
                    <table class="wox-table">
                        <thead>
                        <tr>
                            <th>Map</th>
                            <th>Tier</th>
                            <th>Area level</th>
                            <th>Duration</th>
                            <th>Portals</th>
                            @if($sharesDeaths)
                                <th>Deaths</th>
                            @endif
                            <th>State</th>
                        </tr>
                        </thead>
                        <tbody>
                        @foreach($mapRuns as $run)
                            <tr>
                                <td>{{ (string) ($run['areaName'] ?? $run['areaId'] ?? '--') }}</td>
                                <td class="wox-mono">T{{ (int) ($run['tier'] ?? 0) }}</td>
                                <td class="wox-mono">{{ (int) ($run['areaLevel'] ?? 0) }}</td>
                                <td class="wox-mono">{{ Format::duration(isset($run['secs']) ? (int) $run['secs'] : null) }}</td>
                                <td class="wox-mono">{{ (int) ($run['portals'] ?? 0) }}</td>
                                @if($sharesDeaths)
                                    <td class="wox-mono">{{ (int) ($run['deaths'] ?? 0) }}</td>
                                @endif
                                <td>
                                    @if(! empty($run['active']))
                                        <span class="wox-pill wox-pill-active">In progress</span>
                                    @else
                                        <span class="wox-pill">Completed</span>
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
        <section class="wox-panel">
            <div class="wox-panel-head">
                <h2>Permanent campaign bonuses</h2>
                <span class="wox-pill wox-mono">{{ $character->earnedBonusesCount() }} / {{ $character->totalBonusesCount() }} earned</span>
            </div>
            @if($groupedBonuses === [])
                <div class="wox-empty">
                    <p>No campaign bonus stops recorded yet.</p>
                </div>
            @else
                @foreach($groupedBonuses as $act => $rows)
                    <div class="wox-group-heading">{{ $act }}</div>
                    <div class="wox-table-wrap">
                        <table class="wox-table">
                            <thead>
                            <tr>
                                <th>Area</th>
                                <th>Level</th>
                                <th>Reward</th>
                                <th>Boss</th>
                                <th>Status</th>
                            </tr>
                            </thead>
                            <tbody>
                            @foreach($rows as $bonus)
                                @php($status = (string) ($bonus['status'] ?? 'upcoming'))
                                <tr>
                                    <td>{{ (string) ($bonus['areaName'] ?? '--') }}</td>
                                    <td class="wox-mono">{{ (int) ($bonus['level'] ?? 0) }}</td>
                                    <td>{{ (string) ($bonus['reward'] ?? '--') }}</td>
                                    <td>{{ ! empty($bonus['boss']) ? (string) $bonus['boss'] : '--' }}</td>
                                    <td>
                                        @if($status === 'earned')
                                            <span class="wox-pill wox-pill-earned">Earned</span>
                                        @elseif($status === 'missed')
                                            <span class="wox-pill wox-pill-missed">Missed</span>
                                        @else
                                            <span class="wox-pill">Upcoming</span>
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
        <section class="wox-panel">
            <div class="wox-panel-head">
                <h2>Level splits</h2>
                <span class="wox-pill wox-mono">{{ count($levelTimes) }} levels</span>
            </div>
            <div class="wox-table-wrap">
                <table class="wox-table">
                    <thead>
                    <tr>
                        <th>Level</th>
                        <th>Duration</th>
                        @if($sharesDeaths)
                            <th>Deaths</th>
                        @endif
                        <th>State</th>
                    </tr>
                    </thead>
                    <tbody>
                    @foreach($levelTimes as $split)
                        <tr>
                            <td class="wox-mono">{{ (int) ($split['level'] ?? 0) }}</td>
                            <td class="wox-mono">{{ Format::duration(isset($split['secs']) ? (int) $split['secs'] : null) }}</td>
                            @if($sharesDeaths)
                                <td class="wox-mono">{{ (int) ($split['deaths'] ?? 0) }}</td>
                            @endif
                            <td>{{ ! empty($split['done']) ? 'Complete' : 'Current' }}</td>
                        </tr>
                    @endforeach
                    </tbody>
                </table>
            </div>
        </section>
    @endif

    <section class="wox-panel">
        <div class="wox-panel-head">
            <h2>Shared sync groups</h2>
            <span class="wox-mono sd-subtle">Last synced {{ $character->last_synced_at?->toIso8601String() ?? '--' }}</span>
        </div>
        <div class="wox-panel-body">
            <div class="wox-badges">
                @foreach($character->shared_groups as $groupKey)
                    <span class="wox-pill wox-mono">{{ $groupKey }}</span>
                @endforeach
            </div>
        </div>
    </section>
@endsection
