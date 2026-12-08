#!/usr/bin/env node
// Creates the wayofexile-web droplet on DigitalOcean: ssh key, tag, Cloudflare-only firewall, then the droplet.
//
//   node deploy/provision.mjs           create wayofexile-web and sign it in Tailnet Lock
//   node deploy/provision.mjs --plan    print what would be created without modifying anything
//
// Reads do-token, ops_ed25519.pub and tailscale-authkey from WAYOFEXILE_SECRETS
// (default E:/Dev/secrets/wayofexile-web on Windows, ~/.config/wayofexile-web elsewhere).
// Touches only resources named wayofexile-web.
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const args = process.argv.slice(2);
const plan = args.includes('--plan');

const NAME = 'wayofexile-web';
const REGION = 'nyc3';
const SIZE = 's-2vcpu-4gb';
const IMAGE = 'ubuntu-24-04-x64';
const TAG = 'wayofexile-web';
const FIREWALL = 'wayofexile-web';
const KEY_NAME = 'wayofexile-web-ops';

const secrets = process.env.WAYOFEXILE_SECRETS ?? (process.platform === 'win32' ? 'E:/Dev/secrets/wayofexile-web' : join(homedir(), '.config/wayofexile-web'));
const read = async (name) => (await readFile(join(secrets, name), 'utf8')).trim();

const token = await read('do-token');
async function api(method, path, body) {
  const res = await fetch(`https://api.digitalocean.com/v2/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok && res.status !== 404) throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const CIDR_V4 = /^\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2}$/;
const CIDR_V6 = /^[0-9a-f:]+\/\d{1,3}$/i;
const cloudflareRanges = async (family) => {
  const res = await fetch(`https://www.cloudflare.com/ips-${family}`);
  if (!res.ok) throw new Error(`cloudflare ips-${family} returned ${res.status}`);
  const pattern = family === 'v4' ? CIDR_V4 : CIDR_V6;
  const ranges = (await res.text()).split('\n').map((s) => s.trim()).filter(Boolean);
  if (ranges.length === 0 || ranges.some((r) => !pattern.test(r))) {
    throw new Error(`cloudflare ips-${family} returned unexpected content`);
  }
  return ranges;
};

const existing = (await api('GET', 'droplets?per_page=200')).droplets.find((d) => d.name === NAME);
if (existing) {
  console.log(`droplet ${NAME} already exists (id ${existing.id}); nothing to create`);
  process.exit(0);
}

if (plan) {
  console.log(`would create: droplet ${NAME} ${SIZE} ${REGION}, tag ${TAG}, firewall ${FIREWALL} (Cloudflare tcp 80/443 only)`);
  process.exit(0);
}

const publicKey = await read('ops_ed25519.pub');
const userData = (await readFile(join(dirname(fileURLToPath(import.meta.url)), 'cloud-init.yaml'), 'utf8'))
  .replaceAll('__OPS_SSH_PUBKEY__', publicKey)
  .replaceAll('__TAILSCALE_AUTHKEY__', await read('tailscale-authkey'))
  .replaceAll('__HOSTNAME__', NAME);
if (/__[A-Z_]+__/.test(userData)) throw new Error('the cloud-init file still has an unfilled placeholder');

const keys = (await api('GET', 'account/keys?per_page=200')).ssh_keys;
const keyBody = publicKey.split(' ').slice(0, 2).join(' ');
let key = keys.find((k) => k.public_key.split(' ').slice(0, 2).join(' ') === keyBody);
key ??= (await api('POST', 'account/keys', { name: KEY_NAME, public_key: publicKey })).ssh_key;

await api('POST', 'tags', { name: TAG });

const firewalls = (await api('GET', 'firewalls?per_page=200')).firewalls;
if (!firewalls.some((f) => f.name === FIREWALL)) {
  const cfSources = { addresses: [...(await cloudflareRanges('v4')), ...(await cloudflareRanges('v6'))] };
  const everywhere = { addresses: ['0.0.0.0/0', '::/0'] };
  await api('POST', 'firewalls', {
    name: FIREWALL,
    tags: [TAG],
    inbound_rules: [
      { protocol: 'tcp', ports: '80', sources: cfSources },
      { protocol: 'tcp', ports: '443', sources: cfSources },
    ],
    outbound_rules: [
      { protocol: 'tcp', ports: 'all', destinations: everywhere },
      { protocol: 'udp', ports: 'all', destinations: everywhere },
      { protocol: 'icmp', destinations: everywhere },
    ],
  });
}

const { droplet } = await api('POST', 'droplets', {
  name: NAME,
  region: REGION,
  size: SIZE,
  image: IMAGE,
  ssh_keys: [key.id],
  backups: true,
  monitoring: true,
  ipv6: true,
  tags: [TAG],
  user_data: userData,
});
console.log(`created droplet ${droplet.name} id ${droplet.id}; waiting for an address`);

let now;
for (let i = 0; i < 60; i++) {
  await sleep(5000);
  now = (await api('GET', `droplets/${droplet.id}`)).droplet;
  if (now.status === 'active' && now.networks.v4.some((n) => n.type === 'public')) break;
}
if (now?.status !== 'active') throw new Error('the droplet did not become active in 5 minutes');
const ipv4 = now.networks.v4.find((n) => n.type === 'public')?.ip_address;
const ipv6 = now.networks.v6.find((n) => n.type === 'public')?.ip_address;
const priv = now.networks.v4.find((n) => n.type === 'private')?.ip_address;
console.log(JSON.stringify({ id: now.id, name: now.name, size: now.size_slug, status: now.status, ipv4, ipv6, private: priv, tags: now.tags }));

const ownLine = (line) => line.startsWith(NAME) && /^(-\d+)?\./.test(line.slice(NAME.length));
let signed = false;
for (let i = 0; i < 90 && !signed; i++) {
  await sleep(5000);
  let out = '';
  try {
    out = (await run('tailscale', ['lock', 'status'])).stdout;
  } catch (e) {
    out = `${e.stdout ?? ''}`;
  }
  const line = out.split('\n').find((l) => ownLine(l.trimStart()) && /nodekey:[0-9a-f]+/.test(l));
  const nodekey = line?.match(/nodekey:[0-9a-f]+/)?.[0];
  if (nodekey) {
    await run('tailscale', ['lock', 'sign', nodekey]);
    signed = true;
    console.log(`signed ${line.trim().split(/\s+/)[0]} (${nodekey.slice(0, 16)}...) in the tailnet`);
  }
}
if (!signed) throw new Error(`${NAME} did not show up as a locked node; check tailscale-authkey and tailscale lock status`);
