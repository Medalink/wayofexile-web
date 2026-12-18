import assert from 'node:assert/strict';
import { Browser, browserCommand } from './cdp.mjs';

const base = process.argv[2] ?? process.env.E2E_URL;
const browser = await Browser.start(browserCommand(process.env.E2E_BROWSER));
const url = base + '/warmap?league=sc';
const split = 'Splits Ezomyte into groups of 11 and 1';

async function exercise(width) {
    const tab = await browser.open('about:blank', { width });
    const read = expression => tab.evaluate(expression);
    const click = async selector => assert.equal(await read(`(() => {
        const button = document.querySelector('${selector}');
        if (!button?.offsetWidth || button.disabled) return false;
        button.click();
        return true;
    })()`), true, selector);
    const waitFor = async expression => {
        const deadline = Date.now() + 6000;
        while (!await read(expression)) {
            assert.ok(Date.now() < deadline, expression);
            await new Promise(resolve => setTimeout(resolve, 40));
        }
    };
    const inspect = async index => {
        await read(`(() => {
            const input = document.querySelector('#castle-search');
            input.value = '#${index}';
            input.dispatchEvent(new Event('input'));
            input.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter'}));
            input.value = '';
            input.dispatchEvent(new Event('input'));
        })()`);
        assert.equal(await read("document.querySelector('#inspect [data-pin]')?.dataset.pin"), String(index));
    };
    const stops = () => read("[...document.querySelectorAll('[data-stop]')].map(el => Number(el.dataset.stop))");
    const path = () => read("[...document.querySelectorAll('.war-stop:first-child .war-steps button')].map(el => Number(el.dataset.castle))");
    const copy = async kind => {
        await click('[data-share=' + kind + ']');
        await waitFor("!!document.querySelector('#plan-fallback input')");
        return read("document.querySelector('#plan-fallback input').value");
    };
    try {
        await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
        await tab.send('Browser.setPermission', { permission: { name: 'clipboard-write' }, setting: 'denied', origin: base });
        await tab.navigate(url);
        await read("localStorage.removeItem('warmap-prefs')");
        await tab.navigate(url);
        if (await read("document.querySelector('#intel').hidden")) await click('#collapse');
        await click('#attack-tab');
        await click('[data-faction=Ezomyte]');
        await read("document.querySelector('#my-account').value = 'LocalOnly#1234'");
        await read("document.querySelector('#my-account').dispatchEvent(new Event('input'))");
        await inspect(0);
        assert.ok(await read("document.querySelector('#inspect').innerText.includes('" + split + "')"));
        await click('#inspect [data-pin]');
        await inspect(92);
        assert.ok(await read("!!document.querySelector('#inspect .war-brief')"));
        await click('#inspect [data-add]');
        assert.deepEqual(await path(), [34, 21, 60, 73, 64, 95, 98, 92]);
        await click('[data-strategy=short]');
        assert.deepEqual(await path(), [34, 21, 56, 57, 30, 62, 92]);
        await inspect(3);
        await click('#inspect [data-add]');
        assert.deepEqual(await stops(), [92, 3]);
        assert.equal(await read("document.querySelector('[data-stop=\"3\"] .war-status').innerText"), 'Conditional');
        await click('[data-up="3"]');
        assert.deepEqual(await stops(), [3, 92]);
        await click('[data-down="3"]');
        await inspect(1);
        const land = await read(`(async () => {
            const stage = document.querySelector('.war-stage');
            stage.scrollIntoView({ block: 'center' });
            await new Promise(requestAnimationFrame);
            const rect = stage.getBoundingClientRect();
            return { x: rect.left + 8, y: rect.top + 12 };
        })()`);
        for (const type of ['mousePressed', 'mouseReleased']) {
            await tab.send('Input.dispatchMouseEvent', { type, ...land, button: 'left', clickCount: 1 });
        }
        assert.equal(await read("!!document.querySelector('#inspect [data-pin]')"), false);
        await inspect(1);
        await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
        assert.equal(await read("!!document.querySelector('#inspect [data-pin]')"), false);
        await click('#attack-tab');
        assert.deepEqual(await stops(), [92, 3]);
        assert.ok(await read("document.querySelector('#tactical-summary').hidden"));
        await tab.navigate(url);
        if (await read("document.querySelector('#intel').hidden")) await click('#collapse');
        await click('#attack-tab');
        assert.deepEqual(await stops(), [92, 3]);
        assert.deepEqual(await path(), [34, 21, 56, 57, 30, 62, 92]);
        if (width <= 768) {
            assert.deepEqual(await read(`[...document.querySelectorAll('#targets button')]
                .filter(b => b.offsetWidth && (b.offsetHeight < 44 || b.offsetWidth < 44)).map(b => b.innerText)`), []);
        }
        await click('[data-mode=defend]');
        assert.deepEqual(await read("[...document.querySelectorAll('#targets .war-row')].slice(0,3).map(el => +el.dataset.castle)"), [50, 86, 91]);
        assert.ok(await read("document.querySelector('#targets').innerText.includes('" + split + "')"));
        assert.ok(await read("document.querySelector('.war-reason').innerText.includes('-0.25%')"));
        await click('[data-mode=attack]');
        const link = await copy('link');
        assert.ok(link.startsWith(url + '#plan=v1.Ezomyte.0.92-3.short.'));
        assert.ok(!link.includes('LocalOnly'));
        const callout = await copy('callout');
        assert.ok(callout.includes('#92 postyour#4429 (-5,0) from #0') && callout.includes('west') && callout.includes(link));
        assert.ok(!callout.includes('LocalOnly'));
        assert.equal(await tab.overflow(width), 0);
        await click('[data-remove="3"]');
        assert.deepEqual(await stops(), [92]);
        await click('[data-clear]');
        assert.deepEqual(await stops(), []);
        await tab.navigate('about:blank');
        await tab.navigate(link);
        assert.deepEqual(await stops(), [92, 3]);
        assert.deepEqual(await path(), [34, 21, 56, 57, 30, 62, 92]);
        assert.equal(await read("document.querySelector('[data-league=hc]').hash"), '');
        await read("location.hash = location.hash.replace('-5_0', '9_9')");
        await waitFor("!!document.querySelector('[data-status=moved]')");
        assert.ok(await read("document.querySelector('[data-share=link]').disabled"));
        await read("location.hash = '#plan=v1.Ezomyte.0.79.short'");
        await waitFor("!!document.querySelector('[data-status=missing]')");
        await read("location.hash = '#plan=v1.Ezomyte.0.0-92.short'");
        await waitFor("!!document.querySelector('[data-status=captured]')");
        await read("location.hash = '#plan=v1.Ezomyte.3.92.short'");
        await waitFor("!!document.querySelector('[data-status=unreachable]')");
        await read("location.hash = '#plan=v1.Ezomyte.-.1-2-3-4-5-6-7-8.easy'");
        await waitFor("document.querySelectorAll('[data-stop]').length === 8");
        assert.ok(await read("!!document.querySelector('.war-target [data-add]:disabled')"));
        await read("location.hash = '#plan=v1.Ezomyte.0.92-92.short'");
        await waitFor("document.querySelector('#targets').innerText.includes('Invalid plan link')");
        await read(`location.hash = '${new URL(link).hash}'`);
        await waitFor("!!document.querySelector('[data-status=conditional]')");
        await click('[data-league=hc]');
        await waitFor("!!document.querySelector('[data-league=hc][aria-current]')");
        assert.deepEqual(await stops(), []);
        assert.equal(await read('location.hash'), '');
        await tab.navigate(link);
        await click('#replay');
        await waitFor("!document.querySelector('#replay-controls').hidden");
        for (const hash of ['#room=example', new URL(link).hash]) {
            await read(`history.replaceState(null, '', '${hash}')`);
            await click('#copy-link');
            await waitFor("!!document.querySelector('#replay-fallback input')");
            const replay = new URL(await read("document.querySelector('#replay-fallback input').value"));
            assert.ok(replay.searchParams.has('t'));
            assert.equal(replay.hash, '');
        }
        assert.equal(await tab.overflow(width), 0);
        assert.deepEqual(tab.problems, []);
        console.log('War Map routes, defense, links and replay passed at', width);
    } catch (error) {
        console.error(tab.problems, await read("document.querySelector('#targets')?.innerText.slice(0,500)"));
        throw error;
    } finally {
        await tab.close();
    }
}

try {
    for (const width of [1280, 768, 390]) await exercise(width);
} finally {
    browser.stopNow();
}
