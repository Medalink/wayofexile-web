@php
    use App\Support\ZoneArt;

    $level = $level ?? null;
    $pins = $pins ?? [];
@endphp
<div class="path" @if(! empty($compact)) data-compact @endif>
    <div class="acts">
        @foreach(ZoneArt::acts() as $act)
            @php
                $when = $level === null ? '' : ($level > $act->to ? 'past' : ($level >= $act->from ? 'now' : 'next'));
                $image = $act->art !== null ? ';background-image: url('.ZoneArt::actUrl($act).')' : '';
            @endphp
            <div class="act art" data-when="{{ $when }}" style="--span: {{ $act->span() }}{{ $image }}">
                <span class="act-name"><b>{{ $act->name }}</b><span>{{ $act->from }} to {{ $act->to }}</span></span>
            </div>
        @endforeach
    </div>
    <div class="ruler" style="--at: {{ $level ?? 0 }}">
        @if($level !== null)
            <i class="done"></i>
        @endif
        @foreach([1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as $mark)
            <span @if($mark % 20 === 10) data-minor @endif style="--l: {{ $mark }}">{{ $mark }}</span>
        @endforeach
    </div>
    @foreach($pins as $pin)
        <div class="pin" @if($pin->flipped()) data-flip @endif @if(! $pin->flag) data-bare @endif style="--l: {{ $pin->level }}; --cls: {{ $pin->color }}; --row: {{ $pin->row }}">
            @if($pin->flag)
                <a href="{{ $pin->url }}" title="{{ $pin->label() }}"><b>{{ $pin->name }}</b><span class="num">{{ $pin->level }}</span></a>
            @else
                <a class="pin-dot" href="{{ $pin->url }}" title="{{ $pin->label() }}" aria-label="{{ $pin->label() }}"></a>
            @endif
        </div>
    @endforeach
</div>
