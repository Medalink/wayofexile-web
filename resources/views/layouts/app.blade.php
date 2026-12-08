<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>@yield('title', 'Way of Exile')</title>
    @vite(['resources/css/app.css'])
</head>
<body>
<a class="skip" href="#main">Skip to main content</a>

<header class="top">
    <div class="wrap top-inner">
        <a class="top-brand" href="{{ route('home') }}" aria-label="Way of Exile, home">
            <span class="sc-mark" aria-hidden="true"></span>
            <b>Way of Exile</b>
        </a>

        <nav class="top-nav" aria-label="Site">
            <a href="{{ route('home') }}" @if(request()->routeIs('home', 'characters.show')) aria-current="page" @endif>Characters</a>
            <a href="{{ route('link.show') }}" @if(request()->routeIs('link.*')) aria-current="page" @endif>Link app</a>
            <a href="{{ route('privacy') }}" @if(request()->routeIs('privacy')) aria-current="page" @endif>API</a>
        </nav>

        <details class="top-menu">
            <summary class="sc-btn quiet small">Menu</summary>
            <nav class="top-menu-list" aria-label="Site mobile">
                <a href="{{ route('home') }}" @if(request()->routeIs('home', 'characters.show')) aria-current="page" @endif>Characters</a>
                <a href="{{ route('link.show') }}" @if(request()->routeIs('link.*')) aria-current="page" @endif>Link app</a>
                <a href="{{ route('privacy') }}" @if(request()->routeIs('privacy')) aria-current="page" @endif>API</a>
                <a href="{{ config('wayofexile.download_url') }}" target="_blank" rel="noopener noreferrer">Download v{{ config('wayofexile.release_version') }}</a>
            </nav>
        </details>

        <div class="top-right">
            <form class="search" role="search" method="get" action="{{ route('home') }}">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                    <circle cx="9" cy="9" r="6"/>
                    <path d="M13.5 13.5L18 18" stroke-linecap="round"/>
                </svg>
                <label class="sr-only" for="top-q">Search characters</label>
                <input id="top-q" name="q" type="search" placeholder="Search" value="{{ request()->routeIs('home') ? (string) request()->query('q', '') : '' }}">
            </form>

            <a class="sc-btn quiet small top-dl" href="{{ config('wayofexile.download_url') }}" target="_blank" rel="noopener noreferrer">
                Download
            </a>
        </div>
    </div>
</header>

<main id="main">
    @yield('content')
</main>

<footer class="site-foot">
    <div class="wrap site-foot-inner">
        <span>Numbers come from players who chose to upload. <a href="{{ route('privacy') }}">API and privacy</a> · v{{ config('wayofexile.release_version') }}</span>
        <span>Opt-in local Client.txt sync. No chat logs, whispers, or file paths collected.</span>
    </div>
</footer>
</body>
</html>
