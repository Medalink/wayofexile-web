@extends('layouts.app')

@section('title', 'API and privacy - Way of Exile')

@section('content')
<div class="wrap page">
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
                        <td class="num">{{ $group->value }}</td>
                        <td><b>{{ $group->label() }}</b></td>
                        <td class="wrap-text">{{ $group->description() }}</td>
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
        <p>
            You can remove a single character with <code>DELETE /api/v1/installs/me/characters/{slug}</code>, or remove your entire install—including characters, guild memberships, link codes, and sync logs—with <code>DELETE /api/v1/installs/me</code>. If you own a guild with other members, ownership transfers to the next officer or longest-standing member so their data stays intact. Guilds with no remaining members are deleted. If the desktop app is still syncing, the next upload recreates a deleted character and a deleted install registers again. Turn off sharing for that character or turn off sync in the app, then delete.
        </p>
    </section>

    <section class="doc-section" aria-labelledby="h-guilds">
        <h2 id="h-guilds">Guilds</h2>
        <p>
            Guilds group linked desktop installs into a shared roster page. We store the guild name, optional tag and description, member roles (<code>owner</code>, <code>officer</code>, or <code>member</code>), and a SHA-256 hash of the invite code. Invite codes are shown only when created or rotated. Guild rosters display only the characters and opt-in groups each member already chooses to share.
        </p>
    </section>

    <section class="doc-section" aria-labelledby="h-rooms">
        <h2 id="h-rooms">War Rooms</h2>
        <p>
            Joining a War Room is optional. We store your display name (up to 24 characters), the squad’s league and faction,
            starting castle, route strategy, objectives, castle orders and assignments. Anyone with the invite link can join
            and see the shared plan and roster. Rooms are separate from desktop install sync and character sharing.
        </p>
        <p>
            The server stores only SHA-256 hashes of invite and member tokens. Your browser keeps your member credentials in
            this tab’s <code>sessionStorage</code>. The leader can copy the invite until the page reloads or the leader
            rotates it. Rooms expire 3 days after creation. Daily pruning deletes expired rooms and their members.
        </p>
    </section>

    <section class="doc-section" aria-labelledby="h-never">
        <h2 id="h-never">Never collected</h2>
        <p>
            Way of Exile never uploads chat messages, whisper logs, account passwords, session cookies, IP addresses, or local Windows file paths. Install tokens and link codes are stored only as SHA-256 hashes.
        </p>
    </section>

    <section class="doc-section" aria-labelledby="h-api">
        <h2 id="h-api">API endpoints</h2>
        <pre class="code">GET    /api/v1/health
POST   /api/v1/installs
GET    /api/v1/installs/me
POST   /api/v1/upload/sync
POST   /api/v1/installs/link-code
DELETE /api/v1/installs/me/link
GET    /api/v1/installs/me/characters
DELETE /api/v1/installs/me/characters/{slug}
DELETE /api/v1/installs/me
GET    /api/v1/public/characters
GET    /api/v1/public/characters/{slug}
GET    /api/v1/guilds
POST   /api/v1/guilds
POST   /api/v1/guilds/join
POST   /api/v1/guilds/{slug}/invite
DELETE /api/v1/guilds/{slug}/leave
DELETE /api/v1/guilds/{slug}/members/{member}
GET    /api/v1/public/guilds
GET    /api/v1/public/guilds/{slug}
POST   /api/v1/warmap/rooms
POST   /api/v1/warmap/rooms/{room}/join
GET    /api/v1/warmap/rooms/{room}
PATCH  /api/v1/warmap/rooms/{room}
DELETE /api/v1/warmap/rooms/{room}
DELETE /api/v1/warmap/rooms/{room}/members/{member}</pre>
    </section>
</div>
@endsection
