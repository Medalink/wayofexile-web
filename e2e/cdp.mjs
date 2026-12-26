import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const BOOT_MS = 15_000;
const LOAD_MS = 10_000;
const CALL_MS = 15_000;
const POLL_MS = 25;
const ARGUMENTS = [
    '--headless=new',
    ...(process.platform === 'linux' ? ['--use-angle=swiftshader'] : []),
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-features=NetworkPrediction,Preconnect',
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

export function scratchRoot() {
    if (process.env.E2E_SCRATCH_DIR) {
        fs.mkdirSync(process.env.E2E_SCRATCH_DIR, { recursive: true });
        return process.env.E2E_SCRATCH_DIR;
    }
    for (const dir of ['/data/ai/scratch', '/data/medalink/scratch']) {
        try {
            fs.accessSync(dir, fs.constants.W_OK);
            return dir;
        } catch {}
    }
    return os.tmpdir();
}

export function browserCommand(explicit) {
    if (explicit) {
        return explicit;
    }
    if (process.platform === 'win32') {
        return 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
    }
    return 'chromium';
}

function killTree(pid) {
    if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
        return;
    }
    try {
        process.kill(-pid, 'SIGKILL');
    } catch {
        try {
            process.kill(pid, 'SIGKILL');
        } catch {}
    }
}

const SIGNAL_EXIT = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };
const activeBrowsers = new Set();
let signalsBound = false;

function onSignal(signal) {
    for (const browser of [...activeBrowsers]) {
        browser.stopNow();
    }
    process.exit(SIGNAL_EXIT[signal]);
}

function bindSignals() {
    if (signalsBound) {
        return;
    }
    signalsBound = true;
    for (const signal of Object.keys(SIGNAL_EXIT)) {
        process.on(signal, onSignal);
    }
}

function unbindSignals() {
    if (!signalsBound || activeBrowsers.size > 0) {
        return;
    }
    signalsBound = false;
    for (const signal of Object.keys(SIGNAL_EXIT)) {
        process.off(signal, onSignal);
    }
}

export class Browser {
    #child;
    #port;
    #scratch;
    #stopped = false;
    #onExit = () => this.stopNow();

    constructor(child, port, scratch) {
        this.#child = child;
        this.#port = port;
        this.#scratch = scratch;
        activeBrowsers.add(this);
        bindSignals();
        process.on('exit', this.#onExit);
    }

    static async start(command) {
        const scratch = fs.mkdtempSync(path.join(scratchRoot(), `wayofexile-web-browser-${process.pid}-`));
        const profile = path.join(scratch, 'profile');
        fs.mkdirSync(profile, { recursive: true });
        const port = await freePort();
        const child = spawn(
            command,
            [...ARGUMENTS, `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'],
            {
                stdio: 'ignore',
                detached: process.platform !== 'win32',
                windowsHide: true,
            },
        );
        const browser = new Browser(child, port, scratch);
        let refused = null;
        child.on('error', (error) => (refused = error));
        const deadline = Date.now() + BOOT_MS;
        while (Date.now() < deadline && child.exitCode === null && child.signalCode === null && !refused) {
            try {
                const list = await fetch(`http://127.0.0.1:${port}/json/list`, {
                    signal: AbortSignal.timeout(CALL_MS),
                }).then((response) => response.json());
                if (Array.isArray(list)) {
                    return browser;
                }
            } catch {
                await sleep(POLL_MS);
            }
        }
        browser.stopNow();
        if (refused) {
            throw new Error(`browser ${command} failed to start: ${refused.message}`);
        }
        throw new Error(`browser ${command} did not answer on port ${port}`);
    }

    async open(url, { width = 1280, height = 800 } = {}) {
        const target = await fetch(`http://127.0.0.1:${this.#port}/json/new?url=about:blank`, {
            method: 'PUT',
            signal: AbortSignal.timeout(CALL_MS),
        }).then((response) => response.json());
        const tab = new Tab(target);
        await tab.connect();
        await Promise.all(['Runtime', 'Page', 'Log', 'Network'].map((domain) => tab.send(`${domain}.enable`)));
        await tab.send('Emulation.setDeviceMetricsOverride', {
            width,
            height,
            deviceScaleFactor: 1,
            mobile: width < 600,
        });
        await tab.navigate(url);
        return tab;
    }

    stopNow() {
        if (this.#stopped) {
            return;
        }
        this.#stopped = true;
        activeBrowsers.delete(this);
        unbindSignals();
        process.off('exit', this.#onExit);
        if (this.#child.pid !== undefined) {
            killTree(this.#child.pid);
        }
        try {
            fs.rmSync(this.#scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        } catch {}
    }
}

class Tab {
    #target;
    #socket;
    #lastId = 0;
    #waiting = new Map();
    #loaded;
    #requests = new Map();
    problems = [];

    constructor(target) {
        this.#target = target;
    }

    connect() {
        return new Promise((resolve, reject) => {
            const ws = new WebSocket(this.#target.webSocketDebuggerUrl);
            this.#socket = ws;
            ws.addEventListener('open', () => resolve(), { once: true });
            ws.addEventListener('error', () => reject(new Error('CDP WebSocket connection failed')), { once: true });
            ws.addEventListener('message', (event) => this.#onMessage(JSON.parse(String(event.data))));
        });
    }

    #onMessage(msg) {
        if (msg.id !== undefined) {
            const pending = this.#waiting.get(msg.id);
            if (!pending) {
                return;
            }
            this.#waiting.delete(msg.id);
            if (msg.error) {
                pending.reject(new Error(`${msg.error.message} (${msg.error.code})`));
            } else {
                pending.resolve(msg.result ?? {});
            }
            return;
        }

        if (msg.method === 'Page.loadEventFired') {
            this.#loaded?.();
            return;
        }
        if (msg.method === 'Runtime.exceptionThrown') {
            const text = msg.params?.exceptionDetails?.exception?.description
                ?? msg.params?.exceptionDetails?.text
                ?? 'uncaught exception';
            this.problems.push(`exception: ${text}`);
            return;
        }
        if (msg.method === 'Log.entryAdded' && msg.params?.entry?.level === 'error') {
            const entry = msg.params.entry;
            if (!entry.url?.endsWith('/favicon.ico')) {
                this.problems.push(`log: ${entry.text}${entry.url ? ` ${entry.url}` : ''}`);
            }
            return;
        }
        if (msg.method === 'Network.requestWillBeSent') {
            this.#requests.set(msg.params.requestId, msg.params.request.url);
            return;
        }
        if (msg.method === 'Network.responseReceived') {
            const status = msg.params?.response?.status ?? 0;
            const url = msg.params?.response?.url ?? '';
            if (status >= 400 && !url.endsWith('/favicon.ico')) {
                this.problems.push(`http ${status}: ${url}`);
            }
            return;
        }
        if (msg.method === 'Network.loadingFailed') {
            const url = this.#requests.get(msg.params.requestId) ?? 'unknown';
            if (!url.endsWith('/favicon.ico')) {
                this.problems.push(`load failed (${msg.params.errorText}): ${url}`);
            }
        }
    }

    send(method, params = {}) {
        const id = ++this.#lastId;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.#waiting.delete(id);
                reject(new Error(`CDP call timed out: ${method}`));
            }, CALL_MS);
            this.#waiting.set(id, {
                resolve: (value) => {
                    clearTimeout(timer);
                    resolve(value);
                },
                reject: (err) => {
                    clearTimeout(timer);
                    reject(err);
                },
            });
            this.#socket.send(JSON.stringify({ id, method, params }));
        });
    }

    async navigate(url) {
        const waitLoad = new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(`page load timed out: ${url}`)), LOAD_MS);
            this.#loaded = () => {
                clearTimeout(timer);
                this.#loaded = null;
                resolve();
            };
        });
        await this.send('Page.navigate', { url });
        await waitLoad;
        await this.evaluate('document.fonts.ready.then(() => true)');
    }

    async evaluate(expression) {
        const result = await this.send('Runtime.evaluate', {
            expression,
            awaitPromise: true,
            returnByValue: true,
        });
        if (result.exceptionDetails) {
            throw new Error(result.exceptionDetails.text ?? 'evaluate failed');
        }
        return result.result?.value;
    }

    async overflow(width) {
        return await this.evaluate(`Math.max(0, Math.ceil(document.documentElement.scrollWidth - ${width}))`);
    }

    async screenshot({ fullPage = true } = {}) {
        let clip;
        if (fullPage) {
            const metrics = await this.send('Page.getLayoutMetrics');
            const rect = metrics.cssContentSize ?? metrics.contentSize;
            clip = { x: 0, y: 0, width: Math.ceil(rect.width), height: Math.min(12000, Math.ceil(rect.height)), scale: 1 };
        }
        const { data } = await this.send('Page.captureScreenshot', {
            format: 'png',
            captureBeyondViewport: fullPage,
            ...(clip ? { clip } : {}),
        });
        return Buffer.from(data, 'base64');
    }

    async close() {
        try {
            this.#socket?.close();
        } catch {}
        try {
            const origin = new URL(this.#target.webSocketDebuggerUrl);
            await fetch(`http://${origin.host}/json/close/${this.#target.id}`, {
                signal: AbortSignal.timeout(3000),
            });
        } catch {}
    }
}
