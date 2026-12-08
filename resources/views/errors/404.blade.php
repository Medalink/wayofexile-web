@extends('layouts.app')

@section('title', 'Not found - Way of Exile')

@section('content')
<div class="wrap" style="padding-bottom: 64px;">
    <section class="page-head">
        <h1>Page not found</h1>
        <p>The character or page you requested does not exist.</p>
    </section>
    <div style="margin-top: 24px;">
        <a class="sc-btn" href="{{ route('home') }}">Return to characters</a>
    </div>
</div>
@endsection
