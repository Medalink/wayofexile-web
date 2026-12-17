import { buildMap, names } from './model.js';

const $ = selector => document.querySelector(selector);
const format = new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC',
});

export function replay(state, load) {
    const scrub = $('#scrub');
    const play = $('#play');
    const toggle = $('#replay');
    let live, liveAnchor, request, timer, frames, events;
    let speed = 1;

    function pause() {
        clearInterval(timer);
        timer = null;
        play.textContent = 'Play';
    }

    function close() {
        if (!live) return;
        request.abort();
        pause();
        $('#timeline').hidden = true;
        toggle.setAttribute('aria-pressed', false);
        state.flips = null;
        state.replaying = false;
        state.anchorIndex = liveAnchor;
        load(live, false);
        live = frames = events = null;
    }

    function snapshot(i) {
        const frame = frames[i];
        const { sourceUpdatedAt, castles, counts } = frame;
        const previous = frames[i - 1];
        const recent = events.filter(e => e.occurred_at <= sourceUpdatedAt);
        const flips = previous ? recent.filter(e => e.event_type === 'flipped' && e.occurred_at > previous.sourceUpdatedAt) : [];
        const changed = new Set(flips.map(e => e.castle_index));
        let flipCount = flips.length;
        const factionsBefore = new Map(previous?.castles.map(c => [c.index, c.faction]));
        for (const c of castles) {
            if (changed.has(c.index) || !factionsBefore.has(c.index) || factionsBefore.get(c.index) === c.faction) continue;
            changed.add(c.index);
            flipCount++;
        }
        const factions = Object.fromEntries(names.map(name => {
            const { color, stronghold } = live.data.stats.factions[name];
            return [name, { color, stronghold, castles: counts[name] }];
        }));
        const history = frames.slice(0, i + 1).map(f => ({ at: f.sourceUpdatedAt, counts: f.counts }));
        const hotspots = castles.toSorted((a, b) => b.commanders - a.commanders).slice(0, 10);
        const map = buildMap({
            league: live.data.league, historical: true, castles,
            meta: { ...live.data.meta, sourceUpdatedAt, castleCount: frame.castleCount },
            stats: { factions, hotspots, totalCommanders: frame.totalCommanders,
                underAttackCount: frame.underAttackCount, topAccounts: frame.topAccounts },
            momentum24h: { history, delta: null },
            events: recent.slice(0, 40),
        });
        return { map, changed, flipCount };
    }

    function show(i) {
        const frame = frames[i];
        const { sourceUpdatedAt, counts } = frame;
        frame.snapshot ??= snapshot(i);
        const { map, changed, flipCount } = frame.snapshot;
        state.flips = changed;
        load(map, false);
        scrub.value = i;
        $('#frame').textContent = (i + 1) + ' / ' + frames.length;
        $('#frame-time').dateTime = sourceUpdatedAt;
        $('#frame-time').textContent = format.format(new Date(sourceUpdatedAt)) + ' UTC';
        scrub.setAttribute('aria-valuetext', $('#frame-time').textContent);
        $('#frame-score').replaceChildren(...names.map(name => {
            const score = document.createElement('b');
            score.style.color = live.data.stats.factions[name].color;
            score.textContent = name + ' ' + counts[name];
            return score;
        }));
        $('#flips').textContent = flipCount + (flipCount === 1 ? ' flip' : ' flips');
        if (i === frames.length - 1) pause();
    }

    function start() {
        pause();
        if (scrub.valueAsNumber === frames.length - 1) show(0);
        play.textContent = 'Pause';
        timer = setInterval(() => show(scrub.valueAsNumber + 1), 1500 / speed);
    }

    play.onclick = () => timer ? pause() : start();
    $('#speed').onclick = e => {
        speed = speed === 4 ? 1 : speed * 2;
        e.target.textContent = speed + 'x';
        if (timer) start();
    };
    scrub.oninput = () => { pause(); show(scrub.valueAsNumber); };
    $('#live').onclick = () => { close(); toggle.focus(); };
    toggle.onclick = async () => {
        if (live) return close();
        live = state.map;
        liveAnchor = state.anchorIndex;
        state.replaying = true;
        toggle.setAttribute('aria-pressed', true);
        $('#timeline').hidden = false;
        if (matchMedia('(max-width: 960px)').matches) $('.war-map').scrollIntoView({ block: 'nearest' });
        $('#replay-controls').hidden = true;
        const message = $('#replay-message');
        message.hidden = false;
        message.textContent = 'Loading snapshots…';
        request = new AbortController();
        const { signal } = request;
        try {
            const response = await fetch('/api/v1/public/warmap/replay?league=' + live.data.league.slug + '&hours=24', { signal });
            if (!response.ok) throw Error();
            const data = await response.json();
            if (signal.aborted) return;
            if (data.frameCount < 2) {
                message.textContent = 'Recording snapshots every 5 minutes — check back after the next poll.';
                return;
            }
            frames = data.frames;
            events = data.events;
            scrub.max = frames.length - 1;
            message.hidden = true;
            $('#replay-controls').hidden = false;
            show(0);
        } catch {
            if (!signal.aborted) message.textContent = 'Replay unavailable. Try again.';
        }
    };
    return { close };
}
