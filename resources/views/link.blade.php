@extends('layouts.app')

@section('title', 'Link Desktop App - Way of Exile')

@section('content')
    <section class="wox-page-head">
        <div>
            <h1>Link desktop app</h1>
            <p class="wox-page-sub">
                Enter the one-time code from Settings -> Wayofexile.com in the desktop app to attach a self-reported display label to your install.
            </p>
        </div>
    </section>

    <section class="wox-panel">
        <div class="wox-panel-head">
            <h2>Redeem link code</h2>
        </div>
        <div class="wox-panel-body">
            @if(session('linked_account'))
                <div class="wox-alert wox-alert-ok" role="status" style="margin-block-end: 18px;">
                    Desktop install linked to <strong>{{ session('linked_account') }}</strong>. Return to Way of Exile Settings and click Test connection to refresh the status.
                </div>
            @endif

            @if($errors->any())
                <div class="wox-alert wox-alert-err" role="alert" style="margin-block-end: 18px;">
                    {{ $errors->first() }}
                </div>
            @endif

            <form class="wox-form" method="post" action="{{ route('link.redeem') }}">
                @csrf
                <div class="wox-field">
                    <label for="code">Link code</label>
                    <input
                        id="code"
                        name="code"
                        type="text"
                        required
                        autocomplete="off"
                        placeholder="WOX-XXXX-XXXX"
                        value="{{ old('code', $prefillCode) }}"
                    >
                </div>

                <div class="wox-field">
                    <label for="account_name">Display label (self-reported)</label>
                    <input
                        id="account_name"
                        name="account_name"
                        type="text"
                        required
                        autocomplete="username"
                        placeholder="ExileName#1234"
                        value="{{ old('account_name') }}"
                    >
                </div>

                <div class="sd-actions">
                    <button class="sd-btn sd-btn-primary" type="submit">Link install</button>
                    <a class="sd-btn sd-btn-ghost" href="{{ route('home') }}">Cancel</a>
                </div>
            </form>
        </div>
    </section>
@endsection
