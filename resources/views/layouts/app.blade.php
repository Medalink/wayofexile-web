<!doctype html>
<html lang="en" data-theme="ink">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>@yield('title', 'Way of Exile')</title>
    @php
        $metaTitle = trim($__env->yieldContent('title', e('Way of Exile')));
        $metaDescription = trim($__env->yieldContent('description', e('Way of Exile companion website and opt-in sync API for Path of Exile 2.')));
        $canonicalUrl = trim($__env->yieldContent('canonical', e(url()->current())));
    @endphp
    <meta name="description" content="{!! $metaDescription !!}">
    <link rel="canonical" href="{!! $canonicalUrl !!}">
    <meta property="og:site_name" content="Way of Exile">
    <meta property="og:type" content="website">
    <meta property="og:title" content="{!! $metaTitle !!}">
    <meta property="og:description" content="{!! $metaDescription !!}">
    <meta property="og:url" content="{!! $canonicalUrl !!}">
    <meta name="twitter:card" content="summary">
    <meta name="twitter:title" content="{!! $metaTitle !!}">
    <meta name="twitter:description" content="{!! $metaDescription !!}">
    <link rel="stylesheet" href="/vendor/signal/signal.css">
    @vite(['resources/css/app.css'])
    @yield('head')
</head>
<body>
<a class="skip" href="#main">Skip to main content</a>

<header class="top">
    <div class="wrap top-inner">
        <a class="brand" href="{{ route('home') }}" aria-label="Way of Exile, home">
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 18.5L10.5 12L14 15.5L20 6.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
                <circle cx="20" cy="6.5" r="2.6" fill="currentColor"/>
            </svg>
            Way of Exile
        </a>

        <nav class="top-nav" aria-label="Site">
            <a href="{{ route('home') }}" @if(request()->routeIs('home', 'characters.show')) aria-current="page" @endif>Characters</a>
            <a href="{{ route('guilds.index') }}" @if(request()->routeIs('guilds.*')) aria-current="page" @endif>Guilds</a>
            <a href="{{ route('warmap') }}" @if(request()->routeIs('warmap')) aria-current="page" @endif>War Map</a>
            <a href="{{ route('link.show') }}" @if(request()->routeIs('link.*')) aria-current="page" @endif>Link app</a>
            <a href="{{ route('privacy') }}" @if(request()->routeIs('privacy')) aria-current="page" @endif>API</a>
        </nav>

        <span class="grow"></span>

        <details class="top-menu">
            <summary class="btn" data-quiet data-small>Menu</summary>
            <nav class="top-menu-list" aria-label="Site mobile">
                <a href="{{ route('home') }}" @if(request()->routeIs('home', 'characters.show')) aria-current="page" @endif>Characters</a>
                <a href="{{ route('guilds.index') }}" @if(request()->routeIs('guilds.*')) aria-current="page" @endif>Guilds</a>
                <a href="{{ route('warmap') }}" @if(request()->routeIs('warmap')) aria-current="page" @endif>War Map</a>
                <a href="{{ route('link.show') }}" @if(request()->routeIs('link.*')) aria-current="page" @endif>Link app</a>
                <a href="{{ route('privacy') }}" @if(request()->routeIs('privacy')) aria-current="page" @endif>API</a>
                <a href="{{ config('wayofexile.download_url') }}" target="_blank" rel="noopener noreferrer">Download v{{ config('wayofexile.release_version') }}</a>
            </nav>
        </details>

        <form class="search" role="search" method="get" action="{{ route('home') }}">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                <circle cx="9" cy="9" r="6"/>
                <path d="M13.5 13.5L18 18" stroke-linecap="round"/>
            </svg>
            <label class="sr-only" for="top-q">Search characters</label>
            <input id="top-q" name="q" type="search" placeholder="Search characters" value="{{ request()->routeIs('home') ? (string) request()->query('q', '') : '' }}">
        </form>

        <a class="btn top-dl" data-small href="{{ config('wayofexile.download_url') }}" target="_blank" rel="noopener noreferrer">Download</a>
    </div>
</header>

<main id="main">
    @yield('content')
</main>

<footer class="foot">
    <div class="wrap foot-inner">
        <span>Character stats come from players who chose to upload. <a href="{{ route('privacy') }}">API and privacy</a> · v{{ config('wayofexile.release_version') }}</span>
        <span>Not affiliated with or endorsed by Grinding Gear Games.</span>
    </div>
</footer>
</body>
</html>
