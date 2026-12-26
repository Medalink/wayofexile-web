import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { Browser, browserCommand } from './cdp.mjs';

const base = new URL(process.argv[2] ?? process.env.E2E_URL);
assert.equal(base.hostname, '127.0.0.1');

const repo = path.resolve(import.meta.dirname, '..');
const scratch = process.env.E2E_SCRATCH_DIR;
assert.ok(scratch, 'E2E_SCRATCH_DIR must be set');

const db = {
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: process.env.DB_PORT,
    user: process.env.DB_USERNAME ?? 'postgres',
    name: process.env.DB_DATABASE,
};
assert.ok(db.port, 'DB_PORT must be set');
assert.ok(db.name, 'DB_DATABASE must be set');

function psql(sql) {
    return execFileSync('psql', [
        '-h', db.host,
        '-p', db.port,
        '-U', db.user,
        '-v', 'ON_ERROR_STOP=1',
        '-Atqc', sql,
        db.name,
    ], { encoding: 'utf8' }).trim();
}

function toIsoSeconds(ms) {
    return new Date(Math.floor(ms / 1000) * 1000).toISOString().replace('.000Z', 'Z');
}

function seedCaptures(dir, stamps) {
    const hcDir = path.join(dir, 'hc');
    fs.mkdirSync(hcDir, { recursive: true });
    const sources = [
        '2026-12-17T05-08-42Z.json',
        '2026-12-17T05-13-36Z.json',
        '2026-12-17T05-17-55Z.json',
    ].map(name => JSON.parse(fs.readFileSync(path.join(repo, 'e2e', 'castles', 'sc', name), 'utf8')));

    stamps.forEach((iso, i) => {
        const data = structuredClone(sources[Math.min(i, sources.length - 1)].data);
        if (i > 0) {
            data[0].faction = i % 2 === 1 ? 'Karui' : 'Maraketh';
            data[0].captured = iso;
            data[0].account = `HistoryLord${i}#100${i}`;
        }
        const capture = {
            league_slug: 'hc',
            league_name: 'HC Conquerors of Wraeclast',
            fetched_at: iso,
            meta: { last_update: iso },
            data,
        };
        const fileName = iso.replaceAll(':', '-') + '.json';
        fs.writeFileSync(path.join(hcDir, fileName), JSON.stringify(capture));
    });
}

function inspectCount(label) {
    const row = psql(`SELECT count(*), count(castles) FROM warmap_snapshots WHERE league_slug = 'hc'`);
    const events = psql(`SELECT count(*) FROM warmap_events WHERE league_slug = 'hc'`);
    const [total, withCastles] = row.split('|').map(Number);
    return { label, total, withCastles, events: Number(events) };
}

function seedBulkEvents(oldestTs, weekTs, newestTs) {
    const oldestSnapId = Number(psql(`SELECT id FROM warmap_snapshots WHERE league_slug = 'hc' ORDER BY source_updated_at ASC LIMIT 1`));
    const newestSnapId = Number(psql(`SELECT id FROM warmap_snapshots WHERE league_slug = 'hc' ORDER BY source_updated_at DESC LIMIT 1`));
    assert.ok(oldestSnapId > 0 && newestSnapId > 0);

    psql(`
        INSERT INTO warmap_events (
            league_slug, snapshot_id, castle_index, block_x, block_y,
            event_type, from_faction, to_faction, from_account, to_account,
            relative_strength, commanders, occurred_at
        )
        VALUES (
            'hc', ${oldestSnapId}, 1, 2, 3,
            'flipped', 'Ezomyte', 'Karui', 'PrevOwner#0001', 'EarlyFlip#0001',
            0.5, 42, to_timestamp(${oldestTs + 10})
        );

        INSERT INTO warmap_events (
            league_slug, snapshot_id, castle_index, block_x, block_y,
            event_type, from_faction, to_faction, from_account, to_account,
            relative_strength, commanders, occurred_at
        )
        SELECT
            'hc', ${oldestSnapId}, (g % 50)::smallint, (g % 10)::smallint, ((g / 10) % 10)::smallint,
            'siege_started', 'Ezomyte', 'Maraketh', 'PrevOwner#0002', 'WindowLord#' || g,
            0.6, 50 + (g % 20), to_timestamp(${oldestTs + 60} + g * 8)
        FROM generate_series(0, 258) AS g;

        INSERT INTO warmap_events (
            league_slug, snapshot_id, castle_index, block_x, block_y,
            event_type, from_faction, to_faction, from_account, to_account,
            relative_strength, commanders, occurred_at
        )
        SELECT
            'hc', ${newestSnapId}, (g % 50)::smallint, (g % 10)::smallint, ((g / 10) % 10)::smallint,
            'flipped', 'Ezomyte', 'Maraketh', 'SeasonOld#' || g, 'SeasonNew#' || g,
            0.5, 80 + (g % 30),
            to_timestamp(${oldestTs + 60} + ((g::double precision / 4499.0) * ${Math.max(1, newestTs - oldestTs - 120)}))
        FROM generate_series(0, 4499) AS g;

        INSERT INTO warmap_events (
            league_slug, snapshot_id, castle_index, block_x, block_y,
            event_type, from_faction, to_faction, from_account, to_account,
            relative_strength, commanders, occurred_at
        )
        SELECT
            'hc', ${newestSnapId}, (g % 50)::smallint, (g % 10)::smallint, ((g / 10) % 10)::smallint,
            'siege_ended', 'Maraketh', 'Karui', 'WeekOld#' || g, 'WeekNew#' || g,
            0.7, 60 + (g % 15),
            to_timestamp(${weekTs + 60} + ((g::double precision / 599.0) * ${Math.max(1, newestTs - weekTs - 120)}))
        FROM generate_series(0, 599) AS g;
    `);
}

function freePort() {
    return new Promise((resolve, reject) => {
        const server = net.createServer();
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            server.close(() => resolve(port));
        });
    });
}

const SIGNAL_EXIT = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };

function killGroup(pid, signal) {
    try {
        process.kill(-pid, signal);
    } catch {}
}

async function withCachedServer(cacheSeconds, fn) {
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    const env = {
        ...process.env,
        APP_URL: url,
        WAYOFEXILE_WARMAP_CACHE_SECONDS: String(cacheSeconds),
        PHP_CLI_SERVER_WORKERS: '1',
    };
    const logPath = path.join(scratch, 'warmap-history-cache-serve.log');
    const out = fs.openSync(logPath, 'a');
    const child = spawn('php', ['artisan', 'serve', '--host=127.0.0.1', `--port=${port}`, '--no-reload'], {
        cwd: repo,
        env,
        detached: true,
        stdio: ['ignore', out, out],
    });
    let stopped = false;
    const stopNow = () => {
        if (stopped) {
            return;
        }
        stopped = true;
        if (child.pid !== undefined) {
            killGroup(child.pid, 'SIGKILL');
        }
    };
    const onExit = () => stopNow();
    const onSignal = (signal) => {
        stopNow();
        process.exit(SIGNAL_EXIT[signal]);
    };
    process.on('exit', onExit);
    for (const signal of Object.keys(SIGNAL_EXIT)) {
        process.on(signal, onSignal);
    }
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    try {
        const deadline = Date.now() + 15_000;
        let ready = false;
        while (!ready) {
            if (child.exitCode !== null || child.signalCode !== null) {
                throw new Error(`cached php artisan serve exited early (${child.exitCode ?? child.signalCode})`);
            }
            const status = await fetch(`${url}/up`, { signal: AbortSignal.timeout(2000) }).then((r) => r.status, () => 0);
            if (child.exitCode !== null || child.signalCode !== null) {
                throw new Error(`cached php artisan serve exited early (${child.exitCode ?? child.signalCode})`);
            }
            if (status === 200) {
                ready = true;
                break;
            }
            if (Date.now() > deadline) {
                throw new Error('cached php artisan serve did not answer within 15s');
            }
            await wait(100);
        }
        return await fn(url, env);
    } finally {
        process.off('exit', onExit);
        for (const signal of Object.keys(SIGNAL_EXIT)) {
            process.off(signal, onSignal);
        }
        if (!stopped && child.pid !== undefined) {
            stopped = true;
            killGroup(child.pid, 'SIGTERM');
            await wait(150);
            killGroup(child.pid, 'SIGKILL');
        }
        fs.closeSync(out);
    }
}

async function run() {
    const now = Date.now();
    const hour = 3_600_000;
    const day = 86_400_000;
    const oldestMs = Math.floor((now - 45 * day) / hour) * hour + 5 * 60_000;
    const oldestIso = toIsoSeconds(oldestMs);
    const middleIso = toIsoSeconds(now - 20 * day);
    const weekIso = toIsoSeconds(now - 160 * hour);
    const newestIso = toIsoSeconds(now - 1 * hour);
    const captureDir = path.join(scratch, 'warmap-history-captures');
    seedCaptures(captureDir, [oldestIso, middleIso, weekIso, newestIso]);

    execFileSync('php', ['artisan', 'wayofexile:import-castles', captureDir], {
        cwd: repo,
        stdio: 'pipe',
        env: process.env,
    });

    const before = inspectCount('before');
    assert.equal(before.total, 4, 'Expected 4 seeded HC snapshots');
    assert.equal(before.withCastles, 4, 'Expected all seeded HC snapshots to have castles JSON');
    assert.ok(before.events >= 3, `Expected at least 3 seeded HC events, got ${before.events}`);
    console.log(`PASS  seeded hc history: ${before.total} snapshots, ${before.events} events (oldest ${oldestIso})`);

    const pruneOut = execFileSync('php', ['artisan', 'wayofexile:prune'], {
        cwd: repo,
        encoding: 'utf8',
        env: {
            ...process.env,
            WAYOFEXILE_WARMAP_RETENTION_SNAPSHOT_DAYS: '1',
            WAYOFEXILE_WARMAP_RETENTION_EVENT_DAYS: '1',
        },
    });
    assert.match(pruneOut, /Pruned 0 castle snapshots and 0 expired events\./);

    const after = inspectCount('after');
    assert.equal(after.total, before.total, 'Prune deleted War Map snapshots');
    assert.equal(after.withCastles, before.withCastles, 'Prune nulled War Map snapshot castles JSON');
    assert.equal(after.events, before.events, 'Prune deleted War Map events');
    console.log('PASS  wayofexile:prune with old retention env vars set to 1 kept all snapshots and events');

    const badHours = await fetch(new URL('/api/v1/public/warmap/replay?league=hc&hours=87601', base), {
        headers: { Accept: 'application/json' },
    });
    assert.equal(badHours.status, 422, 'Expected hours > 87600 to be rejected with 422');

    const oldestTs = Math.floor(Date.parse(oldestIso) / 1000);
    const weekTs = Math.floor(Date.parse(weekIso) / 1000);
    const newestTs = Math.floor(Date.parse(newestIso) / 1000);
    seedBulkEvents(oldestTs, weekTs, newestTs);

    const dbFlipCount = Number(psql(`SELECT count(*) FROM warmap_events WHERE league_slug = 'hc' AND event_type = 'flipped'`));
    const expected168Events = Number(psql(`SELECT count(*) FROM warmap_events WHERE league_slug = 'hc' AND occurred_at BETWEEN '${weekIso}' AND '${newestIso}'`));
    assert.ok(dbFlipCount > 4096, `Expected > 4096 HC flips, got ${dbFlipCount}`);
    assert.ok(expected168Events > 500, `Expected > 500 HC events within 168h, got ${expected168Events}`);

    const weekReplayRes = await fetch(new URL('/api/v1/public/warmap/replay?league=hc&hours=168', base), {
        headers: { Accept: 'application/json' },
    });
    assert.equal(weekReplayRes.status, 200);
    const weekReplay = await weekReplayRes.json();
    assert.equal(weekReplay.hours, 168);
    assert.equal(weekReplay.events.length, expected168Events, 'hours=168 replay must stay complete');
    assert.equal(weekReplay.eventsTruncated, false);
    assert.equal(weekReplay.eventsSince, weekReplay.frames[0].sourceUpdatedAt);
    console.log(`PASS  hours=168 replay returned all ${weekReplay.events.length} events (eventsTruncated=false)`);

    const longReplayRes = await fetch(new URL('/api/v1/public/warmap/replay?league=hc&hours=1200', base), {
        headers: { Accept: 'application/json' },
    });
    assert.equal(longReplayRes.status, 200);
    const longReplay = await longReplayRes.json();
    assert.equal(longReplay.hours, 1200);
    assert.equal(longReplay.frameCount, 4);
    assert.equal(longReplay.frames[0].sourceUpdatedAt, oldestIso);
    assert.equal(longReplay.frames[3].sourceUpdatedAt, newestIso);
    assert.equal(longReplay.events.length, 500, 'Expected long replay event list capped at 500');
    assert.equal(longReplay.eventsTruncated, true);
    assert.equal(longReplay.eventsSince, longReplay.events.at(-1).occurred_at);
    console.log(`PASS  hours=1200 replay returned full 45-day span, 500 events, eventsSince=${longReplay.eventsSince}`);

    const windowRes = await fetch(new URL(`/api/v1/public/warmap/replay?league=hc&window=${oldestTs}&markers=1`, base), {
        headers: { Accept: 'application/json' },
    });
    assert.equal(windowRes.status, 200);
    const windowData = await windowRes.json();
    assert.equal(windowData.first, oldestTs);
    assert.equal(windowData.last, newestTs);
    assert.ok(windowData.frames.some(frame => frame.at === oldestTs), 'Window missing oldest frame');
    assert.ok(windowData.events.length >= 260, `Expected >= 260 in-window events, got ${windowData.events.length}`);
    assert.ok(
        windowData.events.some(event => event.to_account === 'EarlyFlip#0001' && event.event_type === 'flipped'),
        'Busy window dropped EarlyFlip#0001 from the start of the hour',
    );
    assert.equal(windowData.flipCount, dbFlipCount, 'Window flipCount must match true DB flip count');
    assert.ok(
        Array.isArray(windowData.flips) && windowData.flips.length > 0 && windowData.flips.length <= 240,
        `Expected bounded flip buckets (1..240), got ${windowData.flips?.length}`,
    );
    assert.ok(windowData.flips.every(Number.isInteger), 'Expected integer bucket timestamps in flips');
    assert.ok(windowData.flips[0] <= oldestTs + 86400, 'Flip buckets missing oldest part of range');
    assert.ok(windowData.flips.at(-1) >= newestTs - 86400, 'Flip buckets missing newest part of range');
    console.log(`PASS  window replay returned ${windowData.events.length} events (EarlyFlip#0001 kept), flipCount=${windowData.flipCount}, ${windowData.flips.length} buckets`);

    const expectedFlipLabel = `${dbFlipCount.toLocaleString('en-US')} flips`;
    const shotsDir = process.env.E2E_SHOTS;
    if (shotsDir) {
        fs.mkdirSync(shotsDir, { recursive: true });
    }
    const browser = await Browser.start(browserCommand(process.env.E2E_BROWSER));
    try {
        for (const viewport of [
            { width: 1280, height: 800, shot: 'warmap-timeline-1280.png' },
            { width: 390, height: 844, shot: 'warmap-timeline-390.png' },
        ]) {
            const tab = await browser.open(new URL(`/warmap?league=hc&t=${oldestIso}`, base).href, {
                width: viewport.width,
                height: viewport.height,
            });
            try {
                const ui = await tab.evaluate(`(async () => {
                    const deadline = performance.now() + 8000;
                    const frame = document.querySelector('#frame-time');
                    while (!frame.dateTime && performance.now() < deadline) await new Promise(requestAnimationFrame);
                    const scrub = document.querySelector('#scrub');
                    return {
                        dateTime: frame.dateTime,
                        min: Number(scrub.min),
                        max: Number(scrub.max),
                        play: document.querySelector('#play').innerText,
                        flips: document.querySelector('#flips').innerText,
                        ticks: document.querySelectorAll('#ticks i').length,
                    };
                })()`);
                assert.equal(ui.dateTime, oldestIso);
                assert.equal(ui.min, oldestTs);
                assert.equal(ui.max, newestTs);
                assert.ok(ui.max - ui.min >= 40 * 86400, 'Scrubber span is narrower than 40 days');
                assert.equal(ui.play, 'Play');
                assert.equal(ui.flips, expectedFlipLabel, `Expected #flips label "${expectedFlipLabel}", got "${ui.flips}"`);
                assert.equal(ui.ticks, windowData.flips.length, 'Expected #ticks count to match bucket count');
                assert.equal(await tab.overflow(viewport.width), 0, `Horizontal overflow at ${viewport.width}px`);
                assert.deepEqual(tab.problems, []);
                if (shotsDir) {
                    const png = await tab.screenshot({ fullPage: false });
                    fs.writeFileSync(path.join(shotsDir, viewport.shot), png);
                }
                console.log(`PASS  War Map timeline at ${viewport.width}x${viewport.height}: ${ui.flips}, ${ui.ticks} ticks, 0px overflow`);
            } finally {
                await tab.close();
            }
        }
    } finally {
        browser.stopNow();
    }

    const fresherIso = toIsoSeconds(now - 30 * 60_000);
    const freshCaptureDir = path.join(scratch, 'warmap-history-fresh-capture');
    await withCachedServer(600, async (cachedUrl, cachedEnv) => {
        for (const hours of [168, 1200]) {
            const res = await fetch(new URL(`/api/v1/public/warmap/replay?league=hc&hours=${hours}`, cachedUrl), {
                headers: { Accept: 'application/json' },
            });
            assert.equal(res.status, 200);
            const data = await res.json();
            assert.equal(data.frames.at(-1).sourceUpdatedAt, newestIso, `Expected pre-update hours=${hours} newest frame ${newestIso}`);
        }

        seedCaptures(freshCaptureDir, [fresherIso]);
        const importOut = execFileSync('php', ['artisan', 'wayofexile:import-castles', freshCaptureDir], {
            cwd: repo,
            encoding: 'utf8',
            env: cachedEnv,
        });
        assert.match(importOut, /Imported: 1,/);

        for (const hours of [168, 1200]) {
            const res = await fetch(new URL(`/api/v1/public/warmap/replay?league=hc&hours=${hours}`, cachedUrl), {
                headers: { Accept: 'application/json' },
            });
            assert.equal(res.status, 200);
            const data = await res.json();
            assert.equal(
                data.frames.at(-1).sourceUpdatedAt,
                fresherIso,
                `Expected cached hours=${hours} replay to invalidate after storing ${fresherIso}`,
            );
        }
        console.log(`PASS  cached hours=168 and hours=1200 replays invalidated immediately on newer snapshot (${fresherIso})`);
    });
}

run().catch((error) => {
    console.error(`warmap-history failed: ${error.stack ?? error.message}`);
    process.exit(1);
});
