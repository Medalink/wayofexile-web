@extends('layouts.app')

@section('title', 'Way of Exile - Synced Path of Exile 2 Characters')

@section('content')
    <section class="wox-page-head">
        <div>
            <h1>Synced characters</h1>
            <p class="wox-page-sub">
                Live campaign bonuses, Waystone map runs, and progression uploaded from the Way of Exile desktop companion.
            </p>
        </div>
        <div class="sd-actions">
            <a class="sd-btn" href="{{ route('link.show') }}">Link desktop app</a>
        </div>
    </section>

    <section class="wox-stats" aria-label="Overview">
        <div class="wox-stat">
            <span class="wox-stat-label">Synced characters</span>
            <span class="wox-stat-value">{{ number_format($totalCharacters) }}</span>
        </div>
        <div class="wox-stat">
            <span class="wox-stat-label">Waystone maps completed</span>
            <span class="wox-stat-value">{{ number_format($totalMapsCompleted) }}</span>
        </div>
        <div class="wox-stat">
            <span class="wox-stat-label">Sync snapshots received</span>
            <span class="wox-stat-value">{{ number_format($totalSyncs) }}</span>
        </div>
        <div class="wox-stat">
            <span class="wox-stat-label">Desktop release</span>
            <span class="wox-stat-value">v{{ $releaseVersion }}</span>
        </div>
    </section>

    <section class="wox-panel">
        <div class="wox-panel-head">
            <h2>Recent characters</h2>
            <form class="wox-search" method="get" action="{{ route('home') }}">
                <label class="sr-only" for="q">Search characters</label>
                <input id="q" type="search" name="q" value="{{ $search }}" placeholder="Filter by character, class, or area">
                <button class="sd-btn" type="submit">Filter</button>
                @if($search !== '')
                    <a class="sd-btn sd-btn-ghost" href="{{ route('home') }}">Clear</a>
                @endif
            </form>
        </div>

        @if($characters->isEmpty())
            <div class="wox-empty">
                @if($search !== '')
                    <p>No synced characters match "{{ $search }}".</p>
                @else
                    <p>No characters have synced yet. Open Way of Exile on Windows, go to Settings, turn on Website sync, and click Sync now.</p>
                @endif
                <div class="sd-actions">
                    <a class="sd-btn sd-btn-primary" href="{{ $downloadUrl }}" target="_blank" rel="noopener noreferrer">Download Way of Exile v{{ $releaseVersion }}</a>
                    <a class="sd-btn" href="{{ route('privacy') }}">View sync groups</a>
                </div>
            </div>
        @else
            <div class="wox-table-wrap">
                <table class="wox-table">
                    <thead>
                    <tr>
                        <th>Character</th>
                        <th>Class</th>
                        <th>Level</th>
                        <th>Current area</th>
                        <th>Maps</th>
                        <th>Bonuses</th>
                        <th>Deaths</th>
                        <th>Updated</th>
                    </tr>
                    </thead>
                    <tbody>
                    @foreach($characters as $character)
                        <tr>
                            <td>
                                <a class="wox-link-strong" href="{{ route('characters.show', $character->slug) }}">{{ $character->name }}</a>
                                @if($character->install->account_name)
                                    <div class="sd-subtle" title="Self-reported display label">{{ $character->install->account_name }} (unverified)</div>
                                @endif
                            </td>
                            <td>{{ $character->class_name ?? '--' }}</td>
                            <td class="wox-mono">{{ $character->level ?? '--' }}</td>
                            <td>
                                @if($character->sharesGroup(\App\Enums\UploadGroup::Areas))
                                    {{ $character->area_name ?? '--' }}
                                @else
                                    --
                                @endif
                            </td>
                            <td class="wox-mono">
                                @if($character->sharesGroup(\App\Enums\UploadGroup::Areas))
                                    {{ $character->maps_completed ?? 0 }}
                                @else
                                    --
                                @endif
                            </td>
                            <td class="wox-mono">
                                @if($character->sharesGroup(\App\Enums\UploadGroup::Rewards) && $character->totalBonusesCount() > 0)
                                    {{ $character->earnedBonusesCount() }} / {{ $character->totalBonusesCount() }}
                                @else
                                    --
                                @endif
                            </td>
                            <td class="wox-mono">
                                @if($character->sharesGroup(\App\Enums\UploadGroup::Deaths))
                                    {{ $character->deaths ?? 0 }}
                                @else
                                    --
                                @endif
                            </td>
                            <td class="wox-mono">{{ $character->last_synced_at?->diffForHumans() ?? '--' }}</td>
                        </tr>
                    @endforeach
                    </tbody>
                </table>
            </div>
        @endif
    </section>
@endsection
