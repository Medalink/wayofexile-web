@extends('layouts.app')

@section('title', 'Link desktop app - Way of Exile')

@section('content')
<div class="gate">
    <div class="gate-in">
        <h1>Link this app</h1>
        <p>
            Redeem link code from Settings -> Wayofexile.com in the desktop app to attach a self-reported display label to your install.
        </p>

        @if(session('linked_account'))
            <div class="alert alert-ok" role="status">
                Desktop install linked to <b>{{ session('linked_account') }}</b>. Return to Way of Exile Settings and click Test connection to refresh the status.
            </div>
        @endif

        @if($errors->any())
            <div class="alert alert-err" role="alert">
                {{ $errors->first() }}
            </div>
        @endif

        <form class="gate-form" method="post" action="{{ route('link.redeem') }}">
            @csrf
            <div class="gate-field">
                <label for="code">Link code</label>
                <input
                    id="code"
                    class="sc-field"
                    name="code"
                    type="text"
                    required
                    autocomplete="off"
                    autocapitalize="characters"
                    placeholder="WOX-XXXX-XXXX"
                    value="{{ old('code', $prefillCode) }}"
                >
            </div>

            <div class="gate-field">
                <label for="account_name">Display label (self-reported)</label>
                <input
                    id="account_name"
                    class="sc-field"
                    name="account_name"
                    type="text"
                    required
                    autocomplete="nickname"
                    placeholder="ExileName#1234"
                    value="{{ old('account_name') }}"
                >
            </div>

            <div class="gate-actions">
                <button class="sc-btn" type="submit">Link desktop app</button>
                <a class="sc-btn quiet" href="{{ route('home') }}">Cancel</a>
            </div>
        </form>

        <p class="sc-note">
            Codes work once and expire in {{ (int) config('wayofexile.link_code_ttl_minutes', 15) }} minutes. Display labels are self-reported and shown as unverified. You can unlink your install from Settings at any time.
        </p>
    </div>

    <div class="gate-stage" aria-hidden="true">
        <svg viewBox="0 0 560 400" fill="none" xmlns="http://www.w3.org/2000/svg">
            <g stroke="rgba(255,255,255,0.06)" stroke-width="1">
                <path d="M0 80H560M0 160H560M0 240H560M0 320H560"/>
                <path d="M80 0V400M160 0V400M240 0V400M320 0V400M400 0V400M480 0V400"/>
            </g>
            <g stroke="rgba(0,212,255,0.34)" stroke-width="1.6">
                <path d="M74 292L164 234L248 258L326 172L424 196L492 108"/>
                <path d="M164 234L214 148L326 172" stroke-dasharray="4 4"/>
                <path d="M248 258L348 286L424 196" stroke-dasharray="4 4"/>
            </g>
            <g fill="#1b1b1f" stroke="#8a8a93" stroke-width="1.8">
                <circle cx="74" cy="292" r="7"/>
                <circle cx="164" cy="234" r="8"/>
                <circle cx="214" cy="148" r="6"/>
                <circle cx="248" cy="258" r="7"/>
                <circle cx="348" cy="286" r="6"/>
                <circle cx="424" cy="196" r="8"/>
            </g>
            <g>
                <rect x="319" y="165" width="14" height="14" transform="rotate(45 326 172)" fill="#00d4ff"/>
                <circle cx="492" cy="108" r="10" fill="rgba(0,212,255,0.2)" stroke="#00d4ff" stroke-width="2"/>
                <circle cx="492" cy="108" r="4" fill="#f0f1f3"/>
            </g>
        </svg>
    </div>
</div>
@endsection
