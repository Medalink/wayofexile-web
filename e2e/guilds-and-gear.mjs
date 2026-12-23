import assert from 'node:assert/strict';

const base = new URL(process.argv[2] ?? process.env.E2E_URL);
assert.equal(base.hostname, '127.0.0.1');

const endpoint = (pathname) => new URL(pathname, base).href;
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
    assert.doesNotMatch(text, /invite_hash|token_hash|install_id/);
    checks++;
    return { status: res.status, data };
}

async function htmlReq(pathname, expected = 200) {
    const res = await fetch(endpoint(pathname), {
        headers: { Accept: 'text/html' },
    });
    const text = await res.text();
    assert.equal(res.status, expected, `GET ${pathname} -> ${res.status}`);
    checks++;
    return text;
}

async function registerInstall(label) {
    const res = await jsonReq('/api/v1/installs', {
        method: 'POST',
        body: { appVersion: '0.2.0', platform: 'win32' },
        expected: 201,
    });
    return {
        label,
        installId: res.data.installId,
        token: res.data.token,
        headers: {
            'X-Install-Id': res.data.installId,
            Authorization: `Bearer ${res.data.token}`,
        },
    };
}

function sampleGear(overrides = {}) {
    return {
        ascendancy: 'Stormweaver',
        league: 'Standard',
        sourceUrl: 'https://example.com/builds/storm-spark',
        passiveGraphIds: [101, 202, 303, 404],
        passiveWeaponSets: { '303': 1, '404': 2 },
        equippedItems: [
            {
                slot: 'Weapon',
                name: 'Tempest Spire',
                base: 'Voltaic Staff',
                itemClass: 'Staves',
                rarity: 'Rare',
                itemLevel: 82,
                quality: 20,
                sockets: 'R-R-B',
                corrupted: true,
                enchantMods: ['+10% to Lightning Resistance'],
                implicitMods: ['+24% to Spell Damage'],
                explicitMods: ['+120% increased Spell Damage', '+4 to Level of all Lightning Spell Skills'],
            },
        ],
        equippedSkills: [
            {
                mainSkill: 'Spark',
                level: 20,
                quality: 20,
                weaponSet: 1,
                socketGroupIndex: 1,
                supports: ['Spell Echo', 'Inspiration'],
            },
        ],
        pob: {
            runtimeVersion: '0.14.0',
            activeSkillName: 'Spark',
            dpsMetricLabel: 'Full DPS',
            combinedDps: 84000,
            fullDps: 125000,
            totalGemDps: 142500,
            totalGemDpsIncomplete: false,
            ehp: 48200,
            life: 2400,
            energyShield: 4200,
            mana: 1850,
            spirit: 100,
            armour: 1200,
            evasion: 900,
            blockChance: 28.5,
            physMaxHit: 12400,
            fireRes: 75,
            fireResMax: 75,
            coldRes: 76,
            coldResMax: 75,
            lightningRes: 75,
            lightningResMax: 75,
            chaosRes: 32,
            chaosResMax: 75,
            strength: 95,
            dexterity: 80,
            intelligence: 340,
            movementSpeedMod: 1.25,
            weaponSet: 1,
            weaponSetCount: 2,
            bossMode: 'Pinnacle',
            skillsDps: [
                {
                    index: 1,
                    name: 'Spark',
                    label: 'Spark',
                    enabled: true,
                    calculated: true,
                    active: true,
                    includeInFullDps: true,
                    weaponSet: 1,
                    level: 20,
                    quality: 20,
                    supports: ['Spell Echo', 'Inspiration'],
                    combinedDps: 125000,
                    hitDps: 118000,
                    dotDps: 7000,
                    speed: 4.25,
                    critChance: 38.4,
                    dpsSharePct: 87.7,
                },
            ],
        },
        ...overrides,
    };
}

function syncBody(name, className, level, groups, gear) {
    return {
        schemaVersion: 1,
        appVersion: '0.2.0',
        groups,
        character: {
            name,
            class: className,
            level,
            patch: '0.2.0',
            areaId: 'MapRustbowl',
            areaName: 'Rustbowl',
        },
        areas: {
            visitedAreas: ['MapRustbowl'],
            mapRuns: [],
            mapsCompleted: 12,
            mapAvgSecs: 180,
        },
        deaths: { deaths: 1 },
        ...(gear !== undefined ? { gear } : {}),
    };
}

const alice = await registerInstall('alice');
const bob = await registerInstall('bob');
const carol = await registerInstall('carol');

await jsonReq('/api/v1/guilds', { expected: 401 });

const aliceSync = await jsonReq('/api/v1/upload/sync', {
    method: 'POST',
    headers: alice.headers,
    body: syncBody('GuildTesterA', 'Sorceress', 88, ['areas', 'deaths', 'gear'], sampleGear()),
});
const aliceSlug = aliceSync.data.characterSlug;
assert.ok(aliceSlug);

const aliceDetail = await jsonReq(`/api/v1/public/characters/${aliceSlug}`);
assert.equal(aliceDetail.data.character.gear.ascendancy, 'Stormweaver');
assert.equal(aliceDetail.data.character.gear.equippedItems[0].name, 'Tempest Spire');
assert.equal(aliceDetail.data.character.gear.pob.fullDps, 125000);
assert.equal(aliceDetail.data.character.gear.sourceUrl, 'https://example.com/builds/storm-spark');

const listWithGear = await jsonReq('/api/v1/public/characters');
const aliceSummary = listWithGear.data.characters.find((c) => c.slug === aliceSlug);
assert.equal(aliceSummary.ascendancy, 'Stormweaver');
assert.equal(aliceSummary.dps, 125000);
assert.equal(aliceSummary.dpsLabel, 'Full DPS');
assert.equal(aliceSummary.ehp, 48200);
assert.equal(aliceSummary.fireRes, 75);
assert.equal(aliceSummary.chaosRes, 32);
assert.equal(aliceSummary.equippedItemCount, 1);
assert.equal(aliceSummary.equippedSkillCount, 1);
assert.equal(aliceSummary.passiveCount, 4);

const aliceHtml = await htmlReq(`/characters/${aliceSlug}`);
assert.match(aliceHtml, /href="#gear"/);
assert.match(aliceHtml, /Gear and PoB2 stats/);
assert.match(aliceHtml, /Tempest Spire/);
assert.match(aliceHtml, /Spark/);
assert.match(aliceHtml, /125\.0k/);
assert.match(aliceHtml, /125%/);
assert.match(aliceHtml, /Corrupted/);

const bobGearSync = await jsonReq('/api/v1/upload/sync', {
    method: 'POST',
    headers: bob.headers,
    body: syncBody(
        'GuildTesterB',
        'Ranger',
        81,
        ['areas', 'gear'],
        sampleGear({
            sourceUrl: 'http://insecure.example/nope',
            passiveWeaponSets: {},
            equippedItems: [
                {
                    slot: 'Weapon',
                    name: 'HiddenBowItem',
                    base: 'Dualstring Bow',
                    rarity: 'Rare',
                },
            ],
        }),
    ),
});
const bobSlug = bobGearSync.data.characterSlug;
const bobBeforeScrub = await jsonReq(`/api/v1/public/characters/${bobSlug}`);
assert.equal(bobBeforeScrub.data.character.gear.sourceUrl, undefined);
const bobWeaponSets = bobBeforeScrub.data.character.gear.passiveWeaponSets;
assert.ok(
    bobWeaponSets === undefined || (typeof bobWeaponSets === 'object' && bobWeaponSets !== null && !Array.isArray(bobWeaponSets)),
    'empty passiveWeaponSets must be omitted or an object, not []',
);
assert.equal(bobBeforeScrub.data.character.gear.equippedItems[0].name, 'HiddenBowItem');

await jsonReq('/api/v1/upload/sync', {
    method: 'POST',
    headers: bob.headers,
    body: syncBody(
        'GuildTesterB',
        'Ranger',
        81,
        ['areas', 'gear'],
        sampleGear({
            passiveWeaponSets: { '0': 1 },
        }),
    ),
});
const bobZeroKey = await jsonReq(`/api/v1/public/characters/${bobSlug}`);
assert.equal(Array.isArray(bobZeroKey.data.character.gear.passiveWeaponSets), false);
assert.equal(bobZeroKey.data.character.gear.passiveWeaponSets['0'], 1);

await jsonReq('/api/v1/upload/sync', {
    method: 'POST',
    headers: bob.headers,
    body: syncBody('GuildTesterB', 'Ranger', 81, ['areas']),
});
const bobAfterScrub = await jsonReq(`/api/v1/public/characters/${bobSlug}`);
assert.equal(bobAfterScrub.data.character.gear, undefined);
const bobList = await jsonReq('/api/v1/public/characters');
const bobSummary = bobList.data.characters.find((c) => c.slug === bobSlug);
assert.equal(bobSummary.dps, undefined);
assert.equal(bobSummary.ehp, undefined);
assert.equal(bobSummary.equippedItemCount, undefined);
const bobHtml = await htmlReq(`/characters/${bobSlug}`);
assert.doesNotMatch(bobHtml, /Gear and PoB2 stats/);
assert.doesNotMatch(bobHtml, /HiddenBowItem/);

const tag = 'E2EG';
const created = await jsonReq('/api/v1/guilds', {
    method: 'POST',
    headers: alice.headers,
    body: { name: 'Atlas Watchers E2E', tag, description: 'Private test squad roster.' },
    expected: 201,
});
const slug = created.data.guild.slug;
const firstInvite = created.data.inviteCode;
const aliceMemberId = created.data.myMemberId;
assert.ok(slug && firstInvite && firstInvite.length === 24);
assert.equal(created.data.role, 'owner');
assert.equal(created.data.myRole, 'owner');
assert.equal(created.data.guild.memberCount, 1);
assert.doesNotMatch(JSON.stringify(created.data.guild), new RegExp(firstInvite));

const pubList = await jsonReq(`/api/v1/public/guilds?q=${tag}`);
assert.equal(pubList.data.guilds.length, 1);
assert.equal(pubList.data.guilds[0].slug, slug);
const emptyList = await jsonReq('/api/v1/public/guilds?q=nonexistent-guild-xyz-999');
assert.equal(emptyList.data.guilds.length, 0);

await jsonReq('/api/v1/guilds/join', {
    method: 'POST',
    headers: bob.headers,
    body: { inviteCode: 'bad-invite-code-0000' },
    expected: 403,
});

const bobJoin = await jsonReq('/api/v1/guilds/join', {
    method: 'POST',
    headers: bob.headers,
    body: { inviteCode: firstInvite },
    expected: 201,
});
assert.equal(bobJoin.data.joined, true);
assert.equal(bobJoin.data.role, 'member');
assert.equal(bobJoin.data.myRole, 'member');
assert.equal(bobJoin.data.guild.memberCount, 2);

const bobRejoin = await jsonReq('/api/v1/guilds/join', {
    method: 'POST',
    headers: bob.headers,
    body: { inviteCode: firstInvite },
    expected: 200,
});
assert.equal(bobRejoin.data.joined, false);

const aliceMine = await jsonReq('/api/v1/guilds', { headers: alice.headers });
assert.equal(aliceMine.data.guilds.length, 1);
assert.equal(aliceMine.data.guilds[0].role, 'owner');
assert.equal(aliceMine.data.guilds[0].myRole, 'owner');

const pubDetail = await jsonReq(`/api/v1/public/guilds/${slug}`);
assert.equal(pubDetail.data.guild.memberCount, 2);
assert.equal(pubDetail.data.guild.roster.length, 2);
assert.doesNotMatch(JSON.stringify(pubDetail.data), new RegExp(firstInvite));
const rosterAlice = pubDetail.data.guild.roster.find((c) => c.slug === aliceSlug);
const rosterBob = pubDetail.data.guild.roster.find((c) => c.slug === bobSlug);
assert.equal(rosterAlice.dps, 125000);
assert.equal(rosterAlice.ehp, 48200);
assert.equal(rosterBob.dps, undefined);
assert.equal(rosterBob.ehp, undefined);

const guildsHtml = await htmlReq('/guilds');
assert.match(guildsHtml, /Atlas Watchers E2E/);
assert.match(guildsHtml, /\[E2EG\]/);
assert.match(guildsHtml, />Guilds</);

const guildShowHtml = await htmlReq(`/guilds/${slug}`);
assert.match(guildShowHtml, /GuildTesterA/);
assert.match(guildShowHtml, /GuildTesterB/);
assert.match(guildShowHtml, /125\.0k/);
assert.match(guildShowHtml, /48\.2k/);
assert.doesNotMatch(guildShowHtml, /HiddenBowItem/);

await jsonReq(`/api/v1/guilds/${slug}/invite`, { method: 'POST', headers: bob.headers, expected: 403 });
await jsonReq(`/api/v1/guilds/${slug}/members/${aliceMemberId}`, { method: 'DELETE', headers: bob.headers, expected: 403 });
await jsonReq(`/api/v1/guilds/${slug}/members/${aliceMemberId}`, { method: 'DELETE', headers: alice.headers, expected: 422 });

const rotated = await jsonReq(`/api/v1/guilds/${slug}/invite`, { method: 'POST', headers: alice.headers });
const secondInvite = rotated.data.inviteCode;
assert.ok(secondInvite && secondInvite !== firstInvite);

await jsonReq('/api/v1/guilds/join', {
    method: 'POST',
    headers: carol.headers,
    body: { inviteCode: firstInvite },
    expected: 403,
});
const carolJoin = await jsonReq('/api/v1/guilds/join', {
    method: 'POST',
    headers: carol.headers,
    body: { inviteCode: secondInvite },
    expected: 201,
});
const carolMemberId = carolJoin.data.myMemberId;

await jsonReq(`/api/v1/guilds/${slug}/members/${carolMemberId}`, {
    method: 'DELETE',
    headers: alice.headers,
    expected: 204,
});
const afterKick = await jsonReq(`/api/v1/public/guilds/${slug}`);
assert.equal(afterKick.data.guild.memberCount, 2);

await jsonReq(`/api/v1/guilds/${slug}/leave`, {
    method: 'DELETE',
    headers: alice.headers,
    expected: 204,
});
const afterOwnerLeave = await jsonReq(`/api/v1/public/guilds/${slug}`);
assert.equal(afterOwnerLeave.data.guild.memberCount, 1);
assert.equal(afterOwnerLeave.data.guild.members[0].role, 'owner');

await jsonReq(`/api/v1/guilds/${slug}/leave`, {
    method: 'DELETE',
    headers: bob.headers,
    expected: 204,
});
await jsonReq(`/api/v1/public/guilds/${slug}`, { expected: 404 });

const privacyHtml = await htmlReq('/privacy');
assert.match(privacyHtml, /gear/);
assert.match(privacyHtml, /\/api\/v1\/guilds/);
assert.match(privacyHtml, /\/api\/v1\/public\/guilds/);

console.log('Guilds and gear passed', checks, 'checks.');
