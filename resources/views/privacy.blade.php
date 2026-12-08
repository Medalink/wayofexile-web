@extends('layouts.app')

@section('title', 'API and privacy - Way of Exile')

@section('content')
<div class="wrap" style="padding-bottom: 64px;">
    <section class="page-head" aria-labelledby="h1">
        <h1 id="h1">API and privacy</h1>
        <p>
            Website sync in Way of Exile is turned off by default. When enabled, only the groups switched on in Settings are sent, and turning a group off clears its stored fields across your install on the next sync.
        </p>
    </section>

    <section class="doc-section" aria-labelledby="h-groups">
        <h2 id="h-groups">Opt-in upload groups</h2>
        <div class="scroll-x">
            <table class="data">
                <thead>
                <tr>
                    <th scope="col">Group key</th>
                    <th scope="col">Name</th>
                    <th scope="col">Stored fields</th>
                </tr>
                </thead>
                <tbody>
                @foreach($groups as $group)
                    <tr>
                        <td class="sc-mono">{{ $group->value }}</td>
                        <td><b>{{ $group->label() }}</b></td>
                        <td style="white-space: normal;">{{ $group->description() }}</td>
                    </tr>
                @endforeach
                </tbody>
            </table>
        </div>
    </section>

    <section class="doc-section" aria-labelledby="h-retention">
        <h2 id="h-retention">Character header and retention</h2>
        <p>
            Whenever sync is enabled, the character name, class, level, and game patch are stored as the character header. Current area name and ID are stored only when the <code>areas</code> group is enabled. Turning a group off clears its stored fields across all characters of that install on the next sync (the desktop app requires at least one enabled group to send a sync; sending an empty group list to the API clears all group fields). Unlinking removes the self-reported display label from the install while keeping previously synced characters.
        </p>
    </section>

    <section class="doc-section" aria-labelledby="h-never">
        <h2 id="h-never">Never collected</h2>
        <p>
            Way of Exile never uploads chat messages, whisper logs, account passwords, session cookies, IP addresses, or local Windows file paths. Install tokens and link codes are stored only as SHA-256 hashes.
        </p>
    </section>

    <section class="doc-section" aria-labelledby="h-api">
        <h2 id="h-api">Sync API endpoints</h2>
        <pre class="sc-code">GET    /api/v1/health
POST   /api/v1/installs
GET    /api/v1/installs/me
POST   /api/v1/upload/sync
POST   /api/v1/installs/link-code
DELETE /api/v1/installs/me/link
GET    /api/v1/public/characters
GET    /api/v1/public/characters/{slug}</pre>
    </section>
</div>
@endsection
