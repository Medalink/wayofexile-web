@extends('layouts.app')

@section('title', 'API and Privacy - Way of Exile')

@section('content')
    <section class="wox-page-head">
        <div>
            <h1>Upload groups and privacy</h1>
            <p class="wox-page-sub">
                Website sync in Way of Exile is turned off by default. When enabled, only the groups switched on in Settings are sent, and turning a group off clears its stored fields on the next sync.
            </p>
        </div>
    </section>

    <section class="wox-panel">
        <div class="wox-panel-head">
            <h2>Opt-in upload groups</h2>
        </div>
        <div class="wox-table-wrap">
            <table class="wox-table">
                <thead>
                <tr>
                    <th>Group key</th>
                    <th>Name</th>
                    <th>Stored fields</th>
                </tr>
                </thead>
                <tbody>
                @foreach($groups as $group)
                    <tr>
                        <td class="wox-mono">{{ $group->value }}</td>
                        <td>{{ $group->label() }}</td>
                        <td>{{ $group->description() }}</td>
                    </tr>
                @endforeach
                </tbody>
            </table>
        </div>
    </section>

    <section class="wox-panel">
        <div class="wox-panel-head">
            <h2>Character header and retention</h2>
        </div>
        <div class="wox-panel-body">
            <p>
                Whenever sync is enabled, the character name, class, level, and game patch are stored as the character header. Current area name and ID are stored only when the <code>areas</code> group is enabled. Turning a group off clears its stored fields across all characters of that install on the next sync (the desktop app requires at least one enabled group to send a sync; sending an empty group list to the API clears all group fields). Unlinking removes the self-reported display label from the install while keeping previously synced characters.
            </p>
        </div>
    </section>

    <section class="wox-panel">
        <div class="wox-panel-head">
            <h2>Never collected</h2>
        </div>
        <div class="wox-panel-body">
            <p>
                Way of Exile never uploads chat messages, whisper logs, account passwords, session cookies, IP addresses, or local Windows file paths. Install tokens and link codes are stored only as SHA-256 hashes.
            </p>
        </div>
    </section>

    <section class="wox-panel">
        <div class="wox-panel-head">
            <h2>Sync API endpoints</h2>
        </div>
        <div class="wox-panel-body">
            <pre class="wox-code-block">GET    /api/v1/health
POST   /api/v1/installs
GET    /api/v1/installs/me
POST   /api/v1/upload/sync
POST   /api/v1/installs/link-code
DELETE /api/v1/installs/me/link
GET    /api/v1/public/characters
GET    /api/v1/public/characters/{slug}</pre>
        </div>
    </section>
@endsection
