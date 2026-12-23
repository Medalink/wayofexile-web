import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fit, lens } from '../resources/js/warmap/projection.js';
import { buildMap } from '../resources/js/warmap/model.js';
import { layout } from '../resources/js/warmap/scene.js';
import { Browser, browserCommand } from './cdp.mjs';

function watchWarMapFrames() {
    const gl = WebGL2RenderingContext.prototype;
    const ctx = CanvasRenderingContext2D.prototype;
    const uniforms = new Map(), view = {}, labels = [];
    const frames = window.warFrames = [];
    const pixel = new Uint8Array(4);
    const location = gl.getUniformLocation;
    gl.getUniformLocation = function (program, name) {
        const key = location.call(this, program, name);
        uniforms.set(key, name);
        return key;
    };
    for (const method of ['uniform1f', 'uniform4f']) {
        const send = gl[method];
        gl[method] = function (key, ...values) {
            view[uniforms.get(key)] = values;
            return send.call(this, key, ...values);
        };
    }
    let flags, castles, clear;
    const flagCapacity = 100, spriteStride = 11;
    const upload = gl.bufferSubData;
    gl.bufferSubData = function (target, offset, data, start, length) {
        if (this.canvas.id === 'territory' && data.length === flagCapacity * spriteStride && length) {
            castles ??= JSON.parse(document.querySelector('#warmap-data').textContent).castles;
            flags = {};
            for (let i = 0; i < length; i += spriteStride) {
                const width = data[i + 2];
                flags['#' + castles[i / spriteStride].index] = [data[i], data[i + 1] - width * .18, width / 2];
            }
        }
        return upload.apply(this, arguments);
    };
    const erase = ctx.clearRect, text = ctx.fillText;
    ctx.clearRect = function (x, y, w, h) {
        if (this.canvas.id === 'labels') {
            const { a, d } = this.getTransform();
            clear = [this.canvas.width - w * a, this.canvas.height - h * d];
            labels.length = 0;
        }
        return erase.apply(this, arguments);
    };
    ctx.fillText = function (name, x, y) {
        if (this.canvas.id === 'labels' && (name === 'Base Camp' || name.startsWith('#'))) {
            const point = this.getTransform().transformPoint({ x: name === 'Base Camp' ? x + 37 : x, y });
            labels.push([name, point.x / this.canvas.width, point.y / this.canvas.height]);
        }
        return text.apply(this, arguments);
    };
    function sample() {
        requestAnimationFrame(sample);
        if (!flags) return;
        const [x, y, zoom, perspective] = view.camera;
        const [w, h, sin, cos] = view.lens;
        const scale = zoom / (1 - y * cos * perspective);
        const camp = [w / 2 - x * scale, h / 2 + y * sin * view.stretch[0] * scale];
        const errors = labels.map(([name, px, py]) => {
            const distance = (cx, cy) => Math.hypot(px * w - cx, py * h - cy);
            if (name === 'Base Camp') return distance(...camp);
            const [cx, cy, r] = flags[name];
            return Math.min(distance(cx, cy - r * .77 - 13), distance(cx - r - 22, cy), distance(cx + r + 22, cy));
        });
        const density = document.querySelector('#labels').width / w;
        const playing = document.querySelector('#play').textContent === 'Pause';
        frames.push({ density, playing, camp, clear, names: labels.map(([name]) => name), error: Math.max(...errors) });
        flags = null;
        if (density === 2) {
            const slowFrameMs = 25;
            const until = performance.now() + slowFrameMs;
            const scene = document.querySelector('#territory').getContext('webgl2');
            scene.readPixels(0, 0, 1, 1, scene.RGBA, scene.UNSIGNED_BYTE, pixel);
            while (performance.now() < until) {}
        }
    }
    requestAnimationFrame(sample);
}

function parseArgs(argv) {
    const opts = {
        url: process.env.E2E_URL ?? '',
        refusedUrl: process.env.E2E_REFUSED_URL ?? '',
        shots: process.env.E2E_SHOTS ?? '',
        browser: process.env.E2E_BROWSER ?? '',
    };
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--url' && argv[i + 1]) {
            opts.url = argv[++i];
        } else if (argv[i] === '--refused-url' && argv[i + 1]) {
            opts.refusedUrl = argv[++i];
        } else if (argv[i] === '--shots' && argv[i + 1]) {
            opts.shots = argv[++i];
        } else if (argv[i] === '--browser' && argv[i + 1]) {
            opts.browser = argv[++i];
        }
    }
    if (!opts.url) {
        throw new Error('Usage: node e2e/run.mjs --url http://127.0.0.1:<port> [--refused-url <url>] [--shots <dir>] [--browser <path>]');
    }
    for (const candidate of [opts.url, opts.refusedUrl].filter(Boolean)) {
        const parsed = new URL(candidate);
        if (!['127.0.0.1', 'localhost'].includes(parsed.hostname)) {
            throw new Error(`Refusing non-local E2E URL: ${candidate}`);
        }
    }
    opts.url = opts.url.replace(/\/$/, '');
    opts.refusedUrl = opts.refusedUrl.replace(/\/$/, '');
    return opts;
}

class CookieJar {
    #cookies = new Map();

    ingest(response) {
        const headers = typeof response.headers.getSetCookie === 'function'
            ? response.headers.getSetCookie()
            : [];
        for (const raw of headers) {
            const pair = raw.split(';')[0];
            const eq = pair.indexOf('=');
            if (eq > 0) {
                this.#cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
            }
        }
    }

    header() {
        return [...this.#cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    }
}

async function apiReq(base, route, { method = 'GET', headers = {}, body } = {}) {
    const res = await fetch(base + route, {
        method,
        redirect: 'manual',
        headers: {
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
            ...headers,
        },
        ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    const json = text ? JSON.parse(text) : null;
    return { status: res.status, headers: res.headers, json, text };
}

function samplePayload(groups, overrides = {}) {
    const enabled = new Set(groups);
    const payload = {
        schemaVersion: 1,
        appVersion: '0.1.0',
        groups,
        character: {
            name: overrides.name ?? 'Ashbreaker',
            class: overrides.class ?? 'Titan',
            level: overrides.level ?? 84,
            patch: '0.5.5h',
            areaId: overrides.areaId ?? 'MapRustbowl',
            areaName: overrides.areaName ?? 'Rustbowl',
        },
    };
    if (enabled.has('sessions')) {
        payload.sessions = { sessionSecs: 5420, loadSecs: 41.5 };
    }
    if (enabled.has('areas')) {
        payload.areas = {
            visitedAreas: ['G1_1', 'G1_2', 'MapRustbowl', 'MapSavannah'],
            mapRuns: overrides.mapRuns ?? [
                {
                    areaId: 'MapRustbowl',
                    areaName: 'Rustbowl',
                    areaLevel: 79,
                    tier: 15,
                    startedTs: '19:10:00',
                    secs: 184,
                    deaths: 0,
                    portals: 1,
                    active: true,
                },
                {
                    areaId: 'MapSavannah',
                    areaName: 'Savannah',
                    areaLevel: 78,
                    tier: 14,
                    startedTs: '19:03:10',
                    secs: 212,
                    deaths: 1,
                    portals: 2,
                    active: false,
                },
            ],
            mapsCompleted: overrides.mapsCompleted ?? 14,
            mapAvgSecs: 198,
        };
    }
    if (enabled.has('levels')) {
        payload.levels = {
            levelTimes: [
                { level: 82, secs: 2140, deaths: 0, done: true },
                { level: 83, secs: 2490, deaths: 1, done: true },
                { level: 84, secs: 790, deaths: 0, done: false },
            ],
            xpPerHour: 18500000,
        };
    }
    if (enabled.has('deaths')) {
        payload.deaths = { deaths: 3 };
    }
    if (enabled.has('rewards')) {
        payload.rewards = {
            rewardsEarned: ['+10% Cold Resistance', '+2 Weapon Set Passive Skill Points'],
            campaignBonuses: [
                {
                    stopId: 'G1_2',
                    group: 'Act 1',
                    areaName: 'Clearfell',
                    level: 2,
                    reward: '+10% Cold Resistance',
                    boss: 'Beira of the Rotten Pack',
                    status: 'earned',
                    autoDetected: true,
                },
                {
                    stopId: 'G1_12',
                    group: 'Act 1',
                    areaName: 'Freythorn',
                    level: 11,
                    reward: '+30 Maximum Spirit',
                    boss: 'The King in the Mists',
                    status: 'missed',
                    autoDetected: false,
                },
                {
                    stopId: 'G3_9',
                    group: 'Act 3',
                    areaName: 'Venom Crypts',
                    level: 36,
                    reward: 'Venom Draught Permanent Choice',
                    boss: null,
                    status: 'upcoming',
                    autoDetected: false,
                },
            ],
        };
    }
    if (enabled.has('builds')) {
        payload.build = {
            name: overrides.buildName ?? 'Stampede Aftershock Titan',
            author: 'ExileCrafter',
            format: 'pob2',
            ascendancy: overrides.class ?? 'Titan',
            sourceUrl: overrides.sourceUrl !== undefined ? overrides.sourceUrl : 'https://pobb.in/demo1234',
            skillCount: 11,
            itemCount: 13,
            passiveCount: 108,
        };
    }
    return payload;
}

async function run() {
    const opts = parseArgs(process.argv.slice(2));
    const base = opts.url;
    let passed = 0;
    const check = async (name, fn) => {
        const start = performance.now();
        await fn();
        passed++;
        console.log(`PASS  ${String(Math.round(performance.now() - start)).padStart(5)}ms  ${name}`);
    };

    let installId = '';
    let token = '';
    let secondInstallId = '';
    let secondToken = '';
    let slug = '';
    let siblingSlug = '';
    let campaignSlug = '';
    let noAreasSlug = '';
    let longSlug = '';
    let thirdHeaders = {};
    let linkCode = '';
    const LONG_NAME = 'Hollowsong'.repeat(8);

    await check('health endpoints answer 200', async () => {
        const up = await fetch(base + '/up');
        assert.equal(up.status, 200);
        const health = await apiReq(base, '/api/v1/health');
        assert.equal(health.status, 200);
        assert.equal(health.json.ok, true);
        assert.equal(health.json.app, 'wayofexile-web');
    });

    await check('War Map serves the league standings and public castle graph', async () => {
        const page = await fetch(base + '/warmap');
        assert.equal(page.status, 200);
        const html = await page.text();
        const api = await apiReq(base, '/api/v1/public/warmap');
        assert.equal(api.status, 200);
        assert.equal(api.json.league.slug, 'sc');
        assert.equal(api.json.castles.length, api.json.meta.castleCount);
        assert.deepEqual(Object.keys(api.json.stats.factions).sort(), ['Ezomyte', 'Karui', 'Maraketh']);
        for (const faction of Object.keys(api.json.stats.factions)) assert.ok(html.includes(faction));
    });

    await check('War Map replay returns chronological castle frames and events', async () => {
        const { status, json } = await apiReq(base, '/api/v1/public/warmap/replay?league=sc');
        assert.equal(status, 200);
        assert.equal(json.league.slug, 'sc');
        assert.equal(json.hours, 24);
        assert.ok(Array.isArray(json.events));
        assert.ok(Array.isArray(json.frames));
        assert.equal(json.frameCount, json.frames.length);
        assert.ok(json.frameCount <= 96);
        let previous = 0;
        for (const frame of json.frames) {
            const at = Date.parse(frame.sourceUpdatedAt);
            assert.ok(at > previous);
            previous = at;
            assert.equal(frame.castles.length, frame.castleCount);
            assert.equal(Object.values(frame.counts).reduce((a, b) => a + b, 0), frame.castleCount);
            for (const key of ['totalCommanders', 'underAttackCount', 'bloodmoonCount']) assert.ok(Number.isInteger(frame[key]));
        }
    });

    await check('home shows the sample stage and one sample pin before any character syncs', async () => {
        const html = await (await fetch(base + '/')).text();
        assert.ok(html.includes('>Sample<') && html.includes('Sample data'), 'empty site did not mark the stage as a sample');
        assert.equal(html.split('class="pin"').length - 1, 1, 'empty site did not show exactly one sample pin');
        assert.ok(html.includes('No characters have synced yet'));
    });

    await check('install registration works without Accept header and issues installId + token', async () => {
        const res = await apiReq(base, '/api/v1/installs', {
            method: 'POST',
            body: { appVersion: '0.1.0', platform: 'windows' },
        });
        assert.equal(res.status, 201);
        assert.match(res.json.installId, /^wox_[0-9a-f]{24}$/);
        assert.match(res.json.token, /^[0-9a-f]{64}$/);
        installId = res.json.installId;
        token = res.json.token;

        const second = await apiReq(base, '/api/v1/installs', {
            method: 'POST',
            body: { appVersion: '0.1.0', platform: 'windows' },
        });
        assert.equal(second.status, 201);
        secondInstallId = second.json.installId;
        secondToken = second.json.token;
    });

    const authHeaders = () => ({
        Authorization: `Bearer ${token}`,
        'x-install-id': installId,
    });
    const secondAuthHeaders = () => ({
        Authorization: `Bearer ${secondToken}`,
        'x-install-id': secondInstallId,
    });

    await check('authenticated endpoints reject missing or wrong credentials with JSON 401', async () => {
        const missing = await apiReq(base, '/api/v1/installs/me');
        assert.equal(missing.status, 401);
        assert.equal(missing.json.error, 'unauthorized');
        const wrongToken = await apiReq(base, '/api/v1/installs/me', {
            headers: { Authorization: 'Bearer wrong', 'x-install-id': installId },
        });
        assert.equal(wrongToken.status, 401);
        const wrongId = await apiReq(base, '/api/v1/installs/me', {
            headers: { Authorization: `Bearer ${token}`, 'x-install-id': 'wox_000000000000000000000000' },
        });
        assert.equal(wrongId.status, 401);
    });

    await check('GET /api/v1/installs/me starts unlinked', async () => {
        const res = await apiReq(base, '/api/v1/installs/me', { headers: authHeaders() });
        assert.equal(res.status, 200);
        assert.deepEqual(res.json, { linked: false, accountName: null });
    });

    await check('POST /api/v1/upload/sync stores two characters on one install and sanitizes unsafe sourceUrl', async () => {
        const allGroups = ['sessions', 'areas', 'levels', 'deaths', 'rewards', 'builds'];
        const first = await apiReq(base, '/api/v1/upload/sync', {
            method: 'POST',
            headers: authHeaders(),
            body: samplePayload(allGroups),
        });
        assert.equal(first.status, 200);
        assert.equal(first.json.ok, true);
        assert.equal(first.json.linked, false);
        assert.deepEqual(first.json.refused, []);
        assert.equal(first.json.characterSlug, 'ashbreaker');
        slug = first.json.characterSlug;

        const sibling = await apiReq(base, '/api/v1/upload/sync', {
            method: 'POST',
            headers: authHeaders(),
            body: samplePayload(allGroups, {
                name: 'Stormweaver',
                class: 'Stormweaver',
                level: 72,
                areaId: 'MapOasis',
                areaName: 'Oasis',
                mapsCompleted: 4,
                buildName: 'Spark Archmage',
                sourceUrl: 'javascript:alert(1)',
            }),
        });
        assert.equal(sibling.status, 200);
        siblingSlug = sibling.json.characterSlug;
        const siblingDetail = await apiReq(base, `/api/v1/public/characters/${siblingSlug}`);
        assert.equal(siblingDetail.status, 200);
        assert.equal(siblingDetail.json.character.build.sourceUrl, null);
    });

    await check('public JSON API serves characters, map runs, campaign bonuses, and build', async () => {
        const list = await apiReq(base, '/api/v1/public/characters');
        assert.equal(list.status, 200);
        assert.equal(list.json.meta.totalCharacters, 2);
        assert.equal(list.json.meta.totalMapsCompleted, 18);

        const detail = await apiReq(base, `/api/v1/public/characters/${slug}`);
        assert.equal(detail.status, 200);
        assert.equal(detail.json.character.name, 'Ashbreaker');
        assert.equal(detail.json.character.areas.mapRuns.length, 2);
        assert.equal(detail.json.character.rewards.campaignBonuses.length, 3);
        assert.equal(detail.json.character.build.name, 'Stampede Aftershock Titan');

        const missing = await apiReq(base, '/api/v1/public/characters/does-not-exist');
        assert.equal(missing.status, 404);
        assert.equal(missing.json.error, 'not_found');
    });

    await check('validation refuses bad schemaVersion, unknown group, scalar row, and >512KB body with 422/413 JSON', async () => {
        const badSchema = await apiReq(base, '/api/v1/upload/sync', {
            method: 'POST',
            headers: authHeaders(),
            body: { ...samplePayload(['sessions']), schemaVersion: 99 },
        });
        assert.equal(badSchema.status, 422);

        const badGroup = await apiReq(base, '/api/v1/upload/sync', {
            method: 'POST',
            headers: authHeaders(),
            body: { ...samplePayload(['sessions']), groups: ['sessions', 'chatlogs'] },
        });
        assert.equal(badGroup.status, 422);

        const badRow = samplePayload(['areas']);
        badRow.areas.mapRuns = ['not-an-object'];
        const scalarRow = await apiReq(base, '/api/v1/upload/sync', {
            method: 'POST',
            headers: authHeaders(),
            body: badRow,
        });
        assert.equal(scalarRow.status, 422);

        const oversized = JSON.stringify({
            ...samplePayload(['areas']),
            areas: {
                visitedAreas: ['A'.repeat(530000)],
                mapRuns: [],
                mapsCompleted: 0,
                mapAvgSecs: null,
            },
        });
        const tooBig = await apiReq(base, '/api/v1/upload/sync', {
            method: 'POST',
            headers: authHeaders(),
            body: oversized,
        });
        assert.equal(tooBig.status, 413);
    });

    await check('link-code rate limit keys per-install after auth (429 on 4th for install 1, 201 for install 2)', async () => {
        for (let i = 0; i < 3; i++) {
            const issued = await apiReq(base, '/api/v1/installs/link-code', {
                method: 'POST',
                headers: authHeaders(),
                body: {},
            });
            assert.equal(issued.status, 201);
            assert.match(issued.json.code, /^WOX-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
            linkCode = issued.json.code;
        }
        const limited = await apiReq(base, '/api/v1/installs/link-code', {
            method: 'POST',
            headers: authHeaders(),
            body: {},
        });
        assert.equal(limited.status, 429);

        const otherInstall = await apiReq(base, '/api/v1/installs/link-code', {
            method: 'POST',
            headers: secondAuthHeaders(),
            body: {},
        });
        assert.equal(otherInstall.status, 201);
    });

    await check('single-use web redemption links the install and rejects replay', async () => {
        const jar = new CookieJar();
        const formGet = await fetch(base + '/link');
        assert.equal(formGet.status, 200);
        jar.ingest(formGet);
        const html = await formGet.text();
        const tokenMatch = /name="_token"\s+value="([^"]+)"/.exec(html);
        assert.ok(tokenMatch, 'CSRF token missing on /link');

        const submit = async () => {
            const res = await fetch(base + '/link', {
                method: 'POST',
                redirect: 'manual',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    Cookie: jar.header(),
                },
                body: new URLSearchParams({
                    _token: tokenMatch[1],
                    code: linkCode,
                    account_name: 'ExileRunner#4201',
                }),
            });
            jar.ingest(res);
            return res;
        };

        const first = await submit();
        assert.equal(first.status, 302);
        const afterFirst = await fetch(base + '/link', { headers: { Cookie: jar.header() } });
        assert.match(await afterFirst.text(), /ExileRunner#4201/);

        const me = await apiReq(base, '/api/v1/installs/me', { headers: authHeaders() });
        assert.equal(me.status, 200);
        assert.deepEqual(me.json, { linked: true, accountName: 'ExileRunner#4201' });

        const replay = await submit();
        assert.equal(replay.status, 302);
        const afterReplay = await fetch(base + '/link', { headers: { Cookie: jar.header() } });
        assert.match(await afterReplay.text(), /already been used/);
    });

    await check('seeds campaign-area, no-areas, and long-name characters on two more installs, then refreshes Ashbreaker', async () => {
        const sync = async (headers, groups, overrides) => {
            const res = await apiReq(base, '/api/v1/upload/sync', { method: 'POST', headers, body: samplePayload(groups, overrides) });
            assert.equal(res.status, 200);
            assert.equal(res.json.ok, true);
            return res.json.characterSlug;
        };
        const third = await apiReq(base, '/api/v1/installs', { method: 'POST', body: { appVersion: '0.1.0', platform: 'windows' } });
        assert.equal(third.status, 201);
        thirdHeaders = { Authorization: `Bearer ${third.json.token}`, 'x-install-id': third.json.installId };
        const campaignGroups = ['sessions', 'areas', 'levels', 'deaths', 'rewards'];
        campaignSlug = await sync(secondAuthHeaders(), campaignGroups, {
            name: 'Mistwalker', class: 'Deadeye', level: 47, areaId: 'G4_1_1', areaName: 'Isle of Kin', mapsCompleted: 0, mapRuns: [],
        });
        longSlug = await sync(secondAuthHeaders(), campaignGroups, {
            name: LONG_NAME, class: 'Lich', level: 22, areaId: 'G2_404', areaName: 'Unlisted Caravan Road', mapsCompleted: 0, mapRuns: [],
        });
        noAreasSlug = await sync(thirdHeaders, ['sessions', 'levels', 'rewards'], { name: 'Quietus', class: 'Invoker', level: 63 });
        await sync(authHeaders(), ['sessions', 'areas', 'levels', 'deaths', 'rewards', 'builds'], {});
    });

    const settleArt = (tab) => tab.evaluate(`Promise.all([...document.querySelectorAll('[style*="background-image"]')].map((el) => {
        const match = /url\\(["']?([^"')]+)["']?\\)/.exec(el.style.backgroundImage);
        return match ? new Promise((resolve) => {
            const image = new Image();
            image.onload = image.onerror = () => resolve(true);
            image.src = match[1];
        }) : null;
    })).then(() => true)`);

    async function selectCastles(tab, map, width, tilted, font, sample = '') {
        const label = `${width}px ${font} ${tilted ? '3D' : '2D'} ${sample}`;
        const { rect, top, bottom } = await tab.evaluate(`(async () => {
            const button = document.querySelector('#perspective');
            if (button.getAttribute('aria-pressed') !== '${tilted}') button.click();
            await document.fonts.ready;
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
            if (button.getAttribute('aria-pressed') !== '${tilted}') throw Error('War Map view did not switch');
            const stage = document.querySelector('.war-stage');
            stage.scrollIntoView({ block: 'center', behavior: 'instant' });
            await new Promise(requestAnimationFrame);
            const rect = stage.getBoundingClientRect();
            const summary = document.querySelector('#tactical-summary');
            const footer = document.querySelector('.war-footer');
            return {
                rect: rect.toJSON(),
                top: summary.hidden ? 0 : summary.getBoundingClientRect().bottom - rect.top,
                bottom: rect.bottom - footer.getBoundingClientRect().top,
            };
        })()`);
        assert.ok((sample === 'off' ? top === 0 : top > 0) && bottom > 0, `${label} missing map controls`);
        const view = { w: Math.round(rect.width), h: Math.round(rect.height), top, bottom, flagBias: 0 };
        lens(view, tilted);
        const filtered = sample === 'Ezomyte' ? map.castles.filter(c => c.faction === sample) : null;
        Object.assign(view, fit(view, filtered));
        const visible = new Set(filtered ?? map.castles);
        const sites = [];
        layout({ map, sites, visible, reducedMotion: true }, view);
        const targets = sites.filter(s => visible.has(s.castle)).flatMap(s => [
            { index: s.castle.index, x: rect.x + s.x, y: rect.y + s.y, r: Math.max(12, s.d * .55) },
            { index: s.castle.index, x: rect.x + s.cx, y: rect.y + s.cy, r: Math.max(10, s.r), flag: true },
        ]);
        assert.ok(targets.length, label);
        const covered = await tab.evaluate(`(() => {
            const stage = document.querySelector('.war-stage');
            const boxes = [...document.querySelectorAll('#leaders, .war-key, .war-total, #map-status, .war-controls, #timeline')]
                .filter(el => el.offsetWidth).map(el => el.getBoundingClientRect());
            return ${JSON.stringify(targets)}.filter(({ x, y, r }) => document.elementFromPoint(x, y) !== stage ||
                boxes.some(b => Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom)) <= r));
        })()`);
        assert.deepEqual(covered, [], `${label} covered castles: ${covered.map(p => '#' + p.index).join(', ')}`);
        const bases = targets.filter(p => !p.flag);
        for (const { index, x, y } of sample ? [bases[0], targets.at(-1)] : bases) {
            for (const type of ['mousePressed', 'mouseReleased']) {
                await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
            }
            const pin = await tab.evaluate("document.querySelector('#inspect [data-pin]')?.dataset.pin");
            assert.equal(pin, String(index), `${label} castle #${index}`);
        }
    }

    const inspectWarmap = async (tab, width) => {
        const data = await tab.evaluate(`(async () => {
            const stage = document.querySelector('.war-stage');
            const toggle = document.querySelector('#perspective');
            const deadline = performance.now() + 10000;
            if (!document.querySelector('#timeline').hidden) document.querySelector('#live').click();
            const tactics = document.querySelector('#tactics');
            const ranks = () => document.querySelectorAll('.ranks [data-castle]').length;
            const initial = ranks();
            if (tactics.getAttribute('aria-pressed') !== 'true' || !initial) throw Error('Missing castle rankings');
            tactics.click();
            if (ranks() || tactics.getAttribute('aria-pressed') !== 'false') throw Error('Tactics did not clear');
            tactics.click();
            if (ranks() !== initial || tactics.getAttribute('aria-pressed') !== 'true') throw Error('Tactics did not return');
            const panel = document.querySelector('#intel');
            const collapse = document.querySelector('#collapse');
            if (!collapse.offsetWidth || panel.hidden !== (innerWidth > 960)) throw Error('Incorrect panel default');
            if (panel.hidden) collapse.click();
            const hotspot = JSON.parse(document.querySelector('#warmap-data').textContent).stats.hotspots[0];
            if (document.querySelector('#inspect [data-pin]')?.dataset.pin !== String(hotspot.index)) throw Error('Missing hotspot');
            while (toggle.disabled && performance.now() < deadline) {
                await new Promise(requestAnimationFrame);
            }
            stage.scrollIntoView({ block: 'center' });
            await new Promise(requestAnimationFrame);
            return {
                webgl: !toggle.disabled,
                snapshot: JSON.parse(document.querySelector('#warmap-data').textContent),
            };
        })()`);
        assert.ok(data.webgl, `${width}px War Map did not enable 3D`);
        const map = buildMap(data.snapshot);
        assert.ok(map.castles.length, 'No castles to select. Run php artisan wayofexile:import-castles e2e/castles');
        for (const tilted of [true, false]) await selectCastles(tab, map, width, tilted, 'normal');
        if (width === 1280 || width === 390) {
            await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
            const sample = async name => {
                for (const tilted of [true, false]) await selectCastles(tab, map, width, tilted, 'normal', name);
            };
            await tab.evaluate("document.querySelector('#tactics').click()");
            await sample('off');
            await tab.evaluate("document.querySelector('#tactics').click()");
            for (const open of [false, true]) {
                await tab.evaluate("document.querySelector('#leaders').open = " + open);
                await sample(open ? 'open' : 'collapsed');
            }
            await tab.evaluate("document.querySelector('[data-filter=Ezomyte]').click(); document.querySelector('#fit').click()");
            await sample('Ezomyte');
            await tab.evaluate(`(async () => {
                document.querySelector('[data-filter=Ezomyte]').click();
                document.querySelector('#fit').click();
                document.querySelector('#replay').click();
                const deadline = performance.now() + 8000;
                while (document.querySelector('#replay-controls').hidden && performance.now() < deadline) {
                    await new Promise(requestAnimationFrame);
                }
                if (document.querySelector('#replay-controls').hidden) throw Error('Replay did not open');
            })()`);
            await sample('replay');
            await tab.evaluate(`(async () => {
                document.querySelector('#live').click();
                document.querySelector('#leaders').open = ${width > 720};
                await new Promise(requestAnimationFrame);
                await new Promise(requestAnimationFrame);
            })()`);
            await tab.send('Emulation.setEmulatedMedia', { features: [] });
        }
        await tab.evaluate(`(() => {
            const style = document.createElement('style');
            style.id = 'wide-font';
            style.textContent = '* { font-family: monospace !important; letter-spacing: 1px !important; }';
            document.head.append(style);
        })()`);
        for (const tilted of [true, false]) await selectCastles(tab, map, width, tilted, 'wide');
        await tab.evaluate("document.querySelector('#wide-font').remove()");
        const result = await tab.evaluate(`(async () => {
            const stage = document.querySelector('.war-stage');
            const deadline = performance.now() + 8000;
            while ((!stage.clientWidth || !document.querySelector('#map-status').textContent) && performance.now() < deadline) {
                await new Promise(resolve => setTimeout(resolve, 50));
            }
            await new Promise(requestAnimationFrame);
            const canvases = [...stage.querySelectorAll('canvas:not([hidden])')];
            const tabs = [...document.querySelectorAll('.war-tabs [role=tab]')];
            const labels = [];
            for (const tab of tabs) {
                tab.click();
                const panel = document.getElementById(tab.getAttribute('aria-controls'));
                if (panel.offsetWidth && panel.innerText.trim() && tab.getAttribute('aria-selected') === 'true') labels.push(tab.innerText);
            }
            document.querySelector('#attack-tab').click();
            document.querySelector('[data-faction=Ezomyte]').click();
            document.querySelector('#replay').click();
            const message = document.querySelector('#replay-message');
            while (!message.hidden && message.textContent === 'Loading snapshots…' && performance.now() < deadline) {
                await new Promise(resolve => setTimeout(resolve, 50));
            }
            const replay = !document.querySelector('#replay-controls').hidden || document.querySelector('#timeline').hidden;
            const minText = Math.min(...[...document.querySelectorAll('.war *')].filter(el =>
                el.offsetWidth && el.innerText?.trim()).map(el => parseFloat(getComputedStyle(el).fontSize)));
            const overflow = document.documentElement.scrollWidth - innerWidth;
            document.querySelector('#live').click();
            while (canvases.some(c => c.height < stage.clientHeight) && performance.now() < deadline) {
                await new Promise(requestAnimationFrame);
            }
            const bonus = document.querySelector('#targets').innerText.includes('rarity');
            if (JSON.parse(localStorage.getItem('warmap-prefs'))?.faction !== 'Ezomyte') throw Error('Faction not saved');
            document.querySelector('[data-faction=""]').click();
            document.querySelector('#inspect-tab').click();
            if (!document.querySelector('#inspect [data-pin]:enabled') ||
                !document.querySelector('.war-finder [data-copy=owner]') ||
                !document.querySelector('.war-finder [data-copy=directions]')) throw Error('Missing neutral castle actions');
            return {
                labels, bonus, replay, minText, overflow,
                rendered: canvases.filter(c => c.width >= stage.clientWidth && c.height >= stage.clientHeight && c.offsetWidth > 0).length,
            };
        })()`);
        assert.deepEqual(result.labels, ['Inspector', 'Attack Plan', 'War Feed']);
        assert.equal(result.rendered, 2);
        assert.equal(result.bonus, true);
        assert.equal(result.replay, true);
        assert.ok(result.minText >= 14);
        assert.ok(result.overflow <= 0);
        assert.equal(await tab.overflow(width), 0);
    };

    const inspectHome = async (tab, width) => {
        const home = await tab.evaluate(`(() => {
            const cards = [...document.querySelectorAll('.cards .card')].map((card) => {
                const art = card.querySelector('.card-art');
                return {
                    name: card.querySelector('.card-id b').textContent.trim(),
                    noart: art.hasAttribute('data-noart'),
                    art: getComputedStyle(art).backgroundImage,
                    where: card.querySelector('.where')?.textContent ?? '',
                    earned: card.querySelectorAll('.pips i[data-s="earned"]').length,
                    missed: card.querySelectorAll('.pips i[data-s="missed"]').length,
                    pips: card.querySelectorAll('.pips i').length,
                };
            });
            const track = document.querySelector('.path').getBoundingClientRect();
            const pins = [...document.querySelectorAll('.path .pin')].map((pin) => {
                const label = pin.querySelector('a');
                const box = label.getBoundingClientRect();
                return { name: label.textContent, shown: label.offsetParent !== null, left: box.left, right: box.right, top: box.top, bottom: box.bottom, flip: pin.hasAttribute('data-flip') };
            });
            return {
                cards, pins, trackLeft: track.left, trackRight: track.right,
                stage: document.querySelector('.stage .stage-top').textContent,
                stageNumeral: document.querySelector('.stage .numeral').textContent,
                tierPips: document.querySelectorAll('.stage .pips i').length,
                tape: document.querySelector('.stage .tape').textContent,
                sampleChip: !!document.querySelector('.stage .chip'),
                stageArt: getComputedStyle(document.querySelector('.stage')).backgroundImage,
            };
        })()`);
        assert.equal(home.pins.length, 5, `home has ${home.pins.length} path pins, expected one per character`);
        assert.equal(home.cards.length, 5);
        assert.ok(home.stage.includes('Ashbreaker'), 'stage did not feature the most recently synced character');
        assert.equal(home.stageNumeral, '84');
        assert.equal(home.tierPips, 16);
        assert.equal(home.sampleChip, false, 'real stage showed the Sample chip');
        assert.ok(home.tape.includes('Latest sync snapshot'));
        assert.ok(home.stageArt.includes('atlasloadingscreen'));
        const byName = Object.fromEntries(home.cards.map((card) => [card.name, card]));
        assert.equal(home.cards.filter((card) => card.noart).length, 1, 'expected exactly one striped no-art card');
        assert.equal(byName.Quietus.noart, true);
        assert.ok(byName.Quietus.where.includes('Area not shared'));
        assert.ok(byName.Ashbreaker.art.includes('atlasloadingscreen'), 'Map area did not resolve to the atlas image');
        assert.ok(byName.Mistwalker.art.includes('act4trade'), 'table lookup did not resolve G4_1_1 to act4trade');
        assert.ok(byName[LONG_NAME].art.includes('caravanlandscape'), 'unlisted area at level 22 did not fall back to the Act 2 art');
        assert.equal(byName.Ashbreaker.pips, 3);
        assert.equal(byName.Ashbreaker.earned, 1);
        assert.equal(byName.Ashbreaker.missed, 1);
        if (width < 900) {
            assert.ok(home.pins.every((pin) => !pin.shown), 'narrow path kept the name flags');
            return;
        }
        const shown = home.pins.filter((pin) => pin.shown);
        assert.equal(shown.length, 5);
        for (const pin of shown) {
            assert.ok(pin.left >= home.trackLeft - 1 && pin.right <= home.trackRight + 1, `pin label ${pin.name} leaves the path`);
        }
        for (let a = 0; a < shown.length; a++) {
            for (let b = a + 1; b < shown.length; b++) {
                const apart = shown[a].right <= shown[b].left || shown[b].right <= shown[a].left || shown[a].bottom <= shown[b].top || shown[b].bottom <= shown[a].top;
                assert.ok(apart, `pin labels ${shown[a].name} and ${shown[b].name} overlap`);
            }
        }
        assert.equal(shown.find((pin) => pin.name.startsWith('Ashbreaker')).flip, true);
    };

    const inspectCharacter = async (tab) => {
        const page = await tab.evaluate(`(() => {
            const count = (selector) => document.querySelectorAll(selector).length;
            return {
                earned: count('.bn[data-state="earned"]'), missed: count('.bn[data-state="missed"]'), upcoming: count('.bn[data-state="upcoming"]'),
                acts: count('.bn-act'), runs: count('.run'), active: count('.run[data-active]'), splits: count('.split'), now: count('.split[data-now]'),
                nowLevel: document.querySelector('.split[data-now] b')?.textContent,
                deathNotes: [...document.querySelectorAll('.split em')].map((em) => em.textContent).filter(Boolean),
                figures: count('.cx-stage .fig'), pins: count('.path .pin'), build: document.querySelector('.build-name')?.textContent,
                numeral: document.querySelector('.cx-stage .numeral').textContent,
                art: getComputedStyle(document.querySelector('.cx-stage')).backgroundImage,
                tier: document.querySelector('.run .tier')?.textContent,
                barWidths: [...document.querySelectorAll('.run-bar i')].map((bar) => Math.round(bar.getBoundingClientRect().width)),
                runsRole: document.querySelector('.runs').getAttribute('role'),
                runsHidden: document.querySelector('.runs').parentElement.scrollWidth - document.querySelector('.runs').parentElement.clientWidth,
                runCells: [...document.querySelectorAll('.run')].map((row) => row.querySelectorAll('[role="cell"]').length),
                runHeaders: document.querySelectorAll('.run-head [role="columnheader"]').length,
            };
        })()`);
        assert.equal(page.runsRole, 'table');
        assert.ok(page.runsHidden <= 1, `map runs hide ${page.runsHidden}px behind a sideways scroll`);
        assert.deepEqual(page.runCells, [page.runHeaders, page.runHeaders], 'map run rows and headers disagree on column count');
        assert.deepEqual([page.earned, page.missed, page.upcoming], [1, 1, 1], 'bonus tiles missing a state');
        assert.equal(page.acts, 2);
        assert.equal(page.runs, 2);
        assert.equal(page.active, 1);
        assert.equal(page.splits, 3);
        assert.equal(page.now, 1);
        assert.equal(page.nowLevel, '84');
        assert.deepEqual(page.deathNotes, ['1 death']);
        assert.equal(page.figures, 6);
        assert.equal(page.pins, 1);
        assert.equal(page.build, 'Stampede Aftershock Titan');
        assert.equal(page.numeral, '84');
        assert.ok(page.art.includes('atlasloadingscreen'));
        assert.equal(page.tier, 'T15');
        assert.ok(page.barWidths[0] > 0 && page.barWidths[0] < page.barWidths[1], 'clear-time bars are not relative to the longest run');
    };

    const inspectNoAreas = async (tab) => {
        const page = await tab.evaluate(`({ runs: document.querySelectorAll('.runs, #maps').length, text: document.body.innerText })`);
        assert.equal(page.runs, 0, 'character without the areas group rendered map runs');
        assert.ok(!page.text.includes('Waystone maps'), 'character without the areas group rendered the map figure');
        assert.ok(page.text.includes('Permanent campaign bonuses'));
    };

    const inspectLong = async (tab) => {
        const page = await tab.evaluate(`(() => {
            const name = document.querySelector('.cx-name');
            const box = name.getBoundingClientRect();
            return { text: name.textContent, right: box.right, view: document.documentElement.clientWidth, scroll: name.scrollWidth - name.clientWidth };
        })()`);
        assert.equal(page.text, LONG_NAME);
        assert.ok(page.right <= page.view && page.scroll <= 1, 'long character name is clipped');
    };

    await check('War Map labels follow the scene through a slow intro and an eased strength list toggle', async () => {
        const browser = await Browser.start(browserCommand(opts.browser));
        try {
            const tab = await browser.open('about:blank');
            await tab.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
            await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + watchWarMapFrames + ')()' });
            await tab.navigate(base + '/warmap');
            const start = performance.now();
            while (performance.now() - start < 20000) {
                if (await tab.evaluate('new Promise(requestAnimationFrame).then(() => warFrames.at(-1)?.density < 2)')) break;
            }
            const elapsed = Math.round(performance.now() - start);
            const { frames, toggle } = await tab.evaluate(`(async () => {
                const toggle = warFrames.length, start = performance.now();
                document.querySelector('#leaders').open = false;
                while (performance.now() - start < 5000) {
                    await new Promise(requestAnimationFrame);
                    if (warFrames.length >= toggle + 5 && performance.now() - start >= 750) break;
                }
                return { frames: warFrames, toggle };
            })()`);
            assert.deepEqual(tab.problems, []);
            assert.equal(frames[0]?.density, 2);
            const intro = frames.slice(0, toggle);
            assert.ok(intro.some(frame => frame.playing), 'Intro never played');
            const densities = [...new Set(intro.map(frame => frame.density))].join(',');
            assert.ok(frames[toggle - 1].density < 2,
                `Slow intro never reduced pixel density (${toggle} frames, ${elapsed}ms, densities ${densities})`);
            assert.ok(frames.length >= toggle + 5, 'Missing strength list frames');
            assert.ok(new Set(frames.slice(toggle - 1).map(f => f.camp[1])).size > 2, 'Fit did not ease');
            for (const [i, frame] of frames.entries()) {
                const detail = 'War Map frame ' + i + ' ' + JSON.stringify(frame);
                assert.ok(frame.error <= 1.5, detail);
                assert.ok(frame.clear.every(uncovered => uncovered <= .5), detail);
                assert.ok(frame.names.includes('Base Camp') && frame.names.length > 1, detail);
                assert.equal(new Set(frame.names).size, frame.names.length, detail);
            }
            await tab.close();
        } finally {
            browser.stopNow();
        }
    });

    await check('War Map opens a paused UTC link, tracks a drag and clears time on Back to Live', async () => {
        const { status, json: replay } = await apiReq(base, '/api/v1/public/warmap/replay?league=sc&window=0');
        assert.equal(status, 200);
        assert.ok(replay.first !== null && replay.last > replay.first,
            'War Map needs at least two Softcore snapshots. Run php artisan wayofexile:import-castles e2e/castles');
        const browser = await Browser.start(browserCommand(opts.browser));
        try {
            const at = Math.floor((replay.first + replay.last) / 2);
            const time = new Date(at * 1000).toISOString().replace('.000Z', 'Z');
            const tab = await browser.open(base + '/warmap?league=sc&t=' + time);
            try {
                const slider = await tab.evaluate(`(async () => {
                    const deadline = performance.now() + 8000;
                    const frame = document.querySelector('#frame-time');
                    while (!frame.dateTime && performance.now() < deadline) await new Promise(requestAnimationFrame);
                    const rect = document.querySelector('#scrub').getBoundingClientRect();
                    return { at: frame.dateTime, play: document.querySelector('#play').innerText,
                        x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, width: rect.width };
                })()`);
                assert.equal(slider.at, time);
                assert.equal(slider.play, 'Play');
                assert.ok(slider.width > 0);
                const mouse = (type, x) => tab.send('Input.dispatchMouseEvent', {
                    type, x, y: slider.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1,
                });
                await mouse('mousePressed', slider.x);
                await mouse('mouseMoved', slider.x + slider.width / 3);
                await mouse('mouseReleased', slider.x + slider.width / 3);
                const linked = await tab.evaluate(`(async () => {
                    const end = performance.now() + 8000;
                    const stamp = () => new URL(location.href).searchParams.get('t');
                    while (performance.now() < end && stamp() !== document.querySelector('#frame-time').dateTime) await new Promise(requestAnimationFrame);
                    return stamp();
                })()`);
                assert.ok(Date.parse(linked) > at * 1000);
                assert.equal(await tab.evaluate("document.querySelector('#frame-time').dateTime"), linked);
                assert.equal(await tab.evaluate(`(async () => {
                    document.querySelector('#live').click();
                    const end = performance.now() + 8000;
                    while (performance.now() < end && new URL(location.href).searchParams.has('t')) await new Promise(requestAnimationFrame);
                    return new URL(location.href).searchParams.has('t');
                })()`), false);
                assert.deepEqual(tab.problems, []);
            } finally {
                await tab.close();
            }
        } finally {
            browser.stopNow();
        }
    });

    await check('headless browser renders all pages cleanly at 1280px and 390px with >= 14px text', async () => {
        const browser = await Browser.start(browserCommand(opts.browser));
        try {
            if (opts.shots) {
                fs.mkdirSync(opts.shots, { recursive: true });
            }
            const routes = [
                { name: 'warmap', path: '/warmap', expect: 'Castles by strength', shot: true, inspect: inspectWarmap },
                { name: 'home', path: '/', expect: 'Ashbreaker', shot: true, inspect: inspectHome },
                { name: 'character', path: `/characters/${slug}`, expect: 'Stampede Aftershock Titan', shot: true, inspect: inspectCharacter },
                { name: 'link', path: '/link', expect: 'Redeem link code', shot: true },
                { name: 'privacy', path: '/privacy', expect: 'Opt-in upload groups', shot: true },
                { name: 'character-campaign', path: `/characters/${campaignSlug}`, expect: 'Mistwalker' },
                { name: 'character-no-areas', path: `/characters/${noAreasSlug}`, expect: 'Quietus', inspect: inspectNoAreas },
                { name: 'character-long-name', path: `/characters/${longSlug}`, expect: LONG_NAME, inspect: inspectLong },
            ];
            for (const item of routes) {
                const sizes = [[1280, 800], [390, 844]];
                if (item.name === 'warmap') sizes.push([768, 800]);
                for (const [width, height] of sizes) {
                    const tab = await browser.open(base + item.path, { width, height });
                    try {
                        assert.deepEqual(tab.problems, [], `${item.path} (${width}) problems: ${tab.problems.join('; ')}`);
                        assert.equal(await tab.overflow(width), 0, `${item.path} overflowed ${width}px`);
                        const bodyText = await tab.evaluate('document.body.innerText');
                        assert.ok(bodyText.includes(item.expect), `${item.path} missing "${item.expect}"`);
                        const typography = await tab.evaluate(`(() => {
                            const bodyPx = parseFloat(getComputedStyle(document.body).fontSize);
                            let minVisible = 999;
                            let smallest = '';
                            for (const el of document.querySelectorAll('a, button, label, th, td, p, span, b, em, h1, h2, h3, dt, dd, li, summary')) {
                                if (el.classList.contains('sr-only') || !el.offsetParent) continue;
                                const text = (el.textContent || '').trim();
                                if (!text) continue;
                                const px = parseFloat(getComputedStyle(el).fontSize);
                                if (px < minVisible) { minVisible = px; smallest = el.tagName + '.' + el.className; }
                            }
                            return { bodyPx, minVisible, smallest };
                        })()`);
                        assert.ok(typography.bodyPx >= 16, `${item.path} body font ${typography.bodyPx}px < 16px`);
                        assert.ok(typography.minVisible >= 14, `${item.path} (${width}) smallest visible font ${typography.minVisible}px (${typography.smallest}) < 14px`);
                        await settleArt(tab);
                        await item.inspect?.(tab, width);
                        assert.deepEqual(tab.problems, [], `${item.path} (${width}) problems after art loaded: ${tab.problems.join('; ')}`);
                        if (opts.shots && item.shot) {
                            fs.writeFileSync(path.join(opts.shots, `${item.name}-${width}.png`), await tab.screenshot({ fullPage: true }));
                        }
                    } finally {
                        await tab.close();
                    }
                }
            }
        } finally {
            browser.stopNow();
        }
    });

    await check('a sync without areas clears the stored area art and name, and an empty search keeps the real stage', async () => {
        const stageStyle = (html, block) => new RegExp(`class="${block} art" style="([^"]*)"`).exec(html)?.[1] ?? '';
        const sync = await apiReq(base, '/api/v1/upload/sync', {
            method: 'POST',
            headers: secondAuthHeaders(),
            body: samplePayload(['sessions', 'levels', 'rewards'], { name: 'Mistwalker', class: 'Deadeye', level: 47, areaId: 'G4_1_1', areaName: 'Isle of Kin' }),
        });
        assert.equal(sync.status, 200);

        const pageHtml = await (await fetch(base + `/characters/${campaignSlug}`)).text();
        assert.ok(stageStyle(pageHtml, 'cx-stage').includes('act4sailing'), 'character without areas did not fall back to the art for its level');
        assert.ok(!stageStyle(pageHtml, 'cx-stage').includes('act4trade'), 'character without areas kept its area art');
        assert.ok(!pageHtml.includes('Isle of Kin'), 'character without areas kept its area name');

        const homeHtml = await (await fetch(base + '/')).text();
        assert.ok(homeHtml.includes('Mistwalker'));
        assert.ok(stageStyle(homeHtml, 'stage').includes('act4sailing'), 'home stage did not fall back to the art for the level');
        assert.ok(!homeHtml.includes('Isle of Kin'), 'home kept the area name of an install that stopped sharing areas');
        assert.ok(!homeHtml.includes('Unlisted Caravan Road'), 'home kept the area name of a sibling character');

        const noMatch = await (await fetch(base + '/?q=zzzznomatch')).text();
        assert.ok(noMatch.includes('No synced characters match'));
        assert.ok(!noMatch.includes('>Sample<') && !noMatch.includes('Sample data'), 'empty search showed the sample on a site with characters');
        assert.ok(noMatch.includes('Latest sync snapshot'));
    });

    await check('five characters between level 86 and 94 never overlap on the path', async () => {
        const cluster = [['Emberlynne', 86], ['Frostwarden', 88], ['Galecaller', 90], ['Stonehollow', 92], ['Tidewright', 94]];
        for (const [name, level] of cluster) {
            const res = await apiReq(base, '/api/v1/upload/sync', {
                method: 'POST',
                headers: thirdHeaders,
                body: samplePayload(['sessions', 'levels'], { name, class: 'Stormweaver', level, areaId: 'G1_1', areaName: 'The Riverbank' }),
            });
            assert.equal(res.status, 200);
        }
        const browser = await Browser.start(browserCommand(opts.browser));
        try {
            const tab = await browser.open(base + '/', { width: 1280, height: 800 });
            try {
                assert.equal(await tab.overflow(1280), 0);
                const pins = await tab.evaluate(`[...document.querySelectorAll('.path .pin')].map((pin) => {
                    const link = pin.querySelector('a');
                    const box = link.getBoundingClientRect();
                    return { bare: pin.hasAttribute('data-bare'), label: link.getAttribute('aria-label') ?? link.textContent, left: box.left, right: box.right, top: box.top, bottom: box.bottom };
                })`);
                assert.equal(pins.length, 8);
                const bare = pins.filter((pin) => pin.bare);
                const flags = pins.filter((pin) => !pin.bare);
                assert.ok(bare.length >= 1, 'a crowded path kept every name flag');
                assert.ok(flags.length >= 3, 'a crowded path dropped nearly every name flag');
                for (const pin of bare) {
                    assert.match(pin.label, /^\w+, level \d+$/, 'marker without a flag has no accessible name');
                    assert.ok(pin.right - pin.left >= 24 && pin.bottom - pin.top >= 24, 'marker link is smaller than 24px');
                }
                for (let a = 0; a < flags.length; a++) {
                    for (let b = a + 1; b < flags.length; b++) {
                        const apart = flags[a].right <= flags[b].left || flags[b].right <= flags[a].left || flags[a].bottom <= flags[b].top || flags[b].bottom <= flags[a].top;
                        assert.ok(apart, `pin labels ${flags[a].label} and ${flags[b].label} overlap`);
                    }
                }
                if (opts.shots) {
                    fs.writeFileSync(path.join(opts.shots, 'home-crowded-1280.png'), await tab.screenshot({ fullPage: true }));
                }
            } finally {
                await tab.close();
            }
        } finally {
            browser.stopNow();
        }
    });

    await check('disabling groups clears build, deaths, and area across ALL characters of the install', async () => {
        const reduced = samplePayload(['sessions', 'levels', 'rewards']);
        const sync = await apiReq(base, '/api/v1/upload/sync', {
            method: 'POST',
            headers: authHeaders(),
            body: reduced,
        });
        assert.equal(sync.status, 200);
        assert.equal(sync.json.ok, true);

        for (const targetSlug of [slug, siblingSlug]) {
            const detail = await apiReq(base, `/api/v1/public/characters/${targetSlug}`);
            assert.equal(detail.status, 200);
            assert.equal(detail.json.character.areaName, null);
            assert.equal(detail.json.character.areaId, null);
            assert.equal(detail.json.character.areas, undefined);
            assert.equal(detail.json.character.build, undefined);
            assert.equal(detail.json.character.deaths, undefined);
            assert.equal(detail.json.character.levels.levelTimes[0].deaths, undefined);

            const page = await fetch(base + `/characters/${targetSlug}`);
            assert.equal(page.status, 200);
            const pageHtml = await page.text();
            assert.ok(!pageHtml.includes('Stampede Aftershock Titan'), `${targetSlug} rendered disabled build`);
            assert.ok(!pageHtml.includes('Spark Archmage'), `${targetSlug} rendered disabled sibling build`);
            assert.ok(!pageHtml.includes('>Deaths<'), `${targetSlug} rendered disabled deaths`);
            assert.ok(!pageHtml.includes('Rustbowl'), `${targetSlug} rendered disabled area`);
            assert.ok(!pageHtml.includes('Oasis'), `${targetSlug} rendered disabled sibling area`);
        }

        const areaSearch = await apiReq(base, '/api/v1/public/characters?q=Oasis');
        assert.equal(areaSearch.status, 200);
        assert.equal(areaSearch.json.characters.length, 0);

        const homeAfterScrub = await (await fetch(base + '/')).text();
        assert.ok(!homeAfterScrub.includes('Rustbowl'), 'home page leaked or fabricated disabled area');
        assert.ok(!homeAfterScrub.includes('Oasis'), 'home page leaked disabled sibling area');

        const clearAll = await apiReq(base, '/api/v1/upload/sync', {
            method: 'POST',
            headers: authHeaders(),
            body: samplePayload([]),
        });
        assert.equal(clearAll.status, 200);
        const cleared = await apiReq(base, `/api/v1/public/characters/${siblingSlug}`);
        assert.equal(cleared.status, 200);
        assert.deepEqual(cleared.json.character.groups, []);
        assert.equal(cleared.json.character.sessions, undefined);
        assert.equal(cleared.json.character.levels, undefined);
        assert.equal(cleared.json.character.rewards, undefined);
    });

    if (opts.refusedUrl) {
        await check('WAYOFEXILE_REFUSED_GROUPS refuses deaths and strips it from stored character', async () => {
            const refusedSync = await apiReq(opts.refusedUrl, '/api/v1/upload/sync', {
                method: 'POST',
                headers: secondAuthHeaders(),
                body: samplePayload(['sessions', 'areas', 'deaths'], { name: 'RefusedCheck', areaName: 'Steppe' }),
            });
            assert.equal(refusedSync.status, 200);
            assert.deepEqual(refusedSync.json.refused, ['deaths']);

            const detail = await apiReq(opts.refusedUrl, `/api/v1/public/characters/${refusedSync.json.characterSlug}`);
            assert.equal(detail.status, 200);
            assert.equal(detail.json.character.deaths, undefined);
            assert.equal(detail.json.character.areas.mapRuns[0].deaths, undefined);
        });
    }

    await check('DELETE /api/v1/installs/me/link unlinks the install', async () => {
        const res = await apiReq(base, '/api/v1/installs/me/link', {
            method: 'DELETE',
            headers: authHeaders(),
        });
        assert.equal(res.status, 204);
        const me = await apiReq(base, '/api/v1/installs/me', { headers: authHeaders() });
        assert.equal(me.status, 200);
        assert.deepEqual(me.json, { linked: false, accountName: null });
    });

    await check('missing web route answers 404', async () => {
        const res = await fetch(base + '/characters/nobody-here');
        assert.equal(res.status, 404);
    });

    if (opts.shots) {
        console.log(`e2e: screenshots in ${opts.shots}`);
    }
    console.log(`e2e: ${passed} checks passed`);
}

run().catch((error) => {
    console.error(`e2e failed: ${error.stack ?? error.message}`);
    process.exit(1);
});
