import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { Browser, browserCommand } from './cdp.mjs';

const base = new URL(process.argv[2] ?? process.env.E2E_URL);
assert.equal(base.hostname, '127.0.0.1');
const url = new URL('/warmap?league=sc', base).href;
const browsers = [];
const control = op => `[data-room="${op}"]`;
const node = selector => `document.querySelector(${JSON.stringify(selector)})`;
const roomText = node('#war-room') + '.innerText';
const status = node('#room-status') + '?.textContent';
const orders = 'document.querySelectorAll("[data-order]").length';
const roomLoaded = 'performance.getEntriesByType("resource").some(r => r.name.includes("/warmap/rooms/") && r.responseStatus === 200)';
const stops = 'Array.from(document.querySelectorAll("[data-stop]"), b => b.dataset.stop).join(",")';

async function player() {
    const browser = await Browser.start(browserCommand(process.env.E2E_BROWSER));
    browsers.push(browser);
    const tab = await browser.open('about:blank');
    await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await tab.send('Browser.setPermission', { permission: { name: 'clipboard-write' }, setting: 'denied', origin: base.origin });
    const read = expression => tab.evaluate(expression);
    const wait = async (expression, timeout = 19000) => {
        const deadline = Date.now() + timeout;
        while (!await read(expression)) {
            if (Date.now() > deadline) {
                console.error(await read(roomText), tab.problems);
                assert.fail('Timed out waiting for ' + expression);
            }
            await delay(80);
        }
    };
    const click = async selector => {
        await wait(`${node(selector)}?.offsetWidth && !${node(selector)}.matches(':disabled')`);
        await read(node(selector) + '.click()');
    };
    const set = (selector, text) => read(`${node(selector)}.value = ${JSON.stringify(text)}`);
    const room = op => click(control(op));
    const inspect = async index => {
        await set('#castle-search', '#' + index);
        await read(`(() => {
            const input = document.querySelector('#castle-search');
            input.dispatchEvent(new Event('input'));
            input.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter'}));
            input.value = '';
            input.dispatchEvent(new Event('input'));
        })()`);
        assert.equal(await read(node('#inspect [data-pin]') + '.dataset.pin'), String(index));
    };
    const copy = async op => {
        await room(op);
        await wait(`!!${node('#room-fallback input')}`);
        return read(node('#room-fallback input') + '.value');
    };
    const size = async stage => {
        for (const width of [1280, 768, 390]) {
            await tab.send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width < 600 });
            await read('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
            const result = await read(`(() => {
                const visible = [...document.querySelectorAll('body *')].filter(el =>
                    el.getClientRects().length && !el.closest('.sr-only') &&
                    [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()));
                const minText = Math.min(...visible.map(el => parseFloat(getComputedStyle(el).fontSize)));
                const small = visible.filter(el => parseFloat(getComputedStyle(el).fontSize) < 14).map(el => el.tagName + '.' + el.className);
                const tiny = [...document.querySelectorAll('#war-room :is(input,select,summary,button)')].filter(el =>
                    el.offsetWidth && (el.offsetWidth < 44 || el.offsetHeight < 44)).map(el => el.outerHTML.slice(0,80));
                const overflow = Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth,
                    ...[...document.querySelectorAll('#attack,#war-room')].map(el => el.scrollWidth - el.clientWidth));
                return { minText, small, tiny, overflow };
            })()`);
            console.log(stage, width, 'minText', result.minText, 'overflow', result.overflow);
            assert.deepEqual(result.small, []);
            assert.equal(result.overflow, 0);
            if (width < 960) assert.deepEqual(result.tiny, []);
        }
    };
    const network = offline => tab.send('Network.emulateNetworkConditions', {
        offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
    });
    const issue = async (action, count) => {
        await set('#order-action', action);
        await room('add_order');
        await wait(orders + ' === ' + count);
    };
    const plan = async () => {
        if (await read(node('#intel') + '.hidden')) await click('#collapse');
        await click('#attack-tab');
    };
    return { tab, read, wait, click, set, room, inspect, copy, size, network, issue, plan };
}

try {
    const leader = await player();
    const friend = await player();
    await leader.tab.navigate(url);
    assert.ok(await leader.read(node('#intel') + '.hidden'));
    await leader.plan();
    await leader.size('create');
    assert.ok(await leader.read(node(control('create')) + '.disabled'));
    await leader.click('[data-faction=Ezomyte]');
    await leader.inspect(0);
    await leader.click('#inspect [data-pin]');
    await leader.inspect(92);
    await leader.click('#inspect [data-add]');
    await leader.set('#room-name', 'Leader');
    await leader.room('create');
    await leader.wait(status + ' === "Live"');
    const link = await leader.copy('invite');
    assert.ok(link.startsWith(url + '#room='));
    const secret = new URL(link).hash.split('.')[1];
    assert.equal(secret.length, 64);
    assert.ok(!await leader.read(`JSON.stringify([sessionStorage,localStorage]).includes('${secret}')`));
    await friend.tab.navigate(link);
    await friend.size('join');
    await friend.set('#room-name', 'Scout <one>');
    await friend.room('join');
    await friend.wait(status + ' === "Live"');
    assert.equal(await friend.read('location.hash'), '');
    assert.equal(await friend.read(stops), '92');
    assert.deepEqual(await friend.read('Array.from(document.querySelectorAll(".war-tabs button"), el => el.innerText)'), ['Inspector', 'Attack Plan', 'War Feed']);
    assert.equal(await friend.read('document.querySelectorAll(".war-stage canvas:not([hidden])").length'), 2);
    assert.ok(await friend.read(node('[data-pin="0"]') + '.disabled'));
    assert.ok(await friend.read(node('[data-strategy=short]') + '.disabled'));
    assert.equal(await friend.read(node(control('close'))), null);
    await leader.click('[data-strategy=short]');
    await leader.wait(roomText + '.includes("Room updated by another member. Review the latest state and retry.")');
    assert.ok(leader.tab.problems.some(p => p.startsWith('http 409:')));
    assert.ok(await leader.read(roomText + '.includes("2/12")'));
    await leader.click('[data-strategy=short]');
    await leader.wait(node('[data-strategy=short]') + '.ariaPressed === "true"');
    await leader.inspect(3);
    await leader.click('#inspect [data-add]');
    await leader.wait(stops + ' === "92,3"');
    await leader.issue('attack', 1);
    await leader.issue('mark', 2);
    await leader.inspect(0);
    await leader.plan();
    await leader.issue('defend', 3);
    await friend.wait(orders + ' === 3');
    assert.equal(await friend.read(stops), '92,3');
    assert.ok(await friend.read(node('[data-strategy=short]') + '.ariaPressed === "true"'));
    await leader.click('#room-roster summary');
    assert.ok(await leader.read(roomText + '.includes("Scout <one>")'));
    await leader.size('active leader');
    await friend.size('active member');
    await friend.room('claim_order');
    const claimed = node('[data-order] p') + '.innerText';
    await friend.wait(claimed + '.includes("Claimed until")');
    const before = await friend.read(claimed);
    await delay(1100);
    await friend.room('renew_claim');
    await friend.wait(claimed + ' !== ' + JSON.stringify(before));
    const membership = await friend.read('sessionStorage.getItem("warmap-room")');
    assert.ok(membership);
    await friend.read(`(() => {
        performance.clearResourceTimings();
        const button = document.querySelector('[data-room="renew_claim"]');
        button.dataset.room = 'rotate_invite';
        button.click();
        button.dataset.room = 'renew_claim';
    })()`);
    await friend.wait(`${roomText}.includes("permission") || !sessionStorage.getItem("warmap-room")`);
    assert.ok(await friend.read('sessionStorage.getItem("warmap-room")') === membership);
    await friend.wait(roomLoaded, 5000);
    assert.ok(friend.tab.problems.some(p => p.startsWith('http 403:')));
    const callout = await friend.copy('callout');
    for (const part of ['Attack #3', 'Mark of Silas', 'Defend #0', 'from camp', '#92']) assert.ok(callout.includes(part), part);
    assert.ok(!callout.includes(secret));
    for (const p of [leader, friend]) {
        const privateSession = await p.read(`(() => {
            const s = JSON.parse(sessionStorage.getItem('warmap-room'));
            return s.memberToken.length === 64 && !JSON.stringify(localStorage).includes(s.memberToken)
                && !location.href.includes(s.memberToken) && !${JSON.stringify(callout)}.includes(s.memberToken);
        })()`);
        assert.ok(privateSession);
    }
    await friend.room('complete_order');
    await friend.wait(claimed + '.startsWith("Done")');
    await leader.wait(claimed + '.startsWith("Done")');
    await leader.click('#replay');
    await leader.wait(status + ' === "Replay · Read-only"');
    for (const selector of [control('add_order'), control('rotate_invite'), control('close'), '[data-clear]']) {
        assert.ok(await leader.read(node(selector) + '.matches(":disabled")'), selector);
    }
    await leader.click('#live');
    await leader.click('[data-league=hc]');
    await leader.wait(`!!${node(control('return'))}`);
    assert.equal(await leader.read(stops), '');
    assert.equal(await leader.read(orders), 0);
    await leader.room('return');
    await leader.wait(stops + ' === "92,3"');
    await leader.network(true);
    await leader.wait(status + ' === "Disconnected"');
    assert.equal(await leader.read(orders), 3);
    assert.ok(await leader.read(node(control('add_order')) + '.matches(":disabled")'));
    assert.ok(await leader.read(node('[data-clear]') + '.disabled'));
    await leader.network(false);
    await leader.read(node(control('retry')) + '?.click()');
    await leader.wait(status + ' === "Live"');
    await leader.tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await leader.tab.navigate(url);
    assert.equal(await leader.read('matchMedia("(prefers-reduced-motion: reduce)").matches'), false);
    assert.equal(await leader.read(node('#replay') + '.ariaPressed'), 'false');
    await leader.wait(roomLoaded, 5000);
    await leader.plan();
    await leader.wait(status + ' === "Live"');
    assert.equal(await leader.read('performance.getEntriesByType("resource").some(r => r.name.includes("/warmap/replay"))'), false);
    assert.equal(await leader.read(stops), '92,3');
    assert.equal(await leader.read(node(control('invite'))), null);
    await leader.room('rotate_invite');
    const next = await leader.copy('invite');
    assert.ok(next !== link && next.startsWith(url + '#room='));
    await friend.room('leave');
    await friend.wait(roomText + '.includes("You left")');
    assert.equal(await friend.read(stops), '');
    await friend.tab.navigate('about:blank');
    await friend.tab.navigate(link);
    await friend.set('#room-name', 'Scout');
    await friend.room('join');
    await friend.wait(roomText + '.includes("Invalid invite")');
    await friend.room('cancel');
    assert.equal(await friend.read('location.hash'), '');
    await friend.click('#war-room summary');
    await friend.set('#room-link', next);
    await friend.room('join');
    await friend.wait(status + ' === "Live"');
    await leader.room('close');
    await leader.wait(roomText + '.includes("War Room closed")');
    assert.equal(await leader.read(stops), '92');
    await friend.wait(roomText + '.includes("room closed")');
    assert.ok(friend.tab.problems.some(p => p.startsWith('http 403:')));
    assert.ok(friend.tab.problems.some(p => p.startsWith('http 401:')));
    for (const p of [leader, friend]) {
        assert.equal(await p.read('sessionStorage.getItem("warmap-room")'), null);
        assert.deepEqual(p.tab.problems.filter(p => p.startsWith('exception:')), []);
    }
    await friend.tab.navigate(new URL('/privacy', base).href);
    assert.ok(await friend.read('document.body.innerText.includes("3 days after creation")'));
    await friend.size('privacy');
    console.log('War Room UI passed in two isolated Chrome profiles.');
} finally {
    for (const browser of browsers) browser.stopNow();
}
