import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { scratchRoot } from './cdp.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const address = (text) => ({ host: text.split(':')[0], port: Number(text.split(':')[1]) });
const postgres = address(process.env.E2E_PG ?? '127.0.0.1:5448');
const redis = address(process.env.E2E_REDIS ?? '127.0.0.1:6398');
const runId = crypto.randomBytes(4).toString('hex');
const database = `wayofexile_e2e_${runId}`;
const redisPrefix = `${database}_`;
const scratchBase = scratchRoot();
const scratch = path.join(scratchBase, `wayofexile-web-e2e-${runId}`);
const turnFile = path.join(scratchBase, `wayofexile-web-e2e-turn-${crypto.createHash('sha256').update(repo).digest('hex').slice(0, 12)}`);
const READY_MS = 30_000;
const OUTPUT_KEPT = 64 * 1024;
const REDIS_DATABASES = 16;
const EXIT_OF = { SIGINT: 130, SIGTERM: 143 };
const OWN_SETTINGS = /^(DB|REDIS|CACHE|SESSION|QUEUE|WAYOFEXILE_RATE|WAYOFEXILE_REFUSED_GROUPS|WAYOFEXILE_STATS_CACHE|WAYOFEXILE_WARMAP|WAYOFEXILE_RELEASE)_/;

class Failed extends Error {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let current = null;
let interrupted = null;
let cleaning = false;
const servers = [];

function finished(file, args, { env = process.env, cwd = repo, shown = false } = {}) {
    return new Promise((resolve, reject) => {
        if (interrupted && !cleaning) {
            return reject(new Failed(`stopped by ${interrupted}`));
        }
        const child = spawn(file, args, { cwd, env, stdio: shown ? 'inherit' : ['ignore', 'pipe', 'pipe'] });
        current = child;
        const kept = { stdout: '', stderr: '' };
        for (const stream of ['stdout', 'stderr']) {
            child[stream]?.on('data', (chunk) => {
                kept[stream] = (kept[stream] + chunk).slice(-OUTPUT_KEPT);
            });
        }
        child.once('error', (error) => {
            current = null;
            reject(new Failed(`${file} did not start: ${error.message}`));
        });
        child.once('close', (status, signal) => {
            current = null;
            resolve({ status, signal, ...kept });
        });
    });
}

async function command(file, args, options) {
    const done = await finished(file, args, options);
    if (interrupted && !cleaning) {
        throw new Failed(`stopped by ${interrupted}`);
    }
    if (done.status !== 0) {
        const snippet = (done.stdout + done.stderr).trim().split('\n').slice(-20).join('\n');
        throw new Failed(`${file} ${args.join(' ')} exited ${done.status ?? done.signal}\n${snippet}`);
    }
    return done.stdout;
}

const succeeds = (file, args) => finished(file, args).then((done) => done.status === 0, () => false);

async function resolvePnpm() {
    if (await succeeds('pnpm', ['--version'])) {
        return ['pnpm'];
    }
    const home = os.homedir();
    const miseNodeDir = path.join(home, '.local', 'share', 'mise', 'installs', 'node');
    if (fs.existsSync(miseNodeDir)) {
        const versions = fs.readdirSync(miseNodeDir).sort().reverse();
        for (const version of versions) {
            const candidate = path.join(miseNodeDir, version, 'bin', 'pnpm');
            if (fs.existsSync(candidate) && (await succeeds(candidate, ['--version']))) {
                return [candidate];
            }
        }
    }
    throw new Failed('pnpm not found on PATH or in mise node installs');
}

const psqlArgs = (sql, target = 'postgres') => [
    '-h', postgres.host,
    '-p', String(postgres.port),
    '-U', 'postgres',
    '-v', 'ON_ERROR_STOP=1',
    '-Atqc', sql,
    target,
];
const psql = (sql, target) => command('psql', psqlArgs(sql, target));

function forgetRedisKeys(prefix) {
    const script = "local n = 0 for _, k in ipairs(redis.call('keys', ARGV[1])) do redis.call('del', k) n = n + 1 end return n";
    const bulk = (words) => `*${words.length}\r\n` + words.map((w) => `$${Buffer.byteLength(w)}\r\n${w}\r\n`).join('');
    return new Promise((resolve) => {
        const socket = net.connect(redis.port, redis.host);
        let replies = '';
        socket.on('data', (chunk) => {
            replies += chunk;
            if (replies.split('\r\n').length > REDIS_DATABASES * 2) {
                socket.end();
            }
        });
        socket.once('error', () => resolve());
        socket.once('close', () => resolve());
        socket.once('connect', () => {
            for (let db = 0; db < REDIS_DATABASES; db++) {
                socket.write(bulk(['SELECT', String(db)]) + bulk(['EVAL', script, '0', prefix + '*']));
            }
        });
        setTimeout(() => socket.destroy(), 5000).unref();
    });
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

function takeTurn() {
    return new Promise((resolve, reject) => {
        const holder = spawn('flock', [turnFile, 'sh', '-c', 'echo held; cat >/dev/null'], {
            stdio: ['pipe', 'pipe', 'inherit'],
        });
        current = holder;
        let settled = false;
        const settle = (fn) => {
            if (settled) {
                return;
            }
            settled = true;
            current = null;
            fn();
        };
        holder.once('error', (error) => settle(() => reject(new Failed(`flock failed: ${error.message}`))));
        holder.once('close', () => settle(() => reject(new Failed(interrupted ? `stopped by ${interrupted}` : 'e2e turn lock closed unexpectedly'))));
        holder.stdout.once('data', () => settle(() => resolve(holder)));
    });
}

function appEnvironment(url, overrides = {}) {
    const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !OWN_SETTINGS.test(name)));
    return {
        ...inherited,
        APP_ENV: 'local',
        APP_DEBUG: 'true',
        APP_URL: url,
        APP_KEY: 'base64:' + crypto.randomBytes(32).toString('base64'),
        LOG_CHANNEL: 'stderr',
        LOG_LEVEL: 'warning',
        DB_CONNECTION: 'pgsql',
        DB_HOST: postgres.host,
        DB_PORT: String(postgres.port),
        DB_DATABASE: database,
        DB_USERNAME: 'postgres',
        DB_PASSWORD: '',
        DB_SSLMODE: 'prefer',
        REDIS_CLIENT: 'phpredis',
        REDIS_HOST: redis.host,
        REDIS_PORT: String(redis.port),
        REDIS_PASSWORD: 'null',
        REDIS_PREFIX: redisPrefix,
        CACHE_PREFIX: redisPrefix + 'cache_',
        SESSION_COOKIE: redisPrefix + 'session',
        CACHE_STORE: 'redis',
        SESSION_DRIVER: 'redis',
        VIEW_COMPILED_PATH: path.join(scratch, 'views'),
        WAYOFEXILE_WARMAP_AUTO_SYNC: 'false',
        WAYOFEXILE_RELEASE_AUTO_SYNC: 'false',
        WAYOFEXILE_WARMAP_CACHE_SECONDS: '0',
        WAYOFEXILE_STATS_CACHE_SECONDS: '0',
        WAYOFEXILE_RATE_REGISTER_PER_HOUR: '100000',
        WAYOFEXILE_RATE_SYNC_PER_MINUTE: '100000',
        WAYOFEXILE_RATE_LINK_CODE_PER_HOUR: '3',
        WAYOFEXILE_RATE_LINK_REDEEM_PER_MINUTE: '100000',
        WAYOFEXILE_RATE_PUBLIC_PER_MINUTE: '100000',
        WAYOFEXILE_RATE_ROOM_CREATE_PER_HOUR: '50',
        WAYOFEXILE_RATE_ROOM_JOIN_PER_MINUTE: '100',
        WAYOFEXILE_RATE_ROOM_MUTATE_PER_MINUTE: '200',
        WAYOFEXILE_RATE_ROOM_MUTATE_IP_PER_MINUTE: '300',
        WAYOFEXILE_RATE_ROOM_READ_PER_MINUTE: '100',
        WAYOFEXILE_RATE_ROOM_READ_IP_PER_MINUTE: '200',
        WAYOFEXILE_RATE_GUILD_CREATE_PER_HOUR: '100',
        WAYOFEXILE_RATE_GUILD_JOIN_PER_MINUTE: '100',
        WAYOFEXILE_RATE_GUILD_MUTATE_PER_MINUTE: '100',
        PHP_CLI_SERVER_WORKERS: '4',
        ...overrides,
    };
}

async function until(what, ready, ms = READY_MS) {
    const deadline = Date.now() + ms;
    while (!(await ready())) {
        if (interrupted) {
            throw new Failed(`stopped by ${interrupted}`);
        }
        if (Date.now() > deadline) {
            throw new Failed(`${what} did not answer within ${ms / 1000}s`);
        }
        await sleep(100);
    }
}

async function startServe(name, port, env) {
    const log = path.join(scratch, `${name}.log`);
    const out = fs.openSync(log, 'a');
    const child = spawn('php', ['artisan', 'serve', '--host=127.0.0.1', `--port=${port}`, '--no-reload'], {
        cwd: repo,
        env,
        detached: true,
        stdio: ['ignore', out, out],
    });
    child.once('error', () => {});
    servers.push({ name, child, log });
    const url = `http://127.0.0.1:${port}`;
    await until(name, async () => {
        if (child.exitCode !== null) {
            throw new Failed(`php artisan serve (${name}) exited early (${child.exitCode})`);
        }
        return (await fetch(url + '/up', { signal: AbortSignal.timeout(2000) }).then((r) => r.status, () => 0)) === 200;
    });
    return url;
}

async function stopServers() {
    for (const { child } of servers) {
        if (child.pid !== undefined) {
            try {
                process.kill(-child.pid, 'SIGTERM');
            } catch {}
        }
    }
    await sleep(200);
    for (const { child } of servers) {
        if (child.pid !== undefined) {
            try {
                process.kill(-child.pid, 'SIGKILL');
            } catch {}
        }
    }
}

async function main() {
    if (process.platform !== 'linux') {
        throw new Failed('e2e/boot.mjs runs on Linux against PostgreSQL 18, Redis, and Chromium');
    }
    const extraArgs = process.argv.slice(2);
    const began = performance.now();
    let code = 1;
    let turn = null;

    try {
        turn = await takeTurn();
        fs.mkdirSync(path.join(scratch, 'views'), { recursive: true });

        await psql('select 1');
        if (!fs.existsSync(path.join(repo, 'vendor', 'autoload.php'))) {
            await command('composer', ['install', '--no-interaction', '--no-progress', '--no-ansi']);
        }
        const pnpm = await resolvePnpm();
        if (!fs.existsSync(path.join(repo, 'node_modules'))) {
            await command(pnpm[0], [...pnpm.slice(1), 'install', '--frozen-lockfile']);
        }
        await command(pnpm[0], [...pnpm.slice(1), 'run', 'build']);

        const port = await freePort();
        const refusedPort = await freePort();
        const url = `http://127.0.0.1:${port}`;
        const refusedUrl = `http://127.0.0.1:${refusedPort}`;
        const env = appEnvironment(url);
        const refusedEnv = appEnvironment(refusedUrl, {
            WAYOFEXILE_REFUSED_GROUPS: 'deaths',
            CACHE_PREFIX: redisPrefix + 'refused_',
            WAYOFEXILE_RATE_ROOM_READ_IP_PER_MINUTE: '2',
            WAYOFEXILE_RATE_ROOM_MUTATE_IP_PER_MINUTE: '3',
        });

        await psql(`create database ${database}`);
        await command('php', ['artisan', 'migrate', '--force', '--no-interaction'], { env });
        await command('php', ['artisan', 'wayofexile:import-castles', path.join(repo, 'e2e', 'castles')], { env });

        await startServe('serve', port, env);
        await startServe('serve-refused', refusedPort, refusedEnv);

        const options = {
            env: {
                ...env,
                E2E_URL: url,
                E2E_REFUSED_URL: refusedUrl,
                E2E_SCRATCH_DIR: scratch,
                E2E_SHOTS: process.env.E2E_SHOTS ?? path.join(scratchBase, 'wayofexile-web-shots'),
            },
            shown: true,
        };
        await command('node', ['e2e/run.mjs', '--url', url, '--refused-url', refusedUrl, ...extraArgs], options);
        for (const suite of ['war-plan', 'war-rooms', 'war-rooms-ui', 'guilds-and-gear', 'warmap-history', 'prices-delete-meta']) {
            await command('node', [`e2e/${suite}.mjs`, url], options);
        }
        code = 0;
    } catch (error) {
        if (!(error instanceof Failed)) {
            throw error;
        }
        console.error(`boot failed: ${error.message}`);
    } finally {
        cleaning = true;
        await stopServers();
        if ((code !== 0 || interrupted) && servers.length > 0) {
            for (const { name, log } of servers) {
                if (fs.existsSync(log)) {
                    console.error(`--- ${name}.log ---\n` + fs.readFileSync(log, 'utf8').slice(-4000));
                }
            }
        }
        try {
            await psql(`drop database if exists ${database} with (force)`);
        } catch {}
        try {
            await forgetRedisKeys(redisPrefix);
        } catch {}
        try {
            fs.rmSync(scratch, { recursive: true, force: true });
        } catch {}
        turn?.stdin?.end();
        console.log(`boot: ${((performance.now() - began) / 1000).toFixed(1)}s total`);
    }

    return interrupted ? EXIT_OF[interrupted] : code;
}

for (const signal of Object.keys(EXIT_OF)) {
    process.on(signal, () => {
        interrupted ??= signal;
        if (!cleaning) {
            current?.kill(signal);
        }
    });
}

process.exit(await main());
