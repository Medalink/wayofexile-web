@extends('layouts.app')

@section('title', 'Not found - Way of Exile')

@section('content')
<div class="wrap page">
    <section class="page-head">
        <h1>Page not found</h1>
        <p>The character or page you requested does not exist.</p>
    </section>
    <div class="page-actions">
        <a class="btn" href="{{ route('home') }}">Return to characters</a>
    </div>
</div>
@endsection
