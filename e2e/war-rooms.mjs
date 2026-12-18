import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const base = new URL(process.argv[2] ?? process.env.E2E_URL);
assert.equal(base.hostname, '127.0.0.1');
const rooms = new URL('/api/v1/warmap/rooms', base).href;
let requests = 0;

async function request(url, method, expected, token, body) {
    const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetch(url, { method, headers, body: JSON.stringify(body) });
    const cache = response.headers.get('cache-control')?.split(/,\s*/);
    assert.ok(cache?.includes('private') && cache.includes('no-store'));
    if (response.status === 429) assert.ok(Number(response.headers.get('retry-after')) > 0);
    const data = response.status === 204 ? {} : await response.json();
    const statuses = [expected].flat();
    assert.ok(statuses.includes(response.status), [method, body?.op, response.status, data.error, data.message].join(' '));
    assert.doesNotMatch(JSON.stringify(data), /invite_hash|token_hash|inviteHash|tokenHash/);
    assert.doesNotMatch(JSON.stringify(data.room ?? {}), /inviteToken|memberToken/);
    if (response.status !== 201) assert.ok(!data.memberToken);
    if (response.status !== 201 && body?.op !== 'rotate_invite') assert.ok(!data.inviteToken);
    requests++;
    return { ...data, status: response.status };
}

const ally = { index: 0, x: -2, y: 12 };
const target = { index: 1, x: -8, y: 14 };
const launch = { league: 'sc', faction: 'Ezomyte', displayName: '  Leader  ', start: 0, objectives: [target, ally] };
const create = (fields = {}, status = 201) => request(rooms, 'POST', status, null, { ...launch, ...fields });
await create({ displayName: 'name\n' }, 422);
await create({ displayName: 'x'.repeat(25) }, 422);
await create({ strategy: '' }, 422);
await create({ start: '' }, 422);
await create({ objectives: '' }, 422);
await create({ objectives: [''] }, 422);
await create({ displayName: 'x'.repeat(8192) }, 413);
await create({ objectives: [target, target] }, 422);
await create({ objectives: [{ ...target, index: '1' }] }, 422);
await create({ start: 1 }, 422);
await create({ objectives: Array.from({ length: 9 }, (_, index) => ({ ...target, index })) }, 422);
const leader = await create();
assert.ok(Math.abs(Date.parse(leader.room.expiresAt) - Date.now() - 72 * 3600000) < 15000);
const url = rooms + '/' + leader.room.id;
if (process.env.E2E_REFUSED_URL) {
    const limited = new URL(new URL(url).pathname, process.env.E2E_REFUSED_URL);
    assert.equal(limited.hostname, '127.0.0.1');
    await request(limited, 'GET', 200, leader.memberToken);
    await request(limited, 'GET', 401, 'invalid');
    await request(limited, 'GET', 429);
    await request(limited, 'PATCH', 401, 'invalid');
    await request(limited, 'DELETE', 401);
    await request(limited, 'PATCH', 401);
    await request(limited, 'DELETE', 429, 'invalid');
}
const get = (who = leader, status = 200) => request(url, 'GET', status, who?.memberToken);
const join = (inviteToken, status = 201, displayName = 'Scout') =>
    request(url + '/join', 'POST', status, null, { inviteToken, displayName });
const close = (who, status = 204) => request(url, 'DELETE', status, who.memberToken);
const remove = (who, member, status = 204) => request(url + '/members/' + member.member.id, 'DELETE', status, who.memberToken);
const patchAt = (who, revision, op, fields, status) =>
    request(url, 'PATCH', status, who.memberToken, { revision, op, ...fields });
let revision = leader.room.revision;
async function patch(who, op, fields = {}, status = 200) {
    const result = await patchAt(who, revision, op, fields, status);
    if (status === 200) {
        assert.equal(result.room.revision, ++revision);
        assert.equal(result.room.expiresAt, leader.room.expiresAt);
    }
    return result;
}

assert.equal(leader.member.displayName, 'Leader');
assert.equal(leader.member.role, 'leader');
assert.ok(leader.memberToken && leader.inviteToken && leader.memberToken !== leader.inviteToken);
assert.equal(revision, 1);
assert.equal(leader.room.plan.version, 1);
assert.equal(leader.room.plan.snapshotAt, leader.room.latestSnapshotAt);
assert.deepEqual(leader.room.plan.objectives.map(o => o.status), ['active', 'captured']);
await get(null, 401);
await get({ memberToken: leader.inviteToken }, 401);
await join('wrong', 403);
const member = await join(leader.inviteToken);
assert.ok(member.memberToken && !member.inviteToken);
assert.equal(member.member.role, 'member');
const stale = await patch(leader, 'clear_objectives', {}, 409);
assert.equal(stale.error, 'stale_revision');
assert.deepEqual(stale.room, member.room);
revision = member.room.revision;
const other = await create({ league: 'hc', start: null });
assert.equal(other.room.latestSnapshotAt, null);
assert.equal(other.room.plan.objectives[0].status, 'missing');
await get(other, 401);
await request(rooms + '/' + other.room.id, 'DELETE', 204, other.memberToken);
await close(member, 403);
await remove(member, leader, 403);
await remove(leader, leader, 422);
await patch(member, 'clear_objectives', {}, 403);
await patch(member, 'rotate_invite', {}, 403);
await patch(leader, 'replace_plan', {}, 422);
await patch(leader, 'clear_objectives', { plan: {} }, 422);
await patch(leader, 'set_start', { start: '' }, 422);
await patch(leader, 'set_start', { start: null });
await patch(leader, 'set_start', { start: 1 }, 422);
await patch(leader, 'set_start', { start: 0 });
await patch(leader, 'set_strategy', { strategy: 'short' });
await patch(leader, 'add_objective', ally, 422);
await patch(leader, 'add_objective', { index: 2, x: 0, y: 0 });
await patch(leader, 'reorder_objectives', { indices: [0, 1, 1] }, 422);
const sorted = await patch(leader, 'reorder_objectives', { indices: [2, 1, 0] });
assert.deepEqual(sorted.room.plan.objectives.map(o => o.status), ['moved', 'active', 'captured']);
assert.equal(sorted.room.plan.strategy, 'short');
await patch(leader, 'remove_objective', { index: 2 });
await patch(leader, 'clear_objectives');
assert.deepEqual((await get()).room.plan.objectives, []);

const attack = { castleIndex: target.index, x: target.x, y: target.y, action: 'attack' };
await patch(member, 'add_order', attack, 403);
await patch(leader, 'add_order', attack);
const pair = await patch(leader, 'add_order', attack);
const [a, b] = pair.room.plan.orders.map(({ id }) => ({ orderId: id }));
const race = await Promise.all([patchAt(leader, revision, 'claim_order', a, [200, 409]), patchAt(member, revision, 'claim_order', b, [200, 409])]);
const won = race.find(r => r.status === 200);
const lost = race.find(r => r.status === 409);
assert.equal(lost.error, 'stale_revision');
assert.deepEqual(lost.room, won.room);
revision = won.room.revision;
const free = won === race[0] ? b : a;
assert.equal((await patch(member, 'claim_order', free, 409)).error, 'attack_claimed');
await patch(member, 'assign_order', { ...a, memberId: member.member.id }, 403);
await patch(leader, 'assign_order', { ...a, memberId: other.member.id }, 422);
const assigned = await patch(leader, 'assign_order', { ...a, memberId: member.member.id });
const [claimed, available] = assigned.room.plan.orders;
assert.equal(claimed.memberId, member.member.id);
assert.equal(available.memberId, null);
assert.ok(Math.abs(Date.parse(claimed.claimedUntil) - Date.now() - 600000) < 15000);
await delay(1100);
const renewed = await patch(member, 'renew_claim', a);
assert.ok(renewed.room.plan.orders[0].claimedUntil > claimed.claimedUntil);
const done = await patch(member, 'complete_order', a);
assert.ok(done.room.plan.orders[0].doneAt);
assert.equal(done.room.plan.orders[0].claimedUntil, null);
await patch(leader, 'claim_order', b);
await patch(member, 'reopen_order', a);
await patch(member, 'release_claim', b, 403);
await patch(member, 'complete_order', b, 403);
await patch(leader, 'assign_order', { ...b, memberId: null });
await patch(member, 'claim_order', a);
if (process.env.E2E_REFUSED_URL) {
    const { DB_HOST, DB_PORT, DB_USERNAME, DB_DATABASE } = process.env;
    assert.match(DB_DATABASE, /^wayofexile_e2e_[0-9a-f]{8}$/);
    const updated = execFileSync('psql', [
        '-XAtq', '-h', DB_HOST, '-p', DB_PORT, '-U', DB_USERNAME, '-d', DB_DATABASE,
        '-v', 'ON_ERROR_STOP=1', '-v', 'room=' + leader.room.id,
    ], {
        input: `UPDATE warmap_rooms SET plan = jsonb_set(plan, '{orders,0,claimedUntil}', '"2000-01-01T00:00:00Z"')
                WHERE id = :'room' RETURNING id;`,
        encoding: 'utf8',
    });
    assert.equal(updated.trim(), leader.room.id);
    for (const op of ['renew_claim', 'release_claim', 'complete_order']) {
        const expired = await patch(member, op, a, 409);
        assert.equal(expired.error, 'claim_expired');
        assert.equal(expired.room.revision, revision);
        assert.equal(expired.room.plan.orders[0].memberId, null);
        assert.equal(expired.room.plan.orders[0].claimedUntil, null);
    }
    await patch(member, 'claim_order', a);
}
await patch(member, 'release_claim', a);
assert.equal((await patch(member, 'renew_claim', a, 409)).error, 'claim_expired');
assert.equal((await patch(leader, 'renew_claim', a, 409)).error, 'claim_expired');
await patch(leader, 'remove_order', b);
for (let i = 1; i < 24; i++) await patch(leader, 'add_order', { ...attack, action: 'scout' });
await patch(leader, 'add_order', attack, 422);

const rotated = await patch(leader, 'rotate_invite');
assert.ok(rotated.inviteToken && rotated.inviteToken !== leader.inviteToken);
await join(leader.inviteToken, 403);
const guest = await join(rotated.inviteToken);
revision = guest.room.revision;
await patch(guest, 'claim_order', a);
await remove(guest, guest);
await get(guest, 401);
assert.equal((await get()).room.plan.orders[0].memberId, null);
await remove(leader, member);
await get(member, 401);
const seats = await Promise.all(Array.from({ length: 12 }, (_, i) => join(rotated.inviteToken, [201, 409], 'Friend ' + i)));
assert.equal(seats.filter(r => r.error === 'room_full').length, 1);
assert.equal((await get()).room.members.length, 12);
await close(leader);
await get(leader, 401);
await join(rotated.inviteToken, 404);
console.log('War Rooms passed', requests, 'HTTP responses, including concurrent claims and joins.');
