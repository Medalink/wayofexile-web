@extends('layouts.app')

@section('title', $guild->name.' - Guilds - Way of Exile')

@php
    use App\Support\Format;
    use App\Support\GearSnapshotSanitizer;

    $roster = $detail['roster'] ?? [];
    $members = $detail['members'] ?? [];
    $guildStats = $detail['memberCount'].' '.Str::plural('member', $detail['memberCount'])
        .', '.$detail['characterCount'].' '.Str::plural('character', $detail['characterCount'])
        .($detail['topLevel'] !== null ? ', top level '.$detail['topLevel'] : '');
    $guildDescription = ($guild->tag ? '['.$guild->tag.'] ' : '').$guild->name.': '.$guildStats.'.';
@endphp

@section('description', $guildDescription)
@section('canonical', route('guilds.show', $guild->slug))

@section('content')
<div class="wrap page">
    <section class="page-head" aria-labelledby="h-guild-name">
        <div class="guild-title-row">
            @if($guild->tag)
                <span class="chip" data-tone="accent">[{{ $guild->tag }}]</span>
            @endif
            <h1 id="h-guild-name">{{ $guild->name }}</h1>
        </div>
        @if($guild->description)
            <p>{{ $guild->description }}</p>
        @endif
        <p class="cx-links">
            <a href="{{ url('/api/v1/public/guilds/'.$guild->slug) }}">JSON</a>
            <a href="{{ route('guilds.index') }}">All guilds</a>
        </p>
        <dl class="guild-summary-figs">
            <div><dt>Members</dt><dd class="num">{{ number_format($detail['memberCount']) }}</dd></div>
            <div><dt>Characters</dt><dd class="num">{{ number_format($detail['characterCount']) }}</dd></div>
            <div><dt>Top level</dt><dd class="num">{{ $detail['topLevel'] ?? '--' }}</dd></div>
            <div><dt>Maps completed</dt><dd class="num">{{ number_format($detail['totalMapsCompleted']) }}</dd></div>
        </dl>
    </section>

    <section class="doc-section" aria-labelledby="h-roster">
        <h2 id="h-roster">Roster</h2>
        @if($roster === [])
            <p class="empty">No guild members have synced characters yet.</p>
        @else
            <div class="scroll-x">
                <table class="data guild-roster">
                    <thead>
                    <tr>
                        <th scope="col">Character</th>
                        <th scope="col">Level</th>
                        <th scope="col">Class</th>
                        <th scope="col">Area</th>
                        <th scope="col">DPS</th>
                        <th scope="col">EHP</th>
                        <th scope="col">Resists</th>
                        <th scope="col">Maps</th>
                        <th scope="col">Deaths</th>
                        <th scope="col">Member</th>
                    </tr>
                    </thead>
                    <tbody>
                    @foreach($roster as $entry)
                        @php
                            $className = is_string($entry['class'] ?? null) ? $entry['class'] : null;
                            $ascendancy = is_string($entry['ascendancy'] ?? null) ? $entry['ascendancy'] : null;
                            $dps = isset($entry['dps']) && is_numeric($entry['dps']) ? GearSnapshotSanitizer::compactNumber((float) $entry['dps']) : null;
                            $ehp = isset($entry['ehp']) && is_numeric($entry['ehp']) ? GearSnapshotSanitizer::compactNumber((float) $entry['ehp']) : null;
                            $hasRes = isset($entry['fireRes']) || isset($entry['coldRes']) || isset($entry['lightningRes']) || isset($entry['chaosRes']);
                            $resParts = [];
                            if ($hasRes) {
                                foreach (['fireRes', 'coldRes', 'lightningRes', 'chaosRes'] as $resKey) {
                                    $resParts[] = isset($entry[$resKey]) && is_numeric($entry[$resKey]) ? ((int) round((float) $entry[$resKey])).'%' : '--';
                                }
                            }
                            $memberAccount = is_string($entry['accountName'] ?? null) && $entry['accountName'] !== '' ? $entry['accountName'] : null;
                        @endphp
                        <tr style="--cls: {{ Format::classColor($className) }}">
                            <td>
                                <a class="guild-char-link" href="{{ route('characters.show', $entry['slug']) }}">
                                    <i class="cls"></i>
                                    <b>{{ $entry['name'] }}</b>
                                </a>
                            </td>
                            <td class="num">{{ $entry['level'] ?? '--' }}</td>
                            <td>
                                {{ $className ?? '--' }}
                                @if($ascendancy)
                                    <span class="muted">· {{ $ascendancy }}</span>
                                @endif
                            </td>
                            <td>{{ $entry['areaName'] ?? '--' }}</td>
                            <td class="num">{{ $dps ?? '--' }}</td>
                            <td class="num">{{ $ehp ?? '--' }}</td>
                            <td class="num">{{ $hasRes ? implode(' / ', $resParts) : '--' }}</td>
                            <td class="num">{{ isset($entry['mapsCompleted']) ? number_format((int) $entry['mapsCompleted']) : '--' }}</td>
                            <td class="num">{{ isset($entry['deaths']) ? number_format((int) $entry['deaths']) : '--' }}</td>
                            <td>
                                @if($memberAccount !== null)
                                    <span title="Self-reported display label">{{ $memberAccount }} (unverified)</span>
                                @else
                                    <span>Unlinked</span>
                                @endif
                                <span class="chip">{{ $entry['memberRole'] }}</span>
                            </td>
                        </tr>
                    @endforeach
                    </tbody>
                </table>
            </div>
        @endif
    </section>

    <section class="doc-section" aria-labelledby="h-members">
        <h2 id="h-members">Members</h2>
        <ul class="guild-members">
            @foreach($members as $member)
                <li class="guild-member">
                    @if(is_string($member['accountName'] ?? null) && $member['accountName'] !== '')
                        <b title="Self-reported display label">{{ $member['accountName'] }}</b>
                        <span class="muted">(unverified)</span>
                    @else
                        <b>Unlinked install</b>
                    @endif
                    <span class="chip" @if($member['role'] === 'owner') data-tone="accent" @endif>{{ $member['role'] }}</span>
                    <span class="num muted">{{ count($member['characters']) }} {{ Str::plural('character', count($member['characters'])) }}</span>
                </li>
            @endforeach
        </ul>
    </section>
</div>
@endsection
