import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Browser, browserCommand } from './cdp.mjs';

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
            mapRuns: [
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
    let linkCode = '';

    await check('health endpoints answer 200', async () => {
        const up = await fetch(base + '/up');
        assert.equal(up.status, 200);
        const health = await apiReq(base, '/api/v1/health');
        assert.equal(health.status, 200);
        assert.equal(health.json.ok, true);
        assert.equal(health.json.app, 'wayofexile-web');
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

    await check('validation refuses bad schemaVersion, unknown group, scalar row, and >256KB body with 422/413 JSON', async () => {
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
                visitedAreas: ['A'.repeat(270000)],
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

    await check('headless browser renders all pages cleanly at 1280px and 390px with >= 14px text', async () => {
        const browser = await Browser.start(browserCommand(opts.browser));
        try {
            if (opts.shots) {
                fs.mkdirSync(opts.shots, { recursive: true });
            }
            const routes = [
                { path: '/', shot: 'home.png', expect: 'Ashbreaker' },
                { path: `/characters/${slug}`, shot: 'character.png', expect: 'Stampede Aftershock Titan' },
                { path: '/link', shot: 'link.png', expect: 'Redeem link code' },
                { path: '/privacy', shot: 'privacy.png', expect: 'Opt-in upload groups' },
            ];
            for (const item of routes) {
                const tab = await browser.open(base + item.path, { width: 1280, height: 800 });
                try {
                    assert.deepEqual(tab.problems, [], `${item.path} (1280) problems: ${tab.problems.join('; ')}`);
                    assert.equal(await tab.overflow(1280), 0, `${item.path} overflowed 1280px`);
                    const bodyText = await tab.evaluate('document.body.innerText');
                    assert.ok(bodyText.includes(item.expect), `${item.path} missing "${item.expect}"`);
                    const typography = await tab.evaluate(`(() => {
                        const bodyPx = parseFloat(getComputedStyle(document.body).fontSize);
                        let minVisible = 999;
                        for (const el of document.querySelectorAll('a, button, label, th, td, p, span')) {
                            if (el.classList.contains('sr-only') || !el.offsetParent) continue;
                            const text = (el.textContent || '').trim();
                            if (!text) continue;
                            const px = parseFloat(getComputedStyle(el).fontSize);
                            if (px < minVisible) minVisible = px;
                        }
                        return { bodyPx, minVisible };
                    })()`);
                    assert.ok(typography.bodyPx >= 16, `${item.path} body font ${typography.bodyPx}px < 16px`);
                    assert.ok(typography.minVisible >= 14, `${item.path} smallest visible font ${typography.minVisible}px < 14px`);
                    if (opts.shots) {
                        fs.writeFileSync(path.join(opts.shots, item.shot), await tab.screenshot({ fullPage: true }));
                    }
                } finally {
                    await tab.close();
                }

                const narrow = await browser.open(base + item.path, { width: 390, height: 844 });
                try {
                    assert.deepEqual(narrow.problems, [], `${item.path} (390) problems: ${narrow.problems.join('; ')}`);
                    assert.equal(await narrow.overflow(390), 0, `${item.path} overflowed 390px`);
                } finally {
                    await narrow.close();
                }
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

    console.log(`e2e: ${passed} checks passed`);
}

run().catch((error) => {
    console.error(`e2e failed: ${error.stack ?? error.message}`);
    process.exit(1);
});
