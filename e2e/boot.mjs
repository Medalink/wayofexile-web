import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { scratchRoot } from './cdp.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const address = (text) => ({ host: text.split(':')[0], port: Number(text.split(':')[1]) });
const externalPg = process.env.E2E_PG ? address(process.env.E2E_PG) : null;
const externalRedis = process.env.E2E_REDIS ? address(process.env.E2E_REDIS) : null;
let postgres = externalPg;
let redis = externalRedis;
let psqlBin = 'psql';
const runId = crypto.randomBytes(4).toString('hex');
const database = `wayofexile_e2e_${runId}`;
const redisPrefix = `${database}_`;
const scratchBase = scratchRoot();
const scratch = path.join(scratchBase, `wayofexile-web-e2e-${runId}`);
const turnFile = path.join(scratchBase, `wayofexile-web-e2e-turn-${crypto.createHash('sha256').update(repo).digest('hex').slice(0, 12)}`);
const READY_MS = 30_000;
const OUTPUT_KEPT = 64 * 1024;
const REDIS_DATABASES = 16;
const EXIT_OF = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };
const START_ATTEMPTS = 3;
const PG18_VERSION = /\b18\.\d+/;
const REDIS7_VERSION = /\bv=7\.\d+/;
const OWN_SETTINGS = /^(DB|REDIS|CACHE|SESSION|QUEUE|WAYOFEXILE_RATE|WAYOFEXILE_REFUSED_GROUPS|WAYOFEXILE_STATS_CACHE|WAYOFEXILE_WARMAP|WAYOFEXILE_RELEASE)_/;

class Failed extends Error {}
class EarlyExit extends Failed {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let current = null;
let interrupted = null;
let cleaning = false;
const servers = [];
const ephemeral = [];

function finished(file, args, { env = process.env, cwd = repo, shown = false, timeoutMs } = {}) {
    return new Promise((resolve, reject) => {
        if (interrupted && !cleaning) {
            return reject(new Failed(`stopped by ${interrupted}`));
        }
        const child = spawn(file, args, { cwd, env, stdio: shown ? 'inherit' : ['ignore', 'pipe', 'pipe'] });
        current = child;
        let timedOut = false;
        let killTimer = null;
        const timer = timeoutMs
            ? setTimeout(() => {
                timedOut = true;
                try {
                    child.kill('SIGTERM');
                } catch {}
                killTimer = setTimeout(() => {
                    try {
                        child.kill('SIGKILL');
                    } catch {}
                }, 2000);
                killTimer.unref();
            }, timeoutMs)
            : null;
        timer?.unref();
        const clearTimers = () => {
            if (timer) {
                clearTimeout(timer);
            }
            if (killTimer) {
                clearTimeout(killTimer);
            }
        };
        const kept = { stdout: '', stderr: '' };
        for (const stream of ['stdout', 'stderr']) {
            child[stream]?.on('data', (chunk) => {
                kept[stream] = (kept[stream] + chunk).slice(-OUTPUT_KEPT);
            });
        }
        child.once('error', (error) => {
            clearTimers();
            current = null;
            reject(new Failed(`${file} did not start: ${error.message}`));
        });
        child.once('close', (status, signal) => {
            clearTimers();
            current = null;
            resolve({ status, signal, timedOut, ...kept });
        });
    });
}

async function command(file, args, options) {
    const done = await finished(file, args, options);
    if (interrupted && !cleaning) {
        throw new Failed(`stopped by ${interrupted}`);
    }
    if (done.timedOut) {
        throw new Failed(`${file} ${args.join(' ')} timed out after ${options.timeoutMs / 1000}s`);
    }
    if (done.status !== 0) {
        const snippet = (done.stdout + done.stderr).trim().split('\n').slice(-20).join('\n');
        throw new Failed(`${file} ${args.join(' ')} exited ${done.status ?? done.signal}\n${snippet}`);
    }
    return done.stdout;
}

async function matchesVersion(file, args, pattern) {
    const done = await finished(file, args).catch(() => null);
    if (!done || done.status !== 0) {
        return false;
    }
    return pattern ? pattern.test(done.stdout + done.stderr) : true;
}

function findOnPath(name) {
    for (const dir of (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
        const candidate = path.join(dir, name);
        try {
            fs.accessSync(candidate, fs.constants.X_OK);
            if (fs.statSync(candidate).isFile()) {
                return candidate;
            }
        } catch {}
    }
    return null;
}

function miseCandidates(miseTool, name) {
    const miseDir = path.join(os.homedir(), '.local', 'share', 'mise', 'installs', miseTool);
    if (!fs.existsSync(miseDir)) {
        return [];
    }
    const entries = fs.readdirSync(miseDir).filter((entry) => !entry.startsWith('.'));
    const numeric = entries.filter((entry) => /^\d/.test(entry)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    const other = entries.filter((entry) => !/^\d/.test(entry)).sort().reverse();
    return [...numeric, ...other]
        .map((version) => path.join(miseDir, version, 'bin', name))
        .filter((candidate) => fs.existsSync(candidate));
}

async function resolveBinary(name, miseTool, checkArgs = ['--version'], versionPattern = null) {
    if (interrupted) {
        throw new Failed(`stopped by ${interrupted}`);
    }
    if (await matchesVersion(name, checkArgs, versionPattern)) {
        return name;
    }
    for (const candidate of miseCandidates(miseTool, name)) {
        if (interrupted) {
            throw new Failed(`stopped by ${interrupted}`);
        }
        if (await matchesVersion(candidate, checkArgs, versionPattern)) {
            return candidate;
        }
    }
    if (interrupted) {
        throw new Failed(`stopped by ${interrupted}`);
    }
    const expected = versionPattern ? ` matching ${versionPattern}` : '';
    throw new Failed(`${name}${expected} not found on PATH or in mise ${miseTool} installs`);
}

async function resolvePostgresTools(needServer) {
    if (!needServer) {
        return {
            psqlBin: await resolveBinary('psql', 'postgres', ['--version'], PG18_VERSION),
            initdbBin: null,
            postgresBin: null,
        };
    }
    const candidates = [];
    const pathPostgres = findOnPath('postgres');
    if (pathPostgres) {
        candidates.push(pathPostgres);
    }
    candidates.push(...miseCandidates('postgres', 'postgres'));
    for (const postgresBin of candidates) {
        if (interrupted) {
            throw new Failed(`stopped by ${interrupted}`);
        }
        if (!(await matchesVersion(postgresBin, ['--version'], PG18_VERSION))) {
            continue;
        }
        const dir = path.dirname(postgresBin);
        const initdbBin = path.join(dir, 'initdb');
        const psqlCandidate = path.join(dir, 'psql');
        if (
            fs.existsSync(initdbBin) &&
            fs.existsSync(psqlCandidate) &&
            (await matchesVersion(initdbBin, ['--version'], PG18_VERSION)) &&
            (await matchesVersion(psqlCandidate, ['--version'], PG18_VERSION))
        ) {
            return { postgresBin, initdbBin, psqlBin: psqlCandidate };
        }
    }
    if (interrupted) {
        throw new Failed(`stopped by ${interrupted}`);
    }
    throw new Failed('PostgreSQL 18 (postgres, initdb, psql) not found together on PATH or in mise postgres installs');
}

async function resolvePnpm() {
    return [await resolveBinary('pnpm', 'node', ['--version'])];
}

const psqlArgs = (sql, target = 'postgres') => [
    '-h', postgres.host,
    '-p', String(postgres.port),
    '-U', 'postgres',
    '-v', 'ON_ERROR_STOP=1',
    '-Atqc', sql,
    target,
];
const psql = (sql, target, options) => command(psqlBin, psqlArgs(sql, target), options);

function pingRedis(target) {
    return new Promise((resolve) => {
        const socket = net.connect(target.port, target.host);
        let reply = '';
        let settled = false;
        const finish = (ok) => {
            if (settled) {
                return;
            }
            settled = true;
            socket.destroy();
            resolve(ok);
        };
        socket.setTimeout(1000, () => finish(false));
        socket.once('error', () => finish(false));
        socket.once('end', () => finish(false));
        socket.once('close', () => finish(false));
        socket.once('connect', () => socket.write('*1\r\n$4\r\nPING\r\n'));
        socket.on('data', (chunk) => {
            reply += chunk;
            if (reply.includes('\r\n')) {
                finish(reply.startsWith('+PONG'));
            }
        });
    });
}

function redisGetDir(target) {
    return new Promise((resolve) => {
        const socket = net.connect(target.port, target.host);
        let buf = Buffer.alloc(0);
        let settled = false;
        const finish = (dir) => {
            if (settled) {
                return;
            }
            settled = true;
            socket.destroy();
            resolve(dir);
        };
        socket.setTimeout(1000, () => finish(null));
        socket.once('error', () => finish(null));
        socket.once('end', () => finish(null));
        socket.once('close', () => finish(null));
        socket.once('connect', () => {
            socket.write('*3\r\n$6\r\nCONFIG\r\n$3\r\nGET\r\n$3\r\ndir\r\n');
        });
        socket.on('data', (chunk) => {
            buf = Buffer.concat([buf, chunk]);
            if (buf.length === 0) {
                return;
            }
            if (buf[0] === 0x2d || buf.subarray(0, 4).equals(Buffer.from('*0\r\n'))) {
                finish(null);
                return;
            }
            const lines = buf.toString('utf8').split('\r\n');
            if (lines.length >= 6 && lines[0] === '*2' && lines[2] === 'dir' && lines[3].startsWith('$')) {
                const len = Number(lines[3].slice(1));
                const valueStart = lines.slice(0, 4).join('\r\n').length + 2;
                const valueEnd = valueStart + len;
                if (buf.length >= valueEnd + 2) {
                    finish(buf.subarray(valueStart, valueEnd).toString('utf8'));
                }
            }
        });
    });
}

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

function withBinaryDir(pathValue, binary) {
    if (!path.isAbsolute(binary)) {
        return pathValue;
    }
    const dir = path.dirname(binary);
    const parts = (pathValue ?? '').split(path.delimiter).filter(Boolean);
    if (parts.includes(dir)) {
        return parts.join(path.delimiter);
    }
    return [...parts, dir].join(path.delimiter);
}

function appEnvironment(url, overrides = {}) {
    const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !OWN_SETTINGS.test(name)));
    return {
        ...inherited,
        PATH: withBinaryDir(inherited.PATH, psqlBin),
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

function spawnLogged(file, args, { env = process.env, cwd = repo, log }) {
    if (interrupted) {
        throw new Failed(`stopped by ${interrupted}`);
    }
    const out = fs.openSync(log, 'a');
    const child = spawn(file, args, {
        cwd,
        env,
        detached: true,
        stdio: ['ignore', out, out],
    });
    fs.closeSync(out);
    const state = { child, error: null };
    child.once('error', (error) => {
        state.error = error;
    });
    return state;
}

function childExited(child) {
    return child.exitCode !== null || child.signalCode !== null;
}

function exitLabel(child) {
    return child.exitCode ?? child.signalCode;
}

async function startWithRetry(list, startOnce) {
    let lastError;
    for (let attempt = 1; attempt <= START_ATTEMPTS; attempt++) {
        if (interrupted) {
            throw new Failed(`stopped by ${interrupted}`);
        }
        try {
            return await startOnce();
        } catch (error) {
            if (!(error instanceof EarlyExit) || attempt === START_ATTEMPTS || interrupted) {
                throw error;
            }
            lastError = error;
            const entry = list.pop();
            if (entry) {
                await stopEntries([entry]);
            }
        }
    }
    throw lastError;
}

async function startPostgres(initdbBin, postgresBin) {
    const pgdata = path.join(scratch, 'pgdata');
    await command(initdbBin, [
        '--no-sync',
        '--encoding=UTF8',
        '--locale=C.UTF-8',
        '-U', 'postgres',
        '--auth=trust',
        '-D', pgdata,
    ]);
    const expectedDataDir = fs.realpathSync(pgdata);
    const log = path.join(scratch, 'postgres.log');
    await startWithRetry(ephemeral, async () => {
        const pgPort = await freePort();
        const started = spawnLogged(postgresBin, [
            '-D', pgdata,
            '-h', '127.0.0.1',
            '-p', String(pgPort),
            '-c', 'listen_addresses=127.0.0.1',
            '-c', 'unix_socket_directories=',
            '-c', 'fsync=off',
            '-c', 'synchronous_commit=off',
            '-c', 'full_page_writes=off',
        ], { log });
        ephemeral.push({ name: 'postgres', child: started.child, log, stopSignal: 'SIGINT', signalGroup: false });
        postgres = { host: '127.0.0.1', port: pgPort };
        await until('postgres', async () => {
            if (started.error) {
                throw new Failed(`postgres did not start: ${started.error.message}`);
            }
            if (childExited(started.child)) {
                throw new EarlyExit(`postgres exited early (${exitLabel(started.child)})`);
            }
            const reply = await finished(psqlBin, psqlArgs('show data_directory')).catch(() => null);
            if (childExited(started.child)) {
                throw new EarlyExit(`postgres exited early (${exitLabel(started.child)})`);
            }
            if (!reply || reply.status !== 0) {
                return false;
            }
            let reportedReal;
            try {
                reportedReal = fs.realpathSync(reply.stdout.trim());
            } catch {
                return false;
            }
            if (reportedReal !== expectedDataDir) {
                throw new EarlyExit(`postgres on port ${pgPort} reports data_directory ${reportedReal}, expected ${expectedDataDir}`);
            }
            return true;
        });
    });
}

async function startRedis(redisBin) {
    const redisDir = path.join(scratch, 'redis');
    fs.mkdirSync(redisDir, { recursive: true });
    const expectedRedisDir = fs.realpathSync(redisDir);
    const log = path.join(scratch, 'redis.log');
    await startWithRetry(ephemeral, async () => {
        const redisPort = await freePort();
        const started = spawnLogged(redisBin, [
            '--bind', '127.0.0.1',
            '--port', String(redisPort),
            '--protected-mode', 'yes',
            '--save', '',
            '--appendonly', 'no',
            '--dir', redisDir,
            '--daemonize', 'no',
        ], { log });
        ephemeral.push({ name: 'redis', child: started.child, log, stopSignal: 'SIGTERM', signalGroup: false });
        redis = { host: '127.0.0.1', port: redisPort };
        await until('redis', async () => {
            if (started.error) {
                throw new Failed(`redis-server did not start: ${started.error.message}`);
            }
            if (childExited(started.child)) {
                throw new EarlyExit(`redis-server exited early (${exitLabel(started.child)})`);
            }
            if (!(await pingRedis(redis))) {
                return false;
            }
            if (childExited(started.child)) {
                throw new EarlyExit(`redis-server exited early (${exitLabel(started.child)})`);
            }
            const reported = await redisGetDir(redis);
            if (childExited(started.child)) {
                throw new EarlyExit(`redis-server exited early (${exitLabel(started.child)})`);
            }
            if (!reported) {
                return false;
            }
            let reportedReal;
            try {
                reportedReal = fs.realpathSync(reported);
            } catch {
                return false;
            }
            if (reportedReal !== expectedRedisDir) {
                throw new EarlyExit(`redis-server on port ${redisPort} reports dir ${reportedReal}, expected ${expectedRedisDir}`);
            }
            return true;
        });
    });
}

async function startServe(name, overrides = {}) {
    return startWithRetry(servers, async () => {
        const port = await freePort();
        const url = `http://127.0.0.1:${port}`;
        const env = appEnvironment(url, overrides);
        const log = path.join(scratch, `${name}.log`);
        const started = spawnLogged('php', ['artisan', 'serve', '--host=127.0.0.1', `--port=${port}`, '--no-reload'], {
            env,
            log,
        });
        servers.push({ name, child: started.child, log, stopSignal: 'SIGTERM', signalGroup: true });
        await until(name, async () => {
            if (started.error) {
                throw new Failed(`php artisan serve (${name}) did not start: ${started.error.message}`);
            }
            if (childExited(started.child)) {
                throw new EarlyExit(`php artisan serve (${name}) exited early (${exitLabel(started.child)})`);
            }
            const status = await fetch(url + '/up', { signal: AbortSignal.timeout(2000) }).then((r) => r.status, () => 0);
            if (childExited(started.child)) {
                throw new EarlyExit(`php artisan serve (${name}) exited early (${exitLabel(started.child)})`);
            }
            return status === 200;
        });
        return { url, env };
    });
}

function groupAlive(pid) {
    try {
        process.kill(-pid, 0);
        return true;
    } catch {
        return false;
    }
}

async function waitForExit(child, timeoutMs) {
    if (child.exitCode !== null || child.signalCode !== null) {
        return;
    }
    await new Promise((resolve) => {
        const timer = setTimeout(resolve, timeoutMs);
        const done = () => {
            clearTimeout(timer);
            resolve();
        };
        child.once('exit', done);
        child.once('close', done);
    });
}

async function stopEntries(entries, timeoutMs = 5000) {
    await Promise.all(entries.map(async ({ child, stopSignal, signalGroup }) => {
        const pid = child.pid;
        if (pid === undefined) {
            return;
        }
        try {
            process.kill(signalGroup ? -pid : pid, stopSignal);
        } catch {}
        await waitForExit(child, timeoutMs);
        if (groupAlive(pid)) {
            try {
                process.kill(-pid, 'SIGKILL');
            } catch {}
            await waitForExit(child, 2000);
        }
    }));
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

        const pgTools = await resolvePostgresTools(!externalPg);
        psqlBin = pgTools.psqlBin;
        const redisBin = externalRedis ? null : await resolveBinary('redis-server', 'redis', ['--version'], REDIS7_VERSION);

        if (externalPg) {
            await psql('select 1');
        } else {
            await startPostgres(pgTools.initdbBin, pgTools.postgresBin);
        }
        if (!externalRedis) {
            await startRedis(redisBin);
        }

        if (!fs.existsSync(path.join(repo, 'vendor', 'autoload.php'))) {
            await command('composer', ['install', '--no-interaction', '--no-progress', '--no-ansi']);
        }
        const pnpm = await resolvePnpm();
        if (!fs.existsSync(path.join(repo, 'node_modules'))) {
            await command(pnpm[0], [...pnpm.slice(1), 'install', '--frozen-lockfile']);
        }
        await command(pnpm[0], [...pnpm.slice(1), 'run', 'build']);

        const setupEnv = appEnvironment('http://127.0.0.1');
        await psql(`create database ${database}`);
        await command('php', ['artisan', 'migrate', '--force', '--no-interaction'], { env: setupEnv });
        await command('php', ['artisan', 'wayofexile:import-castles', path.join(repo, 'e2e', 'castles')], { env: setupEnv });

        const served = await startServe('serve');
        const refusedServed = await startServe('serve-refused', {
            WAYOFEXILE_REFUSED_GROUPS: 'deaths',
            CACHE_PREFIX: redisPrefix + 'refused_',
            WAYOFEXILE_RATE_ROOM_READ_IP_PER_MINUTE: '2',
            WAYOFEXILE_RATE_ROOM_MUTATE_IP_PER_MINUTE: '3',
        });

        const options = {
            env: {
                ...served.env,
                E2E_URL: served.url,
                E2E_REFUSED_URL: refusedServed.url,
                E2E_SCRATCH_DIR: scratch,
                E2E_SHOTS: process.env.E2E_SHOTS ?? path.join(scratchBase, 'wayofexile-web-shots'),
            },
            shown: true,
        };
        await command('node', ['e2e/run.mjs', '--url', served.url, '--refused-url', refusedServed.url, ...extraArgs], options);
        for (const suite of ['war-plan', 'war-rooms', 'war-rooms-ui', 'guilds-and-gear', 'warmap-history', 'prices-delete-meta']) {
            await command('node', [`e2e/${suite}.mjs`, served.url], options);
        }
        code = 0;
    } catch (error) {
        if (!(error instanceof Failed)) {
            throw error;
        }
        console.error(`boot failed: ${error.message}`);
    } finally {
        cleaning = true;
        await stopEntries(servers);
        await stopEntries(ephemeral);
        if (externalPg && postgres) {
            try {
                await psql(`drop database if exists ${database} with (force)`, 'postgres', {
                    env: { ...process.env, PGCONNECT_TIMEOUT: '5' },
                    timeoutMs: 10_000,
                });
            } catch {}
        }
        if (externalRedis && redis) {
            try {
                await forgetRedisKeys(redisPrefix);
            } catch {}
        }
        if ((code !== 0 || interrupted) && (servers.length > 0 || ephemeral.length > 0)) {
            for (const { name, log } of [...servers, ...ephemeral]) {
                if (fs.existsSync(log)) {
                    console.error(`--- ${name}.log ---\n` + fs.readFileSync(log, 'utf8').slice(-4000));
                }
            }
        }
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
