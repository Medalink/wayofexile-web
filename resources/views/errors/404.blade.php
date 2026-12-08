@extends('layouts.app')

@section('title', 'Not Found - Way of Exile')

@section('content')
    <section class="wox-panel">
        <div class="wox-panel-head">
            <h2>Page not found</h2>
        </div>
        <div class="wox-empty">
            <p>The character or page you requested does not exist.</p>
            <div class="sd-actions">
                <a class="sd-btn sd-btn-primary" href="{{ route('home') }}">Return to characters</a>
            </div>
        </div>
    </section>
@endsection
