<!doctype html>
<html lang="en" data-theme="ink">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>@yield('title', 'Way of Exile')</title>
    <link rel="stylesheet" href="/signal/font-geist.css">
    <link rel="stylesheet" href="/signal/font-source-code-pro.css">
    <link rel="stylesheet" href="/signal/signal.css">
    @vite(['resources/css/app.css'])
</head>
<body>
<div class="wox-shell">
    <header class="wox-topbar">
        <div class="wox-topbar-inner">
            <a class="wox-brand" href="{{ route('home') }}">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 18.5L10.5 12L14 15.5L20 6.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
                    <circle cx="20" cy="6.5" r="2.6" fill="currentColor"/>
                </svg>
                <span>Way of Exile</span>
            </a>

            <nav class="wox-nav" aria-label="Primary">
                <a href="{{ route('home') }}" @if(request()->routeIs('home', 'characters.show')) aria-current="page" @endif>Characters</a>
                <a href="{{ route('link.show') }}" @if(request()->routeIs('link.*')) aria-current="page" @endif>Link app</a>
                <a href="{{ route('privacy') }}" @if(request()->routeIs('privacy')) aria-current="page" @endif>API and privacy</a>
            </nav>

            <a class="sd-btn sd-btn-primary" href="{{ config('wayofexile.download_url') }}" target="_blank" rel="noopener noreferrer">
                Download v{{ config('wayofexile.release_version') }}
            </a>
        </div>
    </header>

    <main class="wox-main" id="main">
        @yield('content')
    </main>

    <footer class="wox-footer">
        <div class="wox-footer-inner">
            <span>Way of Exile for Path of Exile 2</span>
            <span>Opt-in local Client.txt sync. No chat logs, whispers, or file paths collected.</span>
        </div>
    </footer>
</div>
</body>
</html>
