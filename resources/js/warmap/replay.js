import { copyText } from './finder.js';
import { stripPlanHash } from './plan-link.js';
import { iso, snapshot, stateAt, timeline } from './timeline.js';

const $ = selector => document.querySelector(selector);
const date = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' };
const utc = new Intl.DateTimeFormat('en-US', { ...date, timeZone: 'UTC' });
const local = new Intl.DateTimeFormat(undefined, { ...date, timeZoneName: 'short' });
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const contains = (series, t) => series.frames[0].at <= t && t <= series.frames.at(-1).at;

function linkTime() {
    const value = new URL(location.href).searchParams.get('t');
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]+)?Z$/.test(value)) return NaN;
    const t = Date.parse(value) / 1000;
    return Number.isFinite(t) && iso(t).slice(0, 19) === value.slice(0, 19) ? Math.floor(t) : NaN;
}

export function replay(state, initial, load, redraw) {
    const scrub = $('#scrub'), play = $('#play'), toggle = $('#replay');
    const bar = $('#timeline'), message = $('#replay-message'), controls = $('#replay-controls');
    const windows = [];
    const pending = new Map();
    const durations = new Map();
    let rate, live, latest, series, first, last, cursor, liveAnchor, mode, request, timer;
    let nextRequest = 0, prefetchTimer, urlTimer, markersAt;
    let urlFailures = 0, speed = 1, previous, lastUrl = -Infinity, lastLabel, dirty = false;

    function address() {
        const link = stripPlanHash(location.href);
        link.searchParams.set('league', live.league.slug);
        link.searchParams.delete('t');
        if (mode === 'paused' || mode === 'playing') link.searchParams.set('t', iso(cursor));
        return link;
    }

    function url(force = false) {
        if (urlFailures >= 3 || !force && mode === 'intro') return;
        clearTimeout(urlTimer);
        const delay = lastUrl + 400 - performance.now();
        if (delay > 0) {
            urlTimer = setTimeout(() => url(true), delay);
            return;
        }
        const link = address();
        const current = new URL(link);
        if (mode === 'live') current.hash = location.hash;
        const href = current.href.replace(/([?&]t=[^&]+)/, stamp => stamp.replaceAll('%3A', ':'));
        if (href !== location.href) {
            lastUrl = performance.now();
            try {
                history.replaceState(history.state, '', href);
                urlFailures = 0;
            } catch {
                if (++urlFailures < 3) urlTimer = setTimeout(() => url(true), 1000);
                return;
            }
        }
        for (const a of document.querySelectorAll('[data-league]')) {
            link.searchParams.set('league', a.dataset.league);
            a.href = link.href;
        }
    }

    function setMode(next) {
        previous = null;
        if (mode === next) return;
        fallback.replaceChildren();
        mode = next;
        state.replaying = mode !== 'live';
        if (state.map) state.onReplayChange();
        state.paused = mode === 'paused';
        state.frozen = false;
        bar.hidden = !state.replaying;
        toggle.setAttribute('aria-pressed', state.replaying);
        play.textContent = mode === 'playing' || mode === 'intro' ? 'Pause' : 'Play';
        $('#speed').hidden = mode === 'intro';
    }

    function cancel() {
        clearTimeout(timer);
        clearTimeout(prefetchTimer);
        request = null;
        dirty = false;
        bar.removeAttribute('aria-busy');
    }

    function close() {
        cancel();
        setMode('live');
        Object.assign(state, liveAnchor);
        cursor = last;
        url(true);
        load(stateAt(latest, last, effectDuration));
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
        controls.hidden = false;
        message.hidden = true;
        if (!data.flips) return;
        markersAt = data.last;
        first = data.first;
        last = data.last;
        scrub.min = first;
        scrub.max = last;
        scrub.disabled = play.disabled = first === last;
        const flipTotal = Number.isInteger(data.flipCount) ? data.flipCount : data.flips.length;
        $('#flips').textContent = flipTotal.toLocaleString('en-US') + (flipTotal === 1 ? ' flip' : ' flips');
        $('#ticks').replaceChildren(...[...new Set(data.flips)].map(at => {
            const tick = document.createElement('i');
            tick.style.left = 100 * (at - first) / Math.max(1, last - first) + '%';
            return tick;
        }));
        lastLabel = null;
    }

    async function read(path) {
        const response = await fetch(path);
        if (!response.ok) throw Error();
        return response.json();
    }

    function remember(data) {
        const window = timeline(live, data);
        windows.unshift(window);
        if (windows.length > 4) windows.pop();
        return window;
    }

    function windowPath(t) {
        const hour = Math.floor(t / 3600) * 3600;
        return '/api/v1/public/warmap/replay?league=' + live.league.slug + '&window=' + hour;
    }

    function prefetch() {
        clearTimeout(prefetchTimer);
        const source = live;
        prefetchTimer = setTimeout(async () => {
            if (request || live !== source || mode === 'live') return;
            const next = series.frames.at(-1).at + 1, prev = series.frames[0].at - 1;
            const t = [next, prev].find(time => time <= last && time >= first && !windows.some(w => contains(w, time)));
            if (t === undefined || performance.now() < nextRequest) return;
            const path = windowPath(t);
            nextRequest = performance.now() + 1200;
            try {
                if (!pending.has(path)) pending.set(path, read(path).finally(() => pending.delete(path)));
                const data = await pending.get(path);
                if (live === source && data.frames.length && !windows.some(w => contains(w, t))) remember(data);
            } catch {
                return;
            }
        }, Math.max(0, nextRequest - performance.now()) + 5);
    }

    async function fetchWindow(t, opening = false) {
        if (request) return;
        clearTimeout(prefetchTimer);
        const token = Symbol();
        request = token;
        const openingLive = opening && mode === 'intro' && t === last;
        const path = windowPath(Math.max(0, Math.min(last, t))) + (markersAt === last ? '' : '&markers=1');
        nextRequest = performance.now() + 1200;
        try {
            if (!pending.has(path)) pending.set(path, read(path).finally(() => pending.delete(path)));
            const data = await pending.get(path);
            if (request !== token) return;
            if (!data.frames.length) {
                request = null;
                return close();
            }
            if (data.last > latest.frames[0].at && data.flips) {
                const updated = await read('/api/v1/public/warmap?league=' + live.league.slug);
                if (request !== token) return;
                live = updated;
                latest = snapshot(live);
                retainHistory();
            }
            series = remember(data);
            track(data);
            request = null;
            if (mode === 'intro' && first === last) return close();
            if (openingLive && cursor === t) cursor = last - 1200;
            prefetch();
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
        liveAnchor = { anchorIndex: state.anchorIndex, anchorFaction: state.anchorFaction };
        durations.clear();
        rate = 60 * speed;
        setMode(intro ? 'intro' : 'paused');
        cursor = t;
        const cached = windows.find(w => contains(w, t));
        if (cached && markersAt === last && !intro && message.hidden) {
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

    function retainHistory() {
        for (let i = windows.length - 1; i >= 0; i--) {
            if (windows[i].frames.at(-1).at >= last) windows.splice(i, 1);
            else windows[i].live = live;
        }
    }

    function replace(data, reset = false) {
        const linked = live ? (reset ? NaN : cursor) : linkTime();
        const newest = Date.parse(data.meta.sourceUpdatedAt) / 1000 || 0;
        const paused = mode !== 'live' && Number.isFinite(linked) && linked < newest;
        const intro = !live && !state.rooms.joining && !Number.isFinite(linked) && !location.hash.startsWith('#plan=');
        const animate = live && !reset && mode === 'live' && last && newest > last;
        const from = last;
        cancel();
        live = data;
        if (reset) {
            windows.length = 0;
            markersAt = null;
        } else if (newest !== last) retainHistory();
        latest = snapshot(data);
        last = newest;
        state.reducedMotion = motion.matches;
        if (mode !== 'live') Object.assign(state, liveAnchor);
        setMode('live');
        if (!animate || motion.matches) load(stateAt(latest, last, effectDuration), reset);
        if (paused) return open(linked);
        url(true);
        if (last && !motion.matches && (animate || (intro && !state.rooms.active))) {
            open(last, true);
            if (animate) cursor = from;
        }
    }

    function pause() {
        if (mode !== 'paused') {
            setMode('paused');
            state.frozen = true;
        }
        url(true);
    }

    function effectDuration(event) {
        return durations.get(event.at) ?? rate * 1.6;
    }

    function changeRate() {
        const next = 60 * speed;
        if (next === rate) return;
        for (const event of series.events) {
            const remaining = event.at - cursor;
            const duration = effectDuration(event);
            if (remaining <= .4 * duration) durations.set(event.at, duration);
            else if (remaining < .4 * next * 1.6) durations.set(event.at, remaining / .4);
            else durations.delete(event.at);
        }
        rate = next;
    }

    function seek(t, force) {
        fallback.replaceChildren();
        state.frozen = false;
        durations.clear();
        rate = 60 * speed;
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
        if (running && previous !== null) cursor += Math.min(100, Math.max(0, now - previous)) / 1000 * rate;
        previous = now;
        if (cursor >= last && running) {
            const tail = !state.reducedMotion && series.frames.at(-1).at === last &&
                series.events.some(event => event.at + effectDuration(event) * .6 > cursor);
            if (!tail) return close();
            load(stateAt(series, cursor, effectDuration), false, true);
            redraw();
            return;
        }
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
            prefetch();
        }
        bar.removeAttribute('aria-busy');
        load(stateAt(series, cursor, effectDuration), false, true);
        if (running) redraw();
    }

    function togglePlay() {
        if (mode !== 'paused') return pause();
        if (cursor >= last && !state.frozen) cursor = Math.max(first, last - 1200);
        setMode('playing');
        changeRate();
        redraw();
    }

    play.onclick = togglePlay;
    $('#speed').onclick = event => {
        speed = speed === 16 ? 1 : speed * 4;
        changeRate();
        event.currentTarget.textContent = speed + 'x';
    };
    scrub.oninput = () => seek(scrub.valueAsNumber, false);
    scrub.onchange = () => seek(scrub.valueAsNumber, true);
    $('#live').onclick = () => { close(); toggle.focus(); };
    toggle.onclick = () => {
        if (mode !== 'live') return close();
        open(last);
    };
    const fallback = document.createElement('div');
    fallback.id = 'replay-fallback';
    controls.append(fallback);
    $('#copy-link').onclick = event => {
        pause();
        copyText(address().href.replaceAll('%3A', ':'), event.currentTarget, fallback);
    };

    function skip(event) {
        if (event.type === 'keydown' && !['Escape', ' ', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        if (mode !== 'intro' || event.target.closest('#replay, #play, #copy-link, #live, #scrub, .war-stage, :disabled')) return;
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
        if (event.key === ' ' && event.target.matches('body, .war-stage')) {
            event.preventDefault();
            if (!event.repeat) togglePlay();
            return;
        }
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        seek(cursor + (event.key === 'ArrowLeft' ? -60 : 60), !event.repeat);
    });
    replace(initial, true);
    return { step, replace, suspend() { previous = null; } };
}
