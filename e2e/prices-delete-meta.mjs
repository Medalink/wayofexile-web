import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Browser, browserCommand } from './cdp.mjs';

const base = new URL(process.argv[2] ?? process.env.E2E_URL);
assert.equal(base.hostname, '127.0.0.1');

const repo = path.resolve(import.meta.dirname, '..');
const fixturePath = path.join(repo, 'e2e', 'fixtures', 'currency-exchange-sample.json');
const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
const endpoint = (pathname) => new URL(pathname, base).href;
const EX = 'Metadata/Items/Currency/CurrencyAddModToRare';
const DIV = 'Metadata/Items/Currency/CurrencyModValues';
const CHAOS = 'Metadata/Items/Currency/CurrencyRerollRare';
const LESSER_JEWELLER = 'Metadata/Items/Currency/CurrencyAddSkillGemSocket3';
const GREATER_JEWELLER = 'Metadata/Items/Currency/CurrencyAddSkillGemSocket4';
const ARTIFICER = 'Metadata/Items/Currency/CurrencyAddEquipmentSocket';
const STALE_ITEM = 'Metadata/Items/Currency/CurrencyStaleSevenDayProbe';
const THIN_DIV_ITEM = 'Metadata/Items/Currency/CurrencyThinAnchorProbe';
const UNCUT_12 = 'Metadata/Items/Gems/SkillGemUncut12';
const PERFECT_ESSENCE_FIRE = 'Metadata/Items/Currency/CurrencyPerfectEssenceFire';
const SEVIRAS_MALICE = 'Metadata/Items/Gems/SupportGemSevirasMalice';
const TINY_EX_ITEM = 'Metadata/Items/Currency/CurrencyTinyExProbe';
const TIE_ITEM = 'Metadata/Items/Currency/CurrencyTieProbe';
const FAR_LIQUID_ITEM = 'Metadata/Items/Currency/CurrencyFarLiquidProbe';
const DISTANT_LIQUID_ITEM = 'Metadata/Items/Currency/CurrencyDistantLiquidProbe';
const NOW_HOUR = Math.floor(Date.now() / 3_600_000) * 3600;
const GOOD_HOUR = NOW_HOUR - 3600;
const GOOD_HOUR_ISO = new Date(GOOD_HOUR * 1000).toISOString().replace('.000Z', '+00:00');
const OLDER_HOUR = GOOD_HOUR - 3600;
const OLDER_HOUR_ISO = new Date(OLDER_HOUR * 1000).toISOString().replace('.000Z', '+00:00');
const RETENTION_KEEP_HOUR = NOW_HOUR - 168 * 3600;
const RETENTION_DROP_HOUR = NOW_HOUR - 169 * 3600;
const END_HOUR = NOW_HOUR;
const FAIL_HOUR = NOW_HOUR + 3600;
const RETRY_429_HOUR = NOW_HOUR + 7200;
const RETRY_500_HOUR = NOW_HOUR + 10800;
const NOT_PUBLISHED_MISMATCH_HOUR = NOW_HOUR + 14400;
const THIN_ANCHOR_HOUR = GOOD_HOUR - 7200;
const BACKFILL_HOUR_1 = GOOD_HOUR - 10800;
const BACKFILL_HOUR_2 = GOOD_HOUR - 14400;
const CHEAP_ROUTE_HOUR = GOOD_HOUR - 18000;
const CACHE_SYNC_HOUR = GOOD_HOUR - 21600;

let checks = 0;

async function jsonReq(pathname, { method = 'GET', headers = {}, body, expected = 200 } = {}) {
    const res = await fetch(endpoint(pathname), {
        method,
        headers: {
            Accept: 'application/json',
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
            ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    const statuses = [expected].flat();
    assert.ok(statuses.includes(res.status), `${method} ${pathname} -> ${res.status} (expected ${statuses}): ${text.slice(0, 240)}`);
    checks++;
    return { status: res.status, headers: res.headers, data, text };
}

async function htmlReq(pathname, expected = 200) {
    const res = await fetch(endpoint(pathname), { headers: { Accept: 'text/html' } });
    const text = await res.text();
    assert.equal(res.status, expected, `GET ${pathname} -> ${res.status}`);
    checks++;
    return text;
}

async function registerInstall() {
    const res = await jsonReq('/api/v1/installs', {
        method: 'POST',
        body: { appVersion: '0.2.0', platform: 'win32' },
        expected: 201,
    });
    return {
        installId: res.data.installId,
        token: res.data.token,
        headers: {
            'X-Install-Id': res.data.installId,
            Authorization: `Bearer ${res.data.token}`,
        },
    };
}

async function linkInstall(install, accountName) {
    const code = await jsonReq('/api/v1/installs/link-code', {
        method: 'POST',
        headers: install.headers,
        expected: 201,
    });
    const page = await fetch(endpoint('/link'));
    const cookie = (page.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
    const html = await page.text();
    const csrf = html.match(/name="_token"\s+value="([^"]+)"/)?.[1];
    assert.ok(csrf, 'CSRF token missing on /link');
    const redeem = await fetch(endpoint('/link'), {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Cookie: cookie,
        },
        body: new URLSearchParams({
            _token: csrf,
            code: code.data.code,
            account_name: accountName,
        }),
        redirect: 'manual',
    });
    assert.ok([200, 302].includes(redeem.status), `link redeem -> ${redeem.status}`);
    checks++;
}

async function syncCharacter(install, name, className = 'Witch', level = 75) {
    const res = await jsonReq('/api/v1/upload/sync', {
        method: 'POST',
        headers: install.headers,
        body: {
            schemaVersion: 1,
            appVersion: '0.2.0',
            groups: ['areas'],
            character: {
                name,
                class: className,
                level,
                patch: '1.0.1',
                areaId: 'MapRustbowl',
                areaName: 'Rustbowl',
            },
            areas: {
                visitedAreas: ['MapRustbowl'],
                mapRuns: [],
                mapsCompleted: 3,
                mapAvgSecs: 180,
            },
        },
    });
    return res.data.characterSlug;
}

function runArtisan(args, envOverrides = {}, expectOk = true) {
    return new Promise((resolve, reject) => {
        const child = spawn('php', ['artisan', ...args], {
            cwd: repo,
            env: { ...process.env, ...envOverrides },
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stdout = '';
        let stderr = '';
        child.stdout.on('data', (chunk) => {
            stdout += chunk;
        });
        child.stderr.on('data', (chunk) => {
            stderr += chunk;
        });
        child.once('error', reject);
        child.once('close', (status) => {
            const combined = `${stdout}${stderr}`;
            if (expectOk && status !== 0) {
                reject(new Error(`artisan ${args.join(' ')} failed (${status}): ${combined}`));
                return;
            }
            if (!expectOk && status === 0) {
                reject(new Error(`expected artisan ${args.join(' ')} to fail, got: ${combined}`));
                return;
            }
            checks++;
            resolve(combined);
        });
    });
}

function runPhp(code, envOverrides = {}) {
    const bootstrap = "require 'vendor/autoload.php'; $app = require 'bootstrap/app.php'; $app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap(); ";
    return new Promise((resolve, reject) => {
        const child = spawn('php', ['-r', bootstrap + code], {
            cwd: repo,
            env: { ...process.env, ...envOverrides },
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stdout = '';
        let stderr = '';
        child.stdout.on('data', (chunk) => {
            stdout += chunk;
        });
        child.stderr.on('data', (chunk) => {
            stderr += chunk;
        });
        child.once('error', reject);
        child.once('close', (status) => {
            const combined = `${stdout}${stderr}`;
            if (status !== 0) {
                reject(new Error(`php -r failed (${status}): ${combined}`));
                return;
            }
            checks++;
            resolve(combined);
        });
    });
}

function startStubServer() {
    const seenUserAgents = [];
    const seenCounts = new Map();
    let cacheProbeDivRate = 200;
    const privateMarkets = [
        {
            league: 'TAWERNA Runes of Aldur (PL83006)',
            market_id: `${DIV}|${EX}`,
            market_pair: [DIV, EX],
            volume_traded: { [DIV]: 10, [EX]: 3000 },
            lowest_stock: { [DIV]: 2, [EX]: 500 },
            highest_stock: { [DIV]: 5, [EX]: 900 },
            lowest_ratio: { [DIV]: 1, [EX]: 290 },
            highest_ratio: { [DIV]: 1, [EX]: 310 },
        },
    ];
    const olderMarkets = [
        ...fixture.markets.filter((m) => m.league === 'Conquerors of Wraeclast'),
        {
            league: 'Conquerors of Wraeclast',
            market_id: `${STALE_ITEM}|${EX}`,
            market_pair: [STALE_ITEM, EX],
            volume_traded: { [STALE_ITEM]: 20, [EX]: 200 },
            lowest_stock: { [STALE_ITEM]: 10, [EX]: 100 },
            highest_stock: { [STALE_ITEM]: 15, [EX]: 150 },
            lowest_ratio: { [STALE_ITEM]: 1, [EX]: 10 },
            highest_ratio: { [STALE_ITEM]: 1, [EX]: 10 },
        },
    ];
    const thinAnchorMarkets = [
        {
            league: 'Thin Direct League',
            market_id: `${DIV}|${EX}`,
            market_pair: [DIV, EX],
            volume_traded: { [DIV]: 2, [EX]: 2200 },
            lowest_ratio: { [DIV]: 1, [EX]: 1100 },
            highest_ratio: { [DIV]: 1, [EX]: 1100 },
        },
        {
            league: 'Thin Direct League',
            market_id: `${CHAOS}|${EX}`,
            market_pair: [CHAOS, EX],
            volume_traded: { [CHAOS]: 111, [EX]: 18537 },
            lowest_ratio: { [CHAOS]: 1, [EX]: 167 },
            highest_ratio: { [CHAOS]: 1, [EX]: 167 },
        },
        {
            league: 'Thin Direct League',
            market_id: `${DIV}|${CHAOS}`,
            market_pair: [DIV, CHAOS],
            volume_traded: { [DIV]: 40, [CHAOS]: 211 },
            lowest_ratio: { [DIV]: 1, [CHAOS]: 5 },
            highest_ratio: { [DIV]: 1, [CHAOS]: 6 },
        },
        {
            league: 'Thin Direct League',
            market_id: `${THIN_DIV_ITEM}|${DIV}`,
            market_pair: [THIN_DIV_ITEM, DIV],
            volume_traded: { [THIN_DIV_ITEM]: 10, [DIV]: 5 },
            lowest_ratio: { [THIN_DIV_ITEM]: 2, [DIV]: 1 },
            highest_ratio: { [THIN_DIV_ITEM]: 2, [DIV]: 1 },
        },
        {
            league: 'Thin Only League',
            market_id: `${DIV}|${EX}`,
            market_pair: [DIV, EX],
            volume_traded: { [DIV]: 2, [EX]: 2200 },
            lowest_ratio: { [DIV]: 1, [EX]: 1100 },
            highest_ratio: { [DIV]: 1, [EX]: 1100 },
        },
        {
            league: 'Thin Only League',
            market_id: `${THIN_DIV_ITEM}|${DIV}`,
            market_pair: [THIN_DIV_ITEM, DIV],
            volume_traded: { [THIN_DIV_ITEM]: 50, [DIV]: 20 },
            lowest_ratio: { [THIN_DIV_ITEM]: 5, [DIV]: 2 },
            highest_ratio: { [THIN_DIV_ITEM]: 5, [DIV]: 2 },
        },
    ];
    const retentionMarkets = [
        {
            league: 'Retention Probe League',
            market_id: `${DIV}|${EX}`,
            market_pair: [DIV, EX],
            volume_traded: { [DIV]: 100, [EX]: 10000 },
            lowest_ratio: { [DIV]: 1, [EX]: 100 },
            highest_ratio: { [DIV]: 1, [EX]: 100 },
        },
    ];
    const cheapRouteMarkets = [
        {
            league: 'Cheap Route Probe League',
            market_id: `${CHAOS}|${DIV}`,
            market_pair: [CHAOS, DIV],
            volume_traded: { [CHAOS]: 4541058, [DIV]: 177859 },
            lowest_ratio: { [CHAOS]: 24, [DIV]: 1 },
            highest_ratio: { [CHAOS]: 27, [DIV]: 1 },
        },
        {
            league: 'Cheap Route Probe League',
            market_id: `${CHAOS}|${EX}`,
            market_pair: [CHAOS, EX],
            volume_traded: { [CHAOS]: 75958, [EX]: 994436 },
            lowest_ratio: { [CHAOS]: 1, [EX]: 14 },
            highest_ratio: { [CHAOS]: 1, [EX]: 10 },
        },
        {
            league: 'Cheap Route Probe League',
            market_id: `${DIV}|${EX}`,
            market_pair: [DIV, EX],
            volume_traded: { [DIV]: 10565, [EX]: 3255653 },
            lowest_ratio: { [DIV]: 1, [EX]: 328 },
            highest_ratio: { [DIV]: 1, [EX]: 70 },
        },
        {
            league: 'Cheap Route Probe League',
            market_id: `${UNCUT_12}|${EX}`,
            market_pair: [UNCUT_12, EX],
            volume_traded: { [UNCUT_12]: 95, [EX]: 56 },
            lowest_ratio: { [UNCUT_12]: 1, [EX]: 1 },
            highest_ratio: { [UNCUT_12]: 6, [EX]: 1 },
        },
        {
            league: 'Cheap Route Probe League',
            market_id: `${CHAOS}|${UNCUT_12}`,
            market_pair: [CHAOS, UNCUT_12],
            volume_traded: { [CHAOS]: 12, [UNCUT_12]: 36 },
            lowest_ratio: { [CHAOS]: 2, [UNCUT_12]: 7 },
            highest_ratio: { [CHAOS]: 2, [UNCUT_12]: 5 },
        },
        {
            league: 'Cheap Route Probe League',
            market_id: `${PERFECT_ESSENCE_FIRE}|${EX}`,
            market_pair: [PERFECT_ESSENCE_FIRE, EX],
            volume_traded: { [PERFECT_ESSENCE_FIRE]: 58, [EX]: 54 },
            lowest_ratio: { [PERFECT_ESSENCE_FIRE]: 1, [EX]: 3 },
            highest_ratio: { [PERFECT_ESSENCE_FIRE]: 3, [EX]: 1 },
        },
        {
            league: 'Cheap Route Probe League',
            market_id: `${PERFECT_ESSENCE_FIRE}|${CHAOS}`,
            market_pair: [PERFECT_ESSENCE_FIRE, CHAOS],
            volume_traded: { [PERFECT_ESSENCE_FIRE]: 24, [CHAOS]: 16 },
            lowest_ratio: { [PERFECT_ESSENCE_FIRE]: 1, [CHAOS]: 1 },
            highest_ratio: { [PERFECT_ESSENCE_FIRE]: 4, [CHAOS]: 1 },
        },
        {
            league: 'Cheap Route Probe League',
            market_id: `${EX}|${SEVIRAS_MALICE}`,
            market_pair: [EX, SEVIRAS_MALICE],
            volume_traded: { [EX]: 21, [SEVIRAS_MALICE]: 10 },
            lowest_ratio: { [EX]: 1, [SEVIRAS_MALICE]: 1 },
            highest_ratio: { [EX]: 7, [SEVIRAS_MALICE]: 1 },
        },
        {
            league: 'Cheap Route Probe League',
            market_id: `${CHAOS}|${SEVIRAS_MALICE}`,
            market_pair: [CHAOS, SEVIRAS_MALICE],
            volume_traded: { [CHAOS]: 48, [SEVIRAS_MALICE]: 16 },
            lowest_ratio: { [CHAOS]: 3, [SEVIRAS_MALICE]: 1 },
            highest_ratio: { [CHAOS]: 3, [SEVIRAS_MALICE]: 1 },
        },
        {
            league: 'Cheap Route Probe League',
            market_id: `${EX}|${TINY_EX_ITEM}`,
            market_pair: [EX, TINY_EX_ITEM],
            volume_traded: { [EX]: 2, [TINY_EX_ITEM]: 2 },
            lowest_ratio: { [EX]: 1, [TINY_EX_ITEM]: 1 },
            highest_ratio: { [EX]: 1, [TINY_EX_ITEM]: 1 },
        },
        {
            league: 'Cheap Route Probe League',
            market_id: `${CHAOS}|${TINY_EX_ITEM}`,
            market_pair: [CHAOS, TINY_EX_ITEM],
            volume_traded: { [CHAOS]: 20, [TINY_EX_ITEM]: 10 },
            lowest_ratio: { [CHAOS]: 2, [TINY_EX_ITEM]: 1 },
            highest_ratio: { [CHAOS]: 2, [TINY_EX_ITEM]: 1 },
        },
        {
            league: 'Solidity Probe League',
            market_id: `${DIV}|${EX}`,
            market_pair: [DIV, EX],
            volume_traded: { [DIV]: 100, [EX]: 10000 },
            lowest_ratio: { [DIV]: 1, [EX]: 100 },
            highest_ratio: { [DIV]: 1, [EX]: 100 },
        },
        {
            league: 'Solidity Probe League',
            market_id: `${CHAOS}|${EX}`,
            market_pair: [CHAOS, EX],
            volume_traded: { [CHAOS]: 1000, [EX]: 10000 },
            lowest_ratio: { [CHAOS]: 1, [EX]: 10 },
            highest_ratio: { [CHAOS]: 1, [EX]: 10 },
        },
        {
            league: 'Solidity Probe League',
            market_id: `${TIE_ITEM}|${DIV}`,
            market_pair: [TIE_ITEM, DIV],
            volume_traded: { [TIE_ITEM]: 5, [DIV]: 5 },
            lowest_ratio: { [TIE_ITEM]: 1, [DIV]: 1 },
            highest_ratio: { [TIE_ITEM]: 1, [DIV]: 1 },
        },
        {
            league: 'Solidity Probe League',
            market_id: `${TIE_ITEM}|${CHAOS}`,
            market_pair: [TIE_ITEM, CHAOS],
            volume_traded: { [TIE_ITEM]: 5, [CHAOS]: 4 },
            lowest_ratio: { [TIE_ITEM]: 5, [CHAOS]: 4 },
            highest_ratio: { [TIE_ITEM]: 5, [CHAOS]: 4 },
        },
        {
            league: 'Solidity Probe League',
            market_id: `${FAR_LIQUID_ITEM}|${EX}`,
            market_pair: [FAR_LIQUID_ITEM, EX],
            volume_traded: { [FAR_LIQUID_ITEM]: 20, [EX]: 40 },
            lowest_ratio: { [FAR_LIQUID_ITEM]: 1, [EX]: 2 },
            highest_ratio: { [FAR_LIQUID_ITEM]: 1, [EX]: 2 },
        },
        {
            league: 'Solidity Probe League',
            market_id: `${FAR_LIQUID_ITEM}|${CHAOS}`,
            market_pair: [FAR_LIQUID_ITEM, CHAOS],
            volume_traded: { [FAR_LIQUID_ITEM]: 15, [CHAOS]: 58.5 },
            lowest_ratio: { [FAR_LIQUID_ITEM]: 10, [CHAOS]: 39 },
            highest_ratio: { [FAR_LIQUID_ITEM]: 10, [CHAOS]: 39 },
        },
        {
            league: 'Solidity Probe League',
            market_id: `${DISTANT_LIQUID_ITEM}|${DIV}`,
            market_pair: [DISTANT_LIQUID_ITEM, DIV],
            volume_traded: { [DISTANT_LIQUID_ITEM]: 20, [DIV]: 0.4 },
            lowest_ratio: { [DISTANT_LIQUID_ITEM]: 50, [DIV]: 1 },
            highest_ratio: { [DISTANT_LIQUID_ITEM]: 50, [DIV]: 1 },
        },
        {
            league: 'Solidity Probe League',
            market_id: `${DISTANT_LIQUID_ITEM}|${CHAOS}`,
            market_pair: [DISTANT_LIQUID_ITEM, CHAOS],
            volume_traded: { [DISTANT_LIQUID_ITEM]: 15, [CHAOS]: 58.5 },
            lowest_ratio: { [DISTANT_LIQUID_ITEM]: 10, [CHAOS]: 39 },
            highest_ratio: { [DISTANT_LIQUID_ITEM]: 10, [CHAOS]: 39 },
        },
    ];
    const server = http.createServer((req, res) => {
        seenUserAgents.push({ url: req.url, ua: req.headers['user-agent'] ?? '' });
        const count = (seenCounts.get(req.url) ?? 0) + 1;
        seenCounts.set(req.url, count);
        if (req.url === `/prices/${GOOD_HOUR}`) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                next_change_id: END_HOUR,
                markets: [...fixture.markets, ...privateMarkets],
            }));
            return;
        }
        if (req.url === `/prices/${OLDER_HOUR}`) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ next_change_id: GOOD_HOUR, markets: olderMarkets }));
            return;
        }
        if (req.url === `/prices/${THIN_ANCHOR_HOUR}`) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ next_change_id: OLDER_HOUR, markets: thinAnchorMarkets }));
            return;
        }
        if (req.url === `/prices/${BACKFILL_HOUR_1}` || req.url === `/prices/${BACKFILL_HOUR_2}`) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                next_change_id: Number(req.url.split('/').pop()) + 3600,
                markets: retentionMarkets,
            }));
            return;
        }
        if (req.url === `/prices/${CHEAP_ROUTE_HOUR}`) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                next_change_id: BACKFILL_HOUR_2,
                markets: cheapRouteMarkets,
            }));
            return;
        }
        if (req.url === `/prices/${CACHE_SYNC_HOUR}`) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                next_change_id: CHEAP_ROUTE_HOUR,
                markets: [
                    {
                        league: 'Cache Probe League',
                        market_id: `${DIV}|${EX}`,
                        market_pair: [DIV, EX],
                        volume_traded: { [DIV]: 100, [EX]: 100 * cacheProbeDivRate },
                        lowest_ratio: { [DIV]: 1, [EX]: cacheProbeDivRate },
                        highest_ratio: { [DIV]: 1, [EX]: cacheProbeDivRate },
                    },
                ],
            }));
            return;
        }
        if (req.url === `/prices/${RETENTION_KEEP_HOUR}` || req.url === `/prices/${RETENTION_DROP_HOUR}`) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                next_change_id: Number(req.url.split('/').pop()) + 3600,
                markets: retentionMarkets,
            }));
            return;
        }
        if (req.url === `/prices/${END_HOUR}`) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ next_change_id: END_HOUR, markets: [] }));
            return;
        }
        if (req.url === `/prices/${NOT_PUBLISHED_MISMATCH_HOUR}`) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ next_change_id: NOT_PUBLISHED_MISMATCH_HOUR + 3600, markets: [] }));
            return;
        }
        if (req.url === `/prices/${FAIL_HOUR}`) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'upstream_down' }));
            return;
        }
        if (req.url === `/prices/${RETRY_429_HOUR}`) {
            if (count === 1) {
                res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '1' });
                res.end(JSON.stringify({ error: 'rate_limited' }));
                return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ next_change_id: RETRY_429_HOUR + 3600, markets: retentionMarkets }));
            return;
        }
        if (req.url === `/prices/${RETRY_500_HOUR}`) {
            if (count === 1) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'transient_error' }));
                return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ next_change_id: RETRY_500_HOUR + 3600, markets: retentionMarkets }));
            return;
        }
        if (req.url?.startsWith('/castles/')) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'stub_only' }));
            return;
        }
        res.writeHead(404);
        res.end();
    });
    return new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            resolve({
                server,
                baseUrl: `http://127.0.0.1:${port}`,
                seenUserAgents,
                seenCounts,
                setCacheProbeDivRate(rate) {
                    cacheProbeDivRate = rate;
                },
            });
        });
    });
}

function assertMetaTags(html, expectedPath) {
    assert.match(html, /<meta name="description" content="[^"]{10,}">/, `${expectedPath} missing meta description`);
    assert.match(html, /<link rel="canonical" href="[^"]+">/, `${expectedPath} missing canonical`);
    assert.match(html, /<meta property="og:site_name" content="Way of Exile">/, `${expectedPath} missing og:site_name`);
    assert.match(html, /<meta property="og:type" content="website">/, `${expectedPath} missing og:type`);
    assert.match(html, /<meta property="og:title" content="[^"]+">/, `${expectedPath} missing og:title`);
    assert.match(html, /<meta property="og:description" content="[^"]{10,}">/, `${expectedPath} missing og:description`);
    assert.match(html, /<meta property="og:url" content="[^"]+">/, `${expectedPath} missing og:url`);
    assert.match(html, /<meta name="twitter:card" content="summary">/, `${expectedPath} missing twitter:card`);
    assert.match(html, /<meta name="twitter:title" content="[^"]+">/, `${expectedPath} missing twitter:title`);
    assert.match(html, /<meta name="twitter:description" content="[^"]{10,}">/, `${expectedPath} missing twitter:description`);
    assert.doesNotMatch(html, /property="og:image"|name="twitter:image"/, `${expectedPath} must not emit generated image tags`);
    assert.doesNotMatch(html, /&amp;amp;|&#039;[^<]*&amp;#039;/, `${expectedPath} has double-escaped entity`);
    checks++;
}

const stub = await startStubServer();
try {
    const stubEnv = {
        WAYOFEXILE_PRICES_API_BASE_URL: `${stub.baseUrl}/prices`,
        WAYOFEXILE_WARMAP_API_BASE_URL: `${stub.baseUrl}/castles`,
        WAYOFEXILE_PRICES_CACHE_SECONDS: '300',
    };

    const olderSyncOut = await runArtisan(['wayofexile:sync-prices', String(OLDER_HOUR)], stubEnv, true);
    assert.match(olderSyncOut, new RegExp(`Synced hour ${OLDER_HOUR}: 1 leagues`));

    const syncOut = await runArtisan(['wayofexile:sync-prices', String(GOOD_HOUR)], stubEnv, true);
    assert.match(syncOut, new RegExp(`Synced hour ${GOOD_HOUR}: 2 leagues`));

    const castleOut = await runArtisan(['wayofexile:sync-castles', 'sc'], stubEnv, false);
    assert.ok(castleOut.length >= 0);

    const uaPattern = /^WayOfExile\/[^ ]+ \(contact: https:\/\/wayofexile\.com\)$/;
    const priceCall = stub.seenUserAgents.find((c) => c.url === `/prices/${GOOD_HOUR}`);
    assert.ok(priceCall && uaPattern.test(priceCall.ua), `bad prices UA: ${priceCall?.ua}`);
    const castleCall = stub.seenUserAgents.find((c) => c.url?.startsWith('/castles/'));
    assert.ok(castleCall && uaPattern.test(castleCall.ua), `bad castles UA: ${castleCall?.ua}`);
    checks += 2;

    const pricesRes = await jsonReq('/api/v1/public/prices/conquerors-of-wraeclast');
    const p = pricesRes.data;
    assert.equal(p.league, 'Conquerors of Wraeclast');
    assert.equal(p.slug, 'conquerors-of-wraeclast');
    assert.equal(p.hour, GOOD_HOUR_ISO);
    assert.equal(typeof p.divineInExalts, 'number');
    assert.equal(p.items[DIV].ex, p.divineInExalts);
    assert.equal(p.items[EX].ex, 1);
    assert.equal(p.items[LESSER_JEWELLER].thin, false, 'Lesser Jeweller has 184/251 units (73.3%) on ex route at ~0.076 ex');

    const greater = p.items[GREATER_JEWELLER];
    assert.ok(greater, 'missing CurrencyAddSkillGemSocket4');
    assert.ok(Math.abs(greater.ex - 2.364653) < 0.01, `expected Greater Jeweller ~2.36, got ${greater.ex}`);
    assert.ok(greater.high < 3.0, `expected Greater Jeweller high < 3.0 (no 13.85 edge), got ${greater.high}`);
    assert.equal(greater.thin, false);

    const artificer = p.items[ARTIFICER];
    assert.ok(artificer, 'missing CurrencyAddEquipmentSocket');
    assert.ok(Math.abs(artificer.ex - 0.954888) < 0.02, `expected Artificer ~0.95, got ${artificer.ex}`);

    const stale = p.items[STALE_ITEM];
    assert.ok(stale, 'expected stale item from OLDER_HOUR to persist within 7 days');
    assert.equal(stale.hour, OLDER_HOUR_ISO);
    assert.equal(p.items[EX].hour, GOOD_HOUR_ISO);

    for (const [itemId, row] of Object.entries(p.items)) {
        assert.deepEqual(Object.keys(row).sort(), ['ex', 'high', 'hour', 'low', 'thin', 'volume']);
        assert.ok(row.low <= row.high, `${itemId} low > high`);
        assert.equal(typeof row.thin, 'boolean');
    }
    const etag = pricesRes.headers.get('etag');
    const cacheControl = pricesRes.headers.get('cache-control') ?? '';
    assert.ok(etag, 'missing ETag header');
    assert.match(cacheControl, /public/);
    assert.match(cacheControl, /max-age=300/);

    const notModified = await fetch(endpoint('/api/v1/public/prices/conquerors-of-wraeclast'), {
        headers: { 'If-None-Match': etag },
    });
    assert.equal(notModified.status, 304);
    checks++;

    await runArtisan(['wayofexile:sync-prices', String(THIN_ANCHOR_HOUR)], stubEnv, true);
    const thinDirect = (await jsonReq('/api/v1/public/prices/thin-direct-league')).data;
    assert.ok(Math.abs(thinDirect.divineInExalts - 880.925) < 0.05, `expected indirect div ~880.93, got ${thinDirect.divineInExalts}`);
    assert.equal(thinDirect.items[DIV].thin, false);
    assert.equal(thinDirect.items[THIN_DIV_ITEM].thin, false);
    assert.ok(Math.abs(thinDirect.items[THIN_DIV_ITEM].ex - 440.4625) < 0.05, `expected item ~440.46, got ${thinDirect.items[THIN_DIV_ITEM].ex}`);

    const thinOnly = (await jsonReq('/api/v1/public/prices/thin-only-league')).data;
    assert.equal(thinOnly.items[DIV].thin, true);
    assert.equal(thinOnly.items[THIN_DIV_ITEM].thin, true, 'item converted through thin divine anchor must be marked thin');

    await runArtisan(['wayofexile:sync-prices', String(CHEAP_ROUTE_HOUR)], stubEnv, true);
    const cheapLeague = (await jsonReq('/api/v1/public/prices/cheap-route-probe-league')).data;
    const uncut12 = cheapLeague.items[UNCUT_12];
    assert.ok(uncut12, 'missing SkillGemUncut12');
    assert.ok(Math.abs(uncut12.ex - 0.589474) < 0.01, `expected SkillGemUncut12 ~0.59, got ${uncut12.ex}`);
    assert.ok(uncut12.high < 1.5, `expected SkillGemUncut12 high < 1.5, got ${uncut12.high}`);
    assert.equal(uncut12.thin, false, 'SkillGemUncut12 has 95/131 units on ex route');

    const perfectEssenceFire = cheapLeague.items[PERFECT_ESSENCE_FIRE];
    assert.ok(perfectEssenceFire, 'missing CurrencyPerfectEssenceFire');
    assert.ok(Math.abs(perfectEssenceFire.ex - 0.931034) < 0.01, `expected CurrencyPerfectEssenceFire ~0.93, got ${perfectEssenceFire.ex}`);
    assert.ok(perfectEssenceFire.high < 1.5, `expected CurrencyPerfectEssenceFire high < 1.5, got ${perfectEssenceFire.high}`);
    assert.equal(perfectEssenceFire.thin, false, 'CurrencyPerfectEssenceFire has 58/82 units on ex route');

    const sevirasMalice = cheapLeague.items[SEVIRAS_MALICE];
    assert.ok(sevirasMalice, 'missing SupportGemSevirasMalice');
    assert.ok(Math.abs(sevirasMalice.ex - 2.1) < 0.01, `expected SupportGemSevirasMalice ~2.10, got ${sevirasMalice.ex}`);
    assert.equal(sevirasMalice.thin, true, 'SupportGemSevirasMalice has only 10/26 units supporting 2.10');

    const tinyEx = cheapLeague.items[TINY_EX_ITEM];
    assert.ok(tinyEx, 'missing tiny ex probe');
    assert.ok(tinyEx.ex > 20, `expected tiny ex route (<5 units) not to suppress chaos route, got ${tinyEx.ex}`);
    assert.equal(tinyEx.thin, false, 'tiny ex route (2u) must not poison 10u chaos route');

    const solidityLeague = (await jsonReq('/api/v1/public/prices/solidity-probe-league')).data;
    const tieItem = solidityLeague.items[TIE_ITEM];
    assert.ok(tieItem, 'missing tie probe');
    assert.ok(Math.abs(tieItem.ex - 54) < 0.01, `expected tie probe averaged to 54, got ${tieItem.ex}`);
    assert.equal(tieItem.thin, true, 'exact volume tie (5 at 100, 5 at 8) must be marked thin');

    const farLiquid = solidityLeague.items[FAR_LIQUID_ITEM];
    assert.ok(farLiquid, 'missing far liquid probe');
    assert.ok(Math.abs(farLiquid.ex - 2) < 0.01, `expected far liquid probe at 2, got ${farLiquid.ex}`);
    assert.equal(farLiquid.thin, true, 'dropped far liquid route (15 at 39 vs 20 at 2) must not mark price solid');

    const distantLiquid = solidityLeague.items[DISTANT_LIQUID_ITEM];
    assert.ok(distantLiquid, 'missing distant liquid probe');
    assert.ok(Math.abs(distantLiquid.ex - 2) < 0.01, `expected distant liquid probe at 2, got ${distantLiquid.ex}`);
    assert.equal(distantLiquid.thin, true, 'non-dropped far liquid route (15 at 39 vs 20 at 2) must not mark price solid');

    stub.setCacheProbeDivRate(200);
    await runArtisan(['wayofexile:sync-prices', String(CACHE_SYNC_HOUR)], stubEnv, true);
    const cacheFirst = await jsonReq('/api/v1/public/prices/cache-probe-league');
    assert.equal(cacheFirst.data.divineInExalts, 200);
    const cacheEtag1 = cacheFirst.headers.get('etag');
    assert.ok(cacheEtag1, 'missing ETag for cache probe');

    await runPhp(
        "\\App\\Models\\CurrencyPriceHour::query()->where('league_slug', 'cache-probe-league')->update(['divine_in_exalts' => 777]);",
        stubEnv,
    );
    const cacheHit = await jsonReq('/api/v1/public/prices/cache-probe-league');
    assert.equal(cacheHit.data.divineInExalts, 200, 'second request must serve cached payload without hitting DB');
    assert.equal(cacheHit.headers.get('etag'), cacheEtag1);

    const cacheQueryCheck = await runPhp(
        "\\Illuminate\\Support\\Facades\\DB::enableQueryLog();"
        + "$res = app(\\App\\Http\\Controllers\\Api\\PublicPricesController::class)"
        + "(\\Illuminate\\Http\\Request::create('/api/v1/public/prices/cache-probe-league', 'GET', [], [], [], ['HTTP_IF_NONE_MATCH' => base64_decode('" + Buffer.from(cacheEtag1).toString('base64') + "')]), 'cache-probe-league', app(\\App\\Actions\\Prices\\GetLeaguePricesAction::class));"
        + "echo 'STATUS='.$res->getStatusCode().';QUERIES='.count(\\Illuminate\\Support\\Facades\\DB::getQueryLog());",
        stubEnv,
    );
    assert.equal(cacheQueryCheck.trim(), 'STATUS=304;QUERIES=0', `cached 304 must run zero SQL queries, got ${cacheQueryCheck}`);

    stub.setCacheProbeDivRate(350);
    await runArtisan(['wayofexile:sync-prices', String(CACHE_SYNC_HOUR)], stubEnv, true);
    const cacheAfterSync = await jsonReq('/api/v1/public/prices/cache-probe-league');
    assert.equal(cacheAfterSync.data.divineInExalts, 350, 'sync must immediately invalidate cache');
    const cacheEtag2 = cacheAfterSync.headers.get('etag');
    assert.notEqual(cacheEtag2, cacheEtag1, 'ETag must change after sync');

    const staleEtagAfterSync = await fetch(endpoint('/api/v1/public/prices/cache-probe-league'), {
        headers: { 'If-None-Match': cacheEtag1 },
    });
    assert.equal(staleEtagAfterSync.status, 200, 'old ETag must miss after sync');
    checks++;

    const etagHourCheck = await runPhp(
        "\\App\\Support\\Prices\\LeaguePricesCache::forget('conquerors-of-wraeclast');"
        + "$before = app(\\App\\Actions\\Prices\\GetLeaguePricesAction::class)->handle('conquerors-of-wraeclast');"
        + "$goodHourId = \\App\\Models\\CurrencyPriceHour::query()->where('league_slug', 'conquerors-of-wraeclast')->orderByDesc('hour')->value('id');"
        + "$stale = \\App\\Models\\CurrencyPrice::query()->where('item_id', '" + STALE_ITEM + "')->firstOrFail();"
        + "$oldHourId = $stale->price_hour_id;"
        + "$stale->update(['price_hour_id' => $goodHourId]);"
        + "\\App\\Support\\Prices\\LeaguePricesCache::forget('conquerors-of-wraeclast');"
        + "$after = app(\\App\\Actions\\Prices\\GetLeaguePricesAction::class)->handle('conquerors-of-wraeclast');"
        + "$beforeData = json_decode($before['encoded'], true);"
        + "$afterData = json_decode($after['encoded'], true);"
        + "$stale->update(['price_hour_id' => $oldHourId]);"
        + "\\App\\Support\\Prices\\LeaguePricesCache::forget('conquerors-of-wraeclast');"
        + "echo 'LEAGUE_SAME='.($beforeData['hour'] === $afterData['hour'] ? '1' : '0').';ETAG_DIFF='.($before['etag'] !== $after['etag'] ? '1' : '0');",
        stubEnv,
    );
    assert.equal(etagHourCheck.trim(), 'LEAGUE_SAME=1;ETAG_DIFF=1', `ETag must change when only an item hour changes, got ${etagHourCheck}`);

    await jsonReq('/api/v1/public/prices/hc-conquerors-of-wraeclast');
    await jsonReq('/api/v1/public/prices/tawerna-runes-of-aldur-pl83006', { expected: 404 });
    await jsonReq('/api/v1/public/prices/unknown-league-xyz', { expected: 404 });

    const noMissCache = await runPhp(
        "$keys = \\Illuminate\\Support\\Facades\\Redis::connection('cache')->keys('*');"
        + "$bad = array_values(array_filter($keys, static fn (string $k): bool => str_contains($k, 'pl83006') || str_contains($k, 'unknown-league-xyz')));"
        + "echo 'BAD='.count($bad).';PRIV_HAS='.(int)\\Illuminate\\Support\\Facades\\Cache::has(\\App\\Support\\Prices\\LeaguePricesCache::key('tawerna-runes-of-aldur-pl83006'))"
        + ".';UNK_HAS='.(int)\\Illuminate\\Support\\Facades\\Cache::has(\\App\\Support\\Prices\\LeaguePricesCache::key('unknown-league-xyz'));",
        stubEnv,
    );
    assert.equal(noMissCache.trim(), 'BAD=0;PRIV_HAS=0;UNK_HAS=0', `private/unknown slugs must leave no cache entries, got ${noMissCache}`);

    const callsBeforeNoop = stub.seenUserAgents.filter((c) => c.url?.startsWith('/prices/')).length;
    const noopOut = await runArtisan(['wayofexile:sync-prices'], stubEnv, true);
    assert.match(noopOut, /Already synced/);
    const callsAfterNoop = stub.seenUserAgents.filter((c) => c.url?.startsWith('/prices/')).length;
    assert.equal(callsAfterNoop, callsBeforeNoop, 'auto sync must not request upstream when latest finished hour is stored');

    const callsBeforeEnd = stub.seenUserAgents.filter((c) => c.url?.startsWith('/prices/')).length;
    const endOut = await runArtisan(['wayofexile:sync-prices', String(END_HOUR)], stubEnv, true);
    assert.match(endOut, /not finished yet/);
    assert.equal(stub.seenUserAgents.filter((c) => c.url?.startsWith('/prices/')).length, callsBeforeEnd + 1);

    await runArtisan(['wayofexile:sync-prices', String(NOT_PUBLISHED_MISMATCH_HOUR)], stubEnv, false);
    assert.equal(stub.seenCounts.get(`/prices/${NOT_PUBLISHED_MISMATCH_HOUR}`), 1, 'expected 404 without end marker not to retry');

    await runArtisan(['wayofexile:sync-prices', String(RETRY_429_HOUR)], stubEnv, true);
    assert.equal(stub.seenCounts.get(`/prices/${RETRY_429_HOUR}`), 2, 'expected 429 to retry once');
    await runArtisan(['wayofexile:sync-prices', String(RETRY_500_HOUR)], stubEnv, true);
    assert.equal(stub.seenCounts.get(`/prices/${RETRY_500_HOUR}`), 2, 'expected 500 to retry once');

    await runPhp("\\App\\Models\\CurrencyPriceHour::query()->where('league_slug', 'retention-probe-league')->delete(); \\App\\Support\\Prices\\LeaguePricesCache::forget('retention-probe-league');", stubEnv);
    await runArtisan(['wayofexile:sync-prices', String(RETENTION_KEEP_HOUR)], stubEnv, true);
    const warmedPrune = await jsonReq('/api/v1/public/prices/retention-probe-league');
    assert.equal(warmedPrune.status, 200);
    await runPhp(
        `\\App\\Models\\CurrencyPriceHour::query()->where('league_slug', 'retention-probe-league')->where('hour', \\Illuminate\\Support\\Carbon::createFromTimestampUTC(${RETENTION_KEEP_HOUR}))->update(['hour' => \\Illuminate\\Support\\Carbon::createFromTimestampUTC(${RETENTION_DROP_HOUR})]);`,
        stubEnv,
    );
    const seedBoundary = `\\App\\Models\\CurrencyPriceHour::query()->updateOrCreate(['league_slug'=>'retention-keep-probe','hour'=>\\Illuminate\\Support\\Carbon::createFromTimestampUTC(${RETENTION_KEEP_HOUR})],['league'=>'Retention Keep Probe','divine_in_exalts'=>1,'chaos_in_exalts'=>1,'item_count'=>0,'fetched_at'=>now()->utc()]);`;
    await runPhp(seedBoundary, stubEnv);
    const seedOld = `\\App\\Models\\CurrencyPriceHour::query()->updateOrCreate(['league_slug'=>'retention-old-probe','hour'=>\\Illuminate\\Support\\Carbon::createFromTimestampUTC(${RETENTION_DROP_HOUR})],['league'=>'Retention Old Probe','divine_in_exalts'=>1,'chaos_in_exalts'=>1,'item_count'=>0,'fetched_at'=>now()->utc()]);`;
    await runPhp(seedOld, stubEnv);
    await runArtisan(['wayofexile:sync-prices', String(FAIL_HOUR)], stubEnv, false);
    await jsonReq('/api/v1/public/prices/retention-probe-league', { expected: 404 });
    const keepCheck = await runPhp(`echo 'KEEP='.\\App\\Models\\CurrencyPriceHour::query()->where('hour', \\Illuminate\\Support\\Carbon::createFromTimestampUTC(${RETENTION_KEEP_HOUR}))->exists().';DROP='.\\App\\Models\\CurrencyPriceHour::query()->where('hour', \\Illuminate\\Support\\Carbon::createFromTimestampUTC(${RETENTION_DROP_HOUR}))->exists();`, stubEnv);
    assert.match(keepCheck, /KEEP=1;DROP=/, `expected exact 168h retention boundary, got ${keepCheck}`);
    assert.doesNotMatch(keepCheck, /DROP=1/, `expected old hour pruned even on feed failure, got ${keepCheck}`);

    const afterFail = await jsonReq('/api/v1/public/prices/conquerors-of-wraeclast');
    assert.equal(afterFail.data.hour, GOOD_HOUR_ISO);
    assert.equal(afterFail.data.divineInExalts, p.divineInExalts);

    await runPhp('\\App\\Models\\CurrencyPriceHour::query()->delete();', stubEnv);
    await runArtisan(['wayofexile:sync-prices', String(BACKFILL_HOUR_2)], stubEnv, true);
    const backfillEnv = { ...stubEnv, WAYOFEXILE_PRICES_MAX_HOURS_PER_RUN: '2' };
    await runArtisan(['wayofexile:sync-prices'], backfillEnv, true);
    const midMax = await runPhp(`echo 'MAX='.\\App\\Models\\CurrencyPriceHour::query()->max('hour');`, stubEnv);
    const expectedMid = new Date(THIN_ANCHOR_HOUR * 1000).toISOString().slice(0, 19).replace('T', ' ');
    assert.ok(midMax.includes(expectedMid), `expected bounded backfill to stop at ${expectedMid}, got ${midMax}`);
    await runArtisan(['wayofexile:sync-prices'], backfillEnv, true);
    const doneMax = await runPhp(`echo 'MAX='.\\App\\Models\\CurrencyPriceHour::query()->max('hour');`, stubEnv);
    const expectedDone = new Date(GOOD_HOUR * 1000).toISOString().slice(0, 19).replace('T', ' ');
    assert.ok(doneMax.includes(expectedDone), `expected second backfill to reach ${expectedDone}, got ${doneMax}`);
    const callsBeforeBackfillNoop = stub.seenUserAgents.filter((c) => c.url?.startsWith('/prices/')).length;
    const backfillNoop = await runArtisan(['wayofexile:sync-prices'], backfillEnv, true);
    assert.match(backfillNoop, /Already synced/);
    assert.equal(stub.seenUserAgents.filter((c) => c.url?.startsWith('/prices/')).length, callsBeforeBackfillNoop);

    const alice = await registerInstall();
    const bob = await registerInstall();
    const carol = await registerInstall();
    const empty = await registerInstall();

    await linkInstall(alice, 'AliceUnverified#1001');
    await linkInstall(bob, 'BobUnverified#1002');
    const aliceSlug = await syncCharacter(alice, 'DeleteTestA', 'Sorceress', 84);
    const aliceTempSlug = await syncCharacter(alice, 'DeleteTestATemp', 'Witch', 12);
    const bobSlug = await syncCharacter(bob, 'DeleteTestB', 'Ranger', 79);
    const carolSlug = await syncCharacter(carol, 'DeleteTestC', 'Monk', 60);

    const sharedGuild = await jsonReq('/api/v1/guilds', {
        method: 'POST',
        headers: alice.headers,
        body: { name: 'Delete Transfer Guild', tag: 'DTG', description: 'Guild surviving owner delete.' },
        expected: 201,
    });
    const sharedSlug = sharedGuild.data.guild.slug;
    await jsonReq('/api/v1/guilds/join', {
        method: 'POST',
        headers: bob.headers,
        body: { inviteCode: sharedGuild.data.inviteCode },
        expected: 201,
    });

    const soloGuild = await jsonReq('/api/v1/guilds', {
        method: 'POST',
        headers: carol.headers,
        body: { name: 'Solo Delete Guild', tag: 'SDG' },
        expected: 201,
    });
    const soloSlug = soloGuild.data.guild.slug;

    await jsonReq('/api/v1/installs/me/characters', { expected: 401 });
    await jsonReq('/api/v1/installs/me/characters', {
        headers: { 'X-Install-Id': alice.installId, Authorization: 'Bearer wrong-token' },
        expected: 401,
    });
    const emptyList = await jsonReq('/api/v1/installs/me/characters', { headers: empty.headers });
    assert.match(emptyList.headers.get('cache-control') ?? '', /\bno-store\b/);
    assert.deepEqual(emptyList.data, { characters: [] });

    const crossDelete = await jsonReq(`/api/v1/installs/me/characters/${aliceSlug}`, {
        method: 'DELETE',
        headers: bob.headers,
        expected: 404,
    });
    assert.equal(crossDelete.data.error, 'character_not_found');
    await jsonReq(`/api/v1/public/characters/${aliceSlug}`);

    await jsonReq(`/api/v1/installs/me/characters/${aliceTempSlug}`, {
        method: 'DELETE',
        headers: alice.headers,
        expected: 204,
    });
    const secondDelete = await jsonReq(`/api/v1/installs/me/characters/${aliceTempSlug}`, {
        method: 'DELETE',
        headers: alice.headers,
        expected: 404,
    });
    assert.equal(secondDelete.data.error, 'character_not_found');
    await jsonReq(`/api/v1/public/characters/${aliceTempSlug}`, { expected: 404 });
    await jsonReq(`/api/v1/public/characters/${aliceSlug}`);

    const unknownGet = await jsonReq('/api/v1/installs/me/unknown-route', {
        headers: alice.headers,
        expected: 404,
    });
    assert.equal(unknownGet.data.error, 'not_found');
    const unknownDelete = await jsonReq('/api/v1/installs/me/unknown-route', {
        method: 'DELETE',
        headers: alice.headers,
        expected: 404,
    });
    assert.equal(unknownDelete.data.error, 'not_found');

    const aliceList = await jsonReq('/api/v1/installs/me/characters', { headers: alice.headers });
    assert.match(aliceList.headers.get('cache-control') ?? '', /\bno-store\b/);
    assert.equal(aliceList.data.characters.length, 1);
    assert.equal(aliceList.data.characters[0].slug, aliceSlug);
    assert.equal(aliceList.data.characters[0].name, 'DeleteTestA');
    assert.deepEqual(Object.keys(aliceList.data.characters[0]).sort(), ['class', 'lastSyncedAt', 'level', 'name', 'slug']);

    const sameA = await registerInstall();
    const sameB = await registerInstall();
    const sameASlug = await syncCharacter(sameA, 'SameNameProbe', 'Witch', 40);
    const sameBSlug = await syncCharacter(sameB, 'SameNameProbe', 'Ranger', 55);
    assert.notEqual(sameASlug, sameBSlug);
    const sameAList = await jsonReq('/api/v1/installs/me/characters', { headers: sameA.headers });
    const sameBList = await jsonReq('/api/v1/installs/me/characters', { headers: sameB.headers });
    assert.equal(sameAList.data.characters.length, 1);
    assert.equal(sameAList.data.characters[0].slug, sameASlug);
    assert.equal(sameAList.data.characters[0].class, 'Witch');
    assert.equal(sameBList.data.characters.length, 1);
    assert.equal(sameBList.data.characters[0].slug, sameBSlug);
    assert.equal(sameBList.data.characters[0].class, 'Ranger');
    await jsonReq('/api/v1/installs/me', { method: 'DELETE', headers: sameA.headers, expected: 204 });
    await jsonReq('/api/v1/installs/me', { method: 'DELETE', headers: sameB.headers, expected: 204 });

    const collision = await registerInstall();
    const zedSlug = await syncCharacter(collision, 'Zed', 'Monk', 61);
    const zedUnderSlug = await syncCharacter(collision, 'Zed_', 'Warrior', 62);
    const jpSlug = await syncCharacter(collision, '日本語戦士', 'Sorceress', 63);
    assert.notEqual(zedSlug, zedUnderSlug);
    assert.match(jpSlug, /^[a-z0-9-]+$/);

    const collisionList = await jsonReq('/api/v1/installs/me/characters', { headers: collision.headers });
    assert.match(collisionList.headers.get('cache-control') ?? '', /\bno-store\b/);
    const rows = collisionList.data.characters;
    assert.deepEqual(rows.map((r) => r.name), ['日本語戦士', 'Zed_', 'Zed']);
    assert.deepEqual(rows.map((r) => r.slug), [jpSlug, zedUnderSlug, zedSlug]);
    for (const row of rows) {
        assert.deepEqual(Object.keys(row).sort(), ['class', 'lastSyncedAt', 'level', 'name', 'slug']);
    }
    for (let i = 1; i < rows.length; i++) {
        assert.ok(Date.parse(rows[i - 1].lastSyncedAt) >= Date.parse(rows[i].lastSyncedAt), 'list must be newest first');
    }

    const listQueryCheck = await runPhp(
        "$install = \\App\\Models\\Install::query()->where('install_id', '" + collision.installId + "')->firstOrFail();"
        + "\\Illuminate\\Support\\Facades\\DB::enableQueryLog();"
        + "$res = app(\\App\\Actions\\Install\\ListMyCharactersAction::class)->handle($install);"
        + "echo 'COUNT='.count($res).';QUERIES='.count(\\Illuminate\\Support\\Facades\\DB::getQueryLog());",
        stubEnv,
    );
    assert.equal(listQueryCheck.trim(), 'COUNT=3;QUERIES=1', `character list must run one query, got ${listQueryCheck}`);

    await jsonReq(`/api/v1/installs/me/characters/${zedSlug}`, {
        method: 'DELETE',
        headers: collision.headers,
        expected: 204,
    });
    const afterZedDelete = await jsonReq('/api/v1/installs/me/characters', { headers: collision.headers });
    assert.deepEqual(afterZedDelete.data.characters.map((r) => r.slug), [jpSlug, zedUnderSlug]);
    await jsonReq(`/api/v1/public/characters/${zedSlug}`, { expected: 404 });
    await jsonReq(`/api/v1/public/characters/${zedUnderSlug}`);

    await jsonReq(`/api/v1/installs/me/characters/${jpSlug}`, {
        method: 'DELETE',
        headers: collision.headers,
        expected: 204,
    });
    const afterJpDelete = await jsonReq('/api/v1/installs/me/characters', { headers: collision.headers });
    assert.deepEqual(afterJpDelete.data.characters.map((r) => r.slug), [zedUnderSlug]);
    await jsonReq(`/api/v1/public/characters/${jpSlug}`, { expected: 404 });
    await jsonReq('/api/v1/installs/me', { method: 'DELETE', headers: collision.headers, expected: 204 });

    const guildApiBefore = await jsonReq(`/api/v1/public/guilds/${sharedSlug}`);
    for (const member of guildApiBefore.data.guild.members) {
        assert.equal(member.accountNameVerified, false);
        for (const ch of member.characters) {
            assert.equal(ch.accountNameVerified, false);
        }
    }
    for (const entry of guildApiBefore.data.guild.roster) {
        assert.equal(entry.accountNameVerified, false);
    }
    const guildHtmlBefore = await htmlReq(`/guilds/${sharedSlug}`);
    assert.match(guildHtmlBefore, /AliceUnverified#1001 \(unverified\)/);
    assert.match(guildHtmlBefore, /<b[^>]*>AliceUnverified#1001<\/b>\s*<span class="muted">\(unverified\)<\/span>/);
    assert.match(guildHtmlBefore, /BobUnverified#1002 \(unverified\)/);

    assertMetaTags(await htmlReq('/'), '/');
    assertMetaTags(await htmlReq(`/characters/${aliceSlug}`), `/characters/${aliceSlug}`);
    assertMetaTags(await htmlReq('/guilds'), '/guilds');
    assertMetaTags(guildHtmlBefore, `/guilds/${sharedSlug}`);
    assertMetaTags(await htmlReq('/warmap'), '/warmap');

    const shotsDir = process.env.E2E_SHOTS_W ?? process.env.E2E_SHOTS ?? '';
    if (shotsDir) {
        fs.mkdirSync(shotsDir, { recursive: true });
        const browser = await Browser.start(browserCommand());
        try {
            const pages = [
                { name: 'home', path: '/' },
                { name: 'character', path: `/characters/${aliceSlug}` },
                { name: 'guild', path: `/guilds/${sharedSlug}` },
                { name: 'warmap', path: '/warmap' },
            ];
            for (const item of pages) {
                for (const [width, height] of [[390, 844], [1280, 800]]) {
                    const tab = await browser.open(endpoint(item.path), { width, height });
                    try {
                        await tab.send('Emulation.setDeviceMetricsOverride', {
                            width,
                            height,
                            deviceScaleFactor: 2,
                            mobile: width === 390,
                        });
                        const overflow = await tab.overflow(width);
                        assert.equal(overflow, 0, `${item.name} at ${width}px overflowed by ${overflow}px`);
                        fs.writeFileSync(path.join(shotsDir, `${item.name}-${width}.png`), await tab.screenshot({ fullPage: true }));
                        checks++;
                    } finally {
                        await tab.close();
                    }
                }
            }
        } finally {
            browser.stopNow();
        }
    }

    await jsonReq('/api/v1/installs/me', { method: 'DELETE', headers: alice.headers, expected: 204 });
    await jsonReq('/api/v1/installs/me', { headers: alice.headers, expected: 401 });
    await jsonReq(`/api/v1/public/characters/${aliceSlug}`, { expected: 404 });
    const guildAfter = await jsonReq(`/api/v1/public/guilds/${sharedSlug}`);
    assert.equal(guildAfter.data.guild.memberCount, 1);
    assert.equal(guildAfter.data.guild.members[0].role, 'owner');
    assert.equal(guildAfter.data.guild.members[0].accountName, 'BobUnverified#1002');
    await jsonReq(`/api/v1/public/characters/${bobSlug}`);

    await jsonReq(`/api/v1/installs/me/characters/${carolSlug}`, { method: 'DELETE', headers: carol.headers, expected: 204 });
    await jsonReq('/api/v1/installs/me', { method: 'DELETE', headers: carol.headers, expected: 204 });
    await jsonReq(`/api/v1/public/guilds/${soloSlug}`, { expected: 404 });

    await jsonReq('/api/v1/installs/me', { method: 'DELETE', headers: empty.headers, expected: 204 });
    await jsonReq('/api/v1/installs/me', { headers: empty.headers, expected: 401 });

    await jsonReq(`/api/v1/public/characters/${bobSlug}`);

    const privacyHtml = await htmlReq('/privacy');
    assert.match(privacyHtml, /DELETE \/api\/v1\/installs\/me\/characters\/\{slug\}/);
    assert.match(privacyHtml, /DELETE \/api\/v1\/installs\/me/);
    assert.match(privacyHtml, /next upload recreates a deleted character/i);
    assert.match(privacyHtml, /Turn off sharing for that character or turn off sync in the app, then delete/i);

    const raceRounds = 40;
    for (let i = 0; i < raceRounds; i++) {
        const raceInstall = await registerInstall();
        await jsonReq('/api/v1/guilds', {
            method: 'POST',
            headers: raceInstall.headers,
            body: { name: `RaceGuild${i}`, tag: 'RG' },
            expected: 201,
        });
        await syncCharacter(raceInstall, `RaceChar${i}`, 'Witch', 50);
        const [delRes, syncRes] = await Promise.all([
            fetch(endpoint('/api/v1/installs/me'), {
                method: 'DELETE',
                headers: { Accept: 'application/json', ...raceInstall.headers },
            }),
            fetch(endpoint('/api/v1/upload/sync'), {
                method: 'POST',
                headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...raceInstall.headers },
                body: JSON.stringify({
                    schemaVersion: 1,
                    appVersion: '0.2.0',
                    groups: ['areas'],
                    character: { name: `RaceChar${i}`, class: 'Witch', level: 51, patch: '1.0.1', areaId: 'MapRustbowl', areaName: 'Rustbowl' },
                    areas: { visitedAreas: ['MapRustbowl'], mapRuns: [], mapsCompleted: 4, mapAvgSecs: 170 },
                }),
            }),
        ]);
        const delBody = await delRes.text();
        const syncBody = await syncRes.text();
        assert.ok([204, 401].includes(delRes.status), `race round ${i} DELETE -> ${delRes.status}: ${delBody}`);
        assert.ok([200, 401].includes(syncRes.status), `race round ${i} SYNC -> ${syncRes.status}: ${syncBody}`);
        checks += 2;
    }

    console.log('Prices, delete, unverified guild names, and link previews passed', checks, 'checks.');
} finally {
    stub.server.close();
}
