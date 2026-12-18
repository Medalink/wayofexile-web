import { colors } from './tactical.js';
import { eligibility, markLabel } from './eligibility.js';
import { describeCastleLocation, distanceFrom } from './finder.js';
import { names, origin } from './model.js';

const $ = selector => document.querySelector(selector);
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const num = value => value.toLocaleString();
const strength = c => `<span data-strength="${c.index}"></span>`;
const commanders = c => `<span data-commanders="${c.index}"></span>`;
const date = time => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const owner = name => `<button class="war-owner" data-owner="${escape(name)}">${escape(name)}</button>`;

function tacticalStatus(c) {
    const target = c.suggestedTarget;
    let text = c.relative_strength < .25 ? 'Weak' : '';
    if (c.flipped) text += (text ? ' · ' : '') + 'Flipped in the last hour';
    if (target) text += (text ? ' · ' : '') + `Suggested target #${target.index} ${target.faction}`;
    return text;
}

function castleRow(c, note = '') {
    return `<button class="war-row" data-castle="${c.index}" style="--team:${c.color}">
        <span><i></i><b>#${c.index} ${c.faction}</b> (${c.x}, ${c.y})</span>
        <span>${strength(c)} · ${commanders(c)} commanders${c.flags.UnderAttack ? ' · Siege' : ''}${c.flags.Bloodmoon ? ' · Bloodmoon' : ''}</span>
        <span>${tacticalStatus(c)}</span>${note}</button>`;
}

function events(map, selected) {
    const rows = map.data.events.filter(e => !selected || e.castle_index === selected.index);
    return rows.map(e => `<button class="war-row" style="--team:${map.data.stats.factions[e.to_faction].color}" data-castle="${e.castle_index}" ${map.byIndex.has(e.castle_index) ? '' : 'disabled'}>
        <span><i></i><b>#${e.castle_index} ${escape(e.event_type.replaceAll('_', ' '))}</b> · ${escape(e.to_faction)}</span>
        <span>${escape(e.to_account)} · ${date(e.occurred_at)}</span></button>`).join('')
        || '<p class="muted">No recent events recorded.</p>';
}

function brief(route) {
    if (!route) return '<p>No known route from this start.</p>';
    const launch = route.launchCastle ? '#' + route.launchCastle.index : 'Base Camp';
    const chain = route.path.map(i => `<button data-castle="${i}">#${i}</button>`).join(' → ');
    return `<section class="war-brief">
        <h3>Attack Brief · ${route.hops} ${route.hops === 1 ? 'hop' : 'hops'}</h3>
        <p>From ${launch} · ${route.compass} · ${route.distanceBlocks.toFixed(1)} blocks</p>
        <p>${route.offset}</p>
        <div>${route.launchCastle ? '' : 'Base Camp → '}${chain}</div>
        <p>Target at ${strength(route.target)} · ${commanders(route.target)} commanders</p>
        <p class="muted">From Base Camp (0, 0) · ${route.baseCompass} · ${route.baseDistanceBlocks.toFixed(1)} blocks</p>
    </section>`;
}

function searchResults({ visible, map, plan }) {
    if (!map.castles.length) return '<h2>Castle data unavailable</h2><p>Refresh after the next league update.</p>';
    if (!visible.size) return '<h2>No matching castles</h2><p>Check the owner tag, coordinates or filters.</p>';
    const distance = distanceFrom(plan.anchor ?? origin);
    const matches = [...visible].sort((a, b) => distance(a) - distance(b) || a.index - b.index);
    const rows = matches.map(c => {
        const location = describeCastleLocation(c, map, plan);
        const landmark = location.fromReference ?? 'From Base Camp · ' + location.fromCamp.offsetText;
        return castleRow(c, `<span>${escape(c.account)}</span><span>${escape(landmark)}</span>`);
    });
    return `<h2>${matches.length} ${matches.length === 1 ? 'castle' : 'castles'}</h2>
        <p>Nearest to ${plan.anchor ? '#' + plan.anchor.index : 'Base Camp'} first</p>${rows.join('')}`;
}

function finder(c, map, plan, action) {
    const location = describeCastleLocation(c, map, plan);
    const active = plan.anchor === c;
    const pinText = active ? 'Clear my start' : 'Pin as start';
    return `<section class="war-finder">
        <h3>Find in Game</h3>
        <p class="war-name">${owner(c.account)}'s Castle</p>
        <p>${c.faction} · #${c.index} · ${location.coords}</p>
        <p>From Base Camp (0, 0) · ${location.fromCamp.offsetText}</p>
        ${location.reference ? `<p>${escape(location.fromReference)}</p>` : ''}
        <p>${location.reminder}</p>
        <div class="war-actions">
            <button data-copy="owner">Copy owner</button>
            <button data-copy="directions">Copy directions</button>
            ${action.canAttack ? `<button data-plan>${action.label}</button>` : ''}
            <button data-pin="${c.index}" aria-pressed="${active}" ${action.canPin ? '' : 'disabled'}>
                ${action.canPin ? pinText : 'Friendly castles only'}</button>
        </div>
        <div id="copy-fallback"></div>
    </section>`;
}

function inspect(state) {
    const { selected: c, map, plan, faction, route } = state;
    if (!c) return searchResults(state);
    const action = eligibility(c, faction, map);
    const team = map.data.stats.factions[c.faction];
    const flags = [
        ['UnderAttack', 'shield', action.reason ? 'Siege lock · ' + action.reason : 'Siege lock · Under attack'],
        ['Bloodmoon', 'bloodmoon', 'Bloodmoon drains garrison power over time.'],
        ['Templars', 'templars', 'Templars · Observed modifier'],
    ];
    const badges = flags.filter(([flag]) => c.flags[flag]).map(([, icon, name]) =>
        `<span><img src="/art/warmap/icon-${icon}.webp" alt="">${name}</span>`).join('');
    return `<div class="war-banner" style="--banner:url(/art/warmap/banner-${c.faction.toLowerCase()}.webp);--team:${team.color}">
        <h2 data-banner="${c.faction}">${c.faction} #${c.index}</h2>
        <p>${team.stronghold}</p></div>
        ${finder(c, map, plan, action)}
        <div class="war-badges">
            ${!action.canAttack && faction ? `<strong>${action.label}</strong>` : ''}
            ${badges}${action.canMark ? `<span>${markLabel}</span>` : ''}
        </div>
        <div class="war-strength"><b>${strength(c)} strength</b><span>${commanders(c)} commanders</span></div>
        <progress max="100" data-strength="${c.index}" style="--team:${c.color}" aria-label="Castle strength"></progress>
        <p>${tacticalStatus(c)}</p>
        <p class="muted">Captured ${date(c.captured)}</p>
        ${action.canAttack ? brief(route) : ''}
        <h3>Adjacent castles</h3>
        ${[...c.neighbors].map(n => castleRow(n, n.faction === c.faction ? 'Allied' : 'Enemy')).join('')}
        ${c.uncapturedNeighbors.map(i => `<p>#${i} · ${eligibility(map.byIndex.get(i), faction, map).label}</p>`).join('')}
        <h3>Recent events</h3>${events(map, c)}`;
}

function targets(state) {
    const { plan, faction, route, selected } = state;
    const { anchor, bonus } = plan;
    const start = anchor ? `<p>Start <button data-castle="${anchor.index}">#${anchor.index} (${anchor.x}, ${anchor.y})</button> <button data-pin="${anchor.index}">Clear</button></p>`
        : '<p class="muted">Pin a castle in Inspector to set your start.</p>';
    const mine = state.account.trim() ? `<h3>Your castles (${plan.mine.size})</h3>${[...plan.mine].map(c =>
        eligibility(c, faction, state.map).canPin
            ? `<button data-pin="${c.index}" aria-pressed="${c === anchor}">${c === anchor ? 'Clear' : 'Pin'} #${c.index}</button>`
            : `<button data-castle="${c.index}">View #${c.index}</button>`).join(' ')}` : '';
    if (!faction) return `${mine}${start}<p>Choose your faction to see attackable castles.</p>`;
    const action = eligibility(selected, faction, state.map);
    return `${mine}${start}
        <p><b>${bonus.count} castles · +${bonus.rarity}% rarity</b>${bonus.count < 100 ? ` · +${bonus.gain}% next` : ''}</p>
        ${action.canAttack ? brief(route) : ''}
        ${action.kind === 'locked' ? `<p>#${selected.index} · ${action.label} · ${action.reason}</p>` : ''}
        <h3>${bonus.count ? 'Attackable frontline targets' : 'Nearest targets to Base Camp'}</h3>
        <details><summary>How targets are ranked</summary>
        <p>100 minus strength percentage, minus 10 × log₁₀(commanders + 1), plus 10 for Bloodmoon. Locked enemies are excluded. Higher ranks first.</p>
        <p>Routes follow known connections. GGG does not provide your position or individual loot rolls.</p></details>
        ${plan.targets.map(c => castleRow(c)).join('') || '<p>No attackable castles found.</p>'}`;
}

function feed(map) {
    const { momentum24h: { history, delta }, stats } = map.data;
    const rows = history.map(sample => `<tr><td>${new Date(sample.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
        ${names.map(name => `<td>${sample.counts[name]}</td>`).join('')}</tr>`);
    const momentum = map.data.historical ? '' : `<h2>Territory momentum · 24h</h2>
        ${!delta ? '<p class="muted">Collecting 24 hours of history.</p>' : ''}
        ${history.length > 1 ? `<table><thead><tr><th>Time</th>${names.map(n => `<th style="--team:${stats.factions[n].color}">${n}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>` : ''}`;
    const tactics = map.castles.filter(c => c.flipped || c.relative_strength < .25 || c.suggestedTarget);
    return `${momentum}
        <details><summary>Tactics (${tactics.length})</summary>${tactics.map(c => castleRow(c)).join('')}</details>
        <h3>Top Castle Lords</h3>
        ${stats.topAccounts.map((a, rank) => `<div class="war-lord">${owner(a.account)}<span data-lord="${rank}"></span></div>`).join('') || '<p>No castles held.</p>'}
        <h3>Recent events</h3>${events(map)}`;
}

export function freshness({ meta }) {
    const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(meta.sourceUpdatedAt)) / 60000));
    const delayed = meta.stale || Date.now() - Date.parse(meta.fetchedAt) > 15 * 60000;
    $('#updated').textContent = meta.sourceUpdatedAt
        ? `${delayed ? 'Delayed · ' : ''}Updated ${minutes}m ago` : 'Awaiting castle data';
}

const rankName = (c, rank) => `${c.faction} castle #${c.index}, strength rank ${rank}, ${escape(c.account)}`;

export function standings(map, tactics) {
    const { stats, league } = map.data;
    const total = num(stats.totalCommanders) + ' commanders';
    if ($('#commanders').textContent !== total) $('#commanders').textContent = total;
    document.querySelectorAll('[data-standing]').forEach((row, i) => {
        const ranks = row.querySelector('.ranks');
        const team = stats.factions[row.dataset.standing];
        const html = tactics ? map.tactics.ranks[i].map((c, rank) =>
            `<button data-castle="${c.index}" aria-label="${rankName(c, rank + 1)}" title="${rankName(c, rank + 1)}">#${c.index}</button>`).join('')
            : num(team.commanders) + ' commanders';
        if (ranks.dataset.key !== html) {
            rebuild(ranks, html);
            ranks.dataset.key = html;
        }
    });
    if (tactics) {
        const leaders = $('#leaders div');
        const html = map.tactics.ranks.map(([c], i) => !c ? '' :
            `<button aria-label="${rankName(c, 1)}" style="--ink:${colors[i]}" data-castle="${c.index}">#${c.index}<span>${escape(c.account)}</span>${commanders(c)}</button>`).join('');
        content(leaders, html, map);
    }
    const key = [league.slug, map.data.historical, ...names.map(n => stats.factions[n].castles), map.data.meta.sourceUpdatedAt, map.data.meta.fetchedAt].join('/');
    if ($('#updated').dataset.key === key) return;
    $('#updated').dataset.key = key;
    for (const link of document.querySelectorAll('[data-league]')) {
        if (link.dataset.league === league.slug) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    }
    document.querySelectorAll('[data-standing]').forEach((row, i) => {
        const name = row.dataset.standing;
        const count = stats.factions[name].castles;
        row.querySelector('b').textContent = count;
        const delta = map.data.historical ? null : map.data.momentum24h.delta?.[name];
        row.querySelector('.war-delta').textContent = delta == null ? '' : `${delta > 0 ? '+' : ''}${delta} · 24h`;
        $('.war-share').children[i].style.flexGrow = count;
    });
    $('#sieges').textContent = stats.underAttackCount + ' under attack';
    if (map.data.historical) $('#updated').textContent = 'Historical view';
    else freshness(map.data);
}

function rebuild(panel, html) {
    const focused = document.activeElement;
    const key = panel.contains(focused) && focused.matches('button') ? Object.keys(focused.dataset)[0] : null;
    const selector = key ? '[data-' + key + '="' + CSS.escape(focused.dataset[key]) + '"]'
        : panel.contains(focused) && focused.matches('summary') ? 'summary' : null;
    const index = selector && Array.prototype.indexOf.call(panel.querySelectorAll(selector), focused);
    const expanded = panel.querySelector('details')?.open;
    panel.innerHTML = html;
    if (expanded) panel.querySelector('details')?.setAttribute('open', '');
    if (selector) panel.querySelectorAll(selector)[index]?.focus({ preventScroll: true });
}

function bindValue(node) {
    const { strength, commanders, lord } = node.dataset;
    const index = Number(strength ?? commanders ?? lord);
    let previous, held;
    return map => {
        if (lord !== undefined) {
            const account = map.data.stats.topAccounts[index];
            if (held === account.castles && previous === account.commanders) return;
            held = account.castles;
            previous = account.commanders;
            node.textContent = `${held} held · ${num(previous)} commanders`;
            return;
        }
        const castle = map.byIndex.get(index);
        const value = strength === undefined ? castle.commanders : Math.round(castle.relative_strength * 100);
        if (value === previous) return;
        previous = value;
        if (node.tagName === 'PROGRESS') node.value = value;
        else node.textContent = strength === undefined ? num(value) : value + '%';
    };
}

const rendered = new WeakMap();
function content(panel, html, map) {
    let view = rendered.get(panel);
    if (view?.html !== html) {
        rebuild(panel, html);
        const values = Array.from(panel.querySelectorAll('[data-strength], [data-commanders], [data-lord]'), bindValue);
        view = { html, values };
        rendered.set(panel, view);
    }
    for (const update of view.values) update(map);
}

export function panels(state) {
    if (!$('#intel').hidden) {
        if (!$('#inspect').hidden) content($('#inspect'), inspect(state), state.map);
        if (!$('#attack').hidden) content($('#targets'), targets(state), state.map);
        if (!$('#feed').hidden) content($('#feed'), feed(state.map), state.map);
    }
    for (const button of document.querySelectorAll('[data-faction]')) {
        const active = String(button.dataset.faction === state.faction);
        if (button.getAttribute('aria-pressed') !== active) button.setAttribute('aria-pressed', active);
    }
    const status = `${state.visible.size} / ${state.map.data.meta.totalSlots} castles`;
    if ($('#map-status').textContent !== status) $('#map-status').textContent = status;
}

export function showTab(id) {
    for (const tab of document.querySelectorAll('.war-tabs button')) {
        const active = tab.id === id + '-tab';
        tab.setAttribute('aria-selected', active);
        tab.tabIndex = active ? 0 : -1;
        document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
    }
}
