import { iso, snapshot, stateAt, timeline } from './timeline.js';

const $ = selector => document.querySelector(selector);
const date = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' };
const utc = new Intl.DateTimeFormat('en-US', { ...date, timeZone: 'UTC' });
const local = new Intl.DateTimeFormat(undefined, { ...date, timeZoneName: 'short' });
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const contains = (series, t) => series.frames[0].at <= t && t <= series.frames.at(-1).at;

export function replay(state, initial, load, redraw) {
    const scrub = $('#scrub'), play = $('#play'), toggle = $('#replay');
    const bar = $('#timeline'), message = $('#replay-message'), controls = $('#replay-controls');
    const windows = [];
    const pending = new Map();
    let rate, live, latest, series, first, last, cursor, liveAnchor, mode, request, timer;
    let nextRequest = 0;
    let speed = 1, previous, lastUrl = 0, lastLabel, dirty = false;

    function url(force = false) {
        if (!force && (mode === 'intro' || performance.now() - lastUrl < 350)) return;
        lastUrl = performance.now();
        const link = new URL(location.href);
        link.searchParams.set('league', live.league.slug);
        link.searchParams.delete('t');
        if (mode === 'paused' || mode === 'playing') link.searchParams.set('t', iso(cursor));
        const href = link.href.replace(/([?&]t=[^&]+)/, stamp => stamp.replaceAll('%3A', ':'));
        if (href !== location.href) history.replaceState(history.state, '', href);
        for (const a of document.querySelectorAll('[data-league]')) {
            link.searchParams.set('league', a.dataset.league);
            a.href = link.href;
        }
    }

    function setMode(next) {
        previous = null;
        if (mode === next) return;
        mode = next;
        state.replaying = mode !== 'live';
        bar.hidden = !state.replaying;
        toggle.setAttribute('aria-pressed', state.replaying);
        play.textContent = mode === 'playing' || mode === 'intro' ? 'Pause' : 'Play';
        $('#speed').hidden = mode === 'intro';
    }

    function cancel() {
        clearTimeout(timer);
        request = null;
        dirty = false;
        bar.removeAttribute('aria-busy');
    }

    function close() {
        cancel();
        setMode('live');
        state.anchorIndex = liveAnchor;
        cursor = last;
        url(true);
        load(stateAt(latest, last));
    }

    function label() {
        const second = Math.floor(cursor);
        if (lastLabel === second) return;
        lastLabel = second;
        const stamp = second * 1000;
        $('#frame-time').dateTime = iso(second);
        $('#frame-time').textContent = utc.format(stamp) + ' UTC';
        $('#local-time').textContent = local.format(stamp);
        scrub.value = second;
        scrub.setAttribute('aria-valuetext', $('#frame-time').textContent);
    }

    function track(data) {
        first = data.first;
        last = data.last;
        scrub.min = first;
        scrub.max = last;
        scrub.disabled = play.disabled = first === last;
        $('#flips').textContent = data.flips.length + (data.flips.length === 1 ? ' flip' : ' flips');
        $('#ticks').replaceChildren(...[...new Set(data.flips)].map(at => {
            const tick = document.createElement('i');
            tick.style.left = 100 * (at - first) / Math.max(1, last - first) + '%';
            return tick;
        }));
        lastLabel = null;
        controls.hidden = false;
        message.hidden = true;
    }

    async function read(path) {
        const response = await fetch(path);
        if (!response.ok) throw Error();
        return response.json();
    }

    async function fetchWindow(t, opening = false) {
        if (request) return;
        const token = Symbol();
        request = token;
        nextRequest = performance.now() + 400;
        const at = Math.max(0, Math.min(253402300799, Math.floor(t)));
        const path = '/api/v1/public/warmap/replay?league=' + live.league.slug + '&window=' + at;
        try {
            if (!pending.has(path)) pending.set(path, read(path).finally(() => pending.delete(path)));
            const data = await pending.get(path);
            if (request !== token) return;
            if (!data.frames.length) {
                request = null;
                message.textContent = 'Recording snapshots…';
                if (mode === 'intro') close();
                return;
            }
            if (data.last !== latest.frames[0].at) {
                const updated = await read('/api/v1/public/warmap?league=' + live.league.slug);
                if (request !== token) return;
                live = updated;
                latest = snapshot(live);
                windows.length = 0;
            }
            series = timeline(live, data);
            windows.unshift(series);
            if (windows.length > 4) windows.pop();
            track(data);
            request = null;
            if (mode === 'intro' && first === last) return close();
            if (opening && mode === 'intro' && cursor === last) cursor = last - 1200;
            cursor = Math.max(first, Math.min(last, cursor));
            if (opening && mode === 'intro') rate = (last - cursor) / 8;
            if (opening && mode === 'paused' && matchMedia('(max-width: 960px)').matches) {
                $('.war-map').scrollIntoView({ block: 'nearest' });
            }
            previous = null;
            dirty = true;
            url(true);
            redraw();
        } catch {
            if (request !== token) return;
            request = null;
            if (mode === 'intro') return close();
            setMode('paused');
            message.textContent = 'Replay unavailable. Try again.';
            message.hidden = false;
        }
    }

    function open(t, intro = false) {
        cancel();
        liveAnchor = state.anchorIndex;
        setMode(intro ? 'intro' : 'paused');
        cursor = t;
        const cached = windows.find(w => contains(w, t));
        if (cached && !intro && message.hidden) {
            series = cached;
            dirty = true;
            label();
            url(true);
            redraw();
            return;
        }
        controls.hidden = true;
        message.hidden = false;
        message.textContent = 'Loading snapshots…';
        fetchWindow(t, true);
    }

    function replace(data, reset = false) {
        const linked = live ? cursor : Date.parse(new URL(location.href).searchParams.get('t')) / 1000;
        const paused = mode !== 'live' && Number.isFinite(linked);
        const newest = Date.parse(data.meta.sourceUpdatedAt) / 1000 || 0;
        const intro = !live && !Number.isFinite(linked);
        const animate = live && !reset && mode === 'live' && last && newest > last;
        const from = last;
        cancel();
        windows.length = 0;
        live = data;
        latest = snapshot(data);
        last = newest;
        state.reducedMotion = motion.matches;
        if (mode !== 'live') state.anchorIndex = liveAnchor;
        setMode('live');
        if (!animate || motion.matches) load(stateAt(latest, last), reset);
        if (paused) return open(linked);
        url(true);
        if (last && !motion.matches && (intro || animate)) {
            open(last, true);
            if (animate) cursor = from;
        }
    }

    function seek(t, force) {
        setMode('paused');
        cursor = Math.max(first, Math.min(last, t));
        dirty = true;
        label();
        url(force);
        redraw();
    }

    function step(now) {
        if (!dirty && mode !== 'playing' && mode !== 'intro') return;
        if (controls.hidden || mode === 'live') return;
        const running = mode !== 'paused';
        if (running && previous !== null) cursor += Math.max(0, now - previous) / 1000 * rate;
        previous = now;
        if (cursor >= last && running) return close();
        label();
        url();
        dirty = false;
        clearTimeout(timer);
        if (!contains(series, cursor)) {
            const cached = windows.find(w => contains(w, cursor));
            if (!cached) {
                bar.setAttribute('aria-busy', 'true');
                previous = null;
                if (!request) timer = setTimeout(() => fetchWindow(cursor), Math.max(0, nextRequest - performance.now()));
                return;
            }
            series = cached;
        }
        bar.removeAttribute('aria-busy');
        load(stateAt(series, cursor), false, true);
        if (running) redraw();
    }

    function togglePlay() {
        if (mode !== 'paused') return seek(cursor, true);
        if (cursor >= last) cursor = first;
        setMode('playing');
        rate = 60 * speed;
        redraw();
    }

    play.onclick = togglePlay;
    $('#speed').onclick = event => {
        speed = speed === 16 ? 1 : speed * 4;
        rate = 60 * speed;
        event.currentTarget.textContent = speed + 'x';
    };
    scrub.oninput = () => seek(scrub.valueAsNumber, false);
    scrub.onchange = () => seek(scrub.valueAsNumber, true);
    $('#live').onclick = () => { close(); toggle.focus(); };
    toggle.onclick = () => {
        if (mode !== 'live') return close();
        open(last);
    };
    $('#copy-link').onclick = async event => {
        const button = event.currentTarget;
        seek(cursor, true);
        try {
            await navigator.clipboard.writeText(location.href);
            button.textContent = 'Copied';
        } catch {
            button.textContent = 'Copy failed';
        }
        setTimeout(() => button.textContent = 'Copy link', 1600);
    };

    function skip(event) {
        if (mode !== 'intro' || event.target.closest('#play, #copy-link, #live, #scrub')) return;
        close();
    }
    for (const type of ['pointerdown', 'click', 'keydown']) document.addEventListener(type, skip, true);
    motion.onchange = () => {
        state.reducedMotion = motion.matches;
        if (motion.matches && mode === 'intro') close();
    };
    document.addEventListener('keydown', event => {
        if (event.defaultPrevented || bar.hidden || controls.hidden || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.target.matches('input:not(#scrub), textarea, select, [contenteditable]')) return;
        if (event.key === ' ' && (event.target === toggle || !event.target.matches('button, a'))) {
            event.preventDefault();
            return togglePlay();
        }
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        seek(cursor + (event.key === 'ArrowLeft' ? -60 : 60), true);
    });
    replace(initial, true);
    return { step, replace };
}
