import { eligibility, markLabel } from './eligibility.js';
import { maxStops } from './routes.js';
import { offsetFrom } from './finder.js';
import { origin } from './model.js';

const badges = {
    actionable: 'Next', conditional: 'Conditional', locked: 'Locked', captured: 'Captured',
    unreachable: 'Unreachable', missing: 'Missing', moved: 'Moved',
};

export function sharedEdit(state, data) {
    const { rooms, map, plan, objectives } = state;
    if (!rooms.writable || !rooms.leader) return;
    const { add, remove, clear, strategy, pin, unpin, up, down } = data;
    if (add !== undefined) {
        const { index, x, y } = map.byIndex.get(Number(add));
        return rooms.patch({ op: 'add_objective', index, x, y });
    }
    if (pin !== undefined || unpin !== undefined) {
        const start = unpin !== undefined || plan.anchor?.index === Number(pin) ? null : Number(pin);
        return rooms.patch({ op: 'set_start', start });
    }
    if (remove !== undefined) return rooms.patch({ op: 'remove_objective', index: Number(remove) });
    if (clear !== undefined) return rooms.patch({ op: 'clear_objectives' });
    if (strategy) return rooms.patch({ op: 'set_strategy', strategy });
    const indices = [...objectives];
    const pos = indices.indexOf(Number(up ?? down));
    const dest = pos + (up !== undefined ? -1 : 1);
    if (pos < 0 || dest < 0 || dest >= indices.length) return;
    [indices[pos], indices[dest]] = [indices[dest], indices[pos]];
    return rooms.patch({ op: 'reorder_objectives', indices });
}

export function stopAction(state, c) {
    if (!state.faction) return '';
    if (state.objectives.includes(c.index)) return `<button data-remove="${c.index}">In route · Remove</button>`;
    if (!eligibility(c, state.faction, state.map).canAttack) return '';
    const full = state.objectives.length >= maxStops;
    return `<button data-add="${c.index}" ${full ? 'disabled' : ''}>${full ? 'Route full' : 'Add stop'}</button>`;
}

export function impact(plan, castle) {
    const split = plan.strategy.get(castle.index);
    return split.isChoke ? `<span class="war-impact">${split.label}</span>` : '';
}

function directions(leg) {
    if (!leg.hops) return leg.cost === 0 ? '<p>On an earlier path.</p>' : '';
    const steps = leg.legSteps.map(({ from, to, compass, distanceBlocks, offsetText }) => {
        const launch = from === origin ? 'Base Camp' : '#' + from.index;
        return `<li>${launch} → <button data-castle="${to.index}">#${to.index}</button>
            · ${compass} · ${distanceBlocks.toFixed(1)} blocks<br>${offsetText}</li>`;
    });
    return `${leg.fromCamp ? '<p>Base Camp estimate · GGG provides no camp connections.</p>' : ''}
        <ol class="war-steps">${steps.join('')}</ol>`;
}

export function brief(route) {
    if (!route) return '<p>No known route from this start.</p>';
    const launch = route.launchCastle ? '#' + route.launchCastle.index : 'Base Camp';
    const offset = offsetFrom(route.points[0], route.target);
    return `<section class="war-brief">
        <h3>Attack Brief · ${route.hops} ${route.hops === 1 ? 'hop' : 'hops'}</h3>
        <p>From ${launch} · ${offset.compass} · ${route.straightDistanceBlocks.toFixed(1)} blocks</p>
        ${directions(route)}</section>`;
}

function stop(state, leg, i) {
    const { index, target, status, expected } = leg;
    const valid = target && !expected;
    const name = valid ? `<button data-castle="${index}">#${index} (${target.x}, ${target.y})</button>` : '#' + index;
    return `<li class="war-stop" data-stop="${index}">
        <div><b>${i + 1}. ${name}</b> <span class="war-status" data-status="${status}">${badges[status]}</span></div>
        ${expected ? `<p>Expected (${expected.x}, ${expected.y}). Remove this stop and check the new layout.</p>` : ''}
        ${status === 'missing' ? '<p>This castle is missing from the current map.</p>' : ''}
        ${valid ? impact(state.plan, target) : ''}
        <div class="war-actions">
            <button data-up="${index}" ${i === 0 ? 'disabled' : ''}>Move up</button>
            <button data-down="${index}" ${i === state.objectives.length - 1 ? 'disabled' : ''}>Move down</button>
            <button data-remove="${index}">Remove</button>
        </div>
        ${leg.hops ? `<details data-leg="${index}" ${leg.conditional ? '' : 'open'}>
            <summary>${leg.hops} ${leg.hops === 1 ? 'hop' : 'hops'} from ${leg.fromCamp ? 'Base Camp · Estimate' : '#' + leg.launchCastle.index}</summary>
            ${directions(leg)}</details>` : directions(leg)}
    </li>`;
}

function routePanel(state) {
    const { summary, objectives, selected, route, strategy, shareUrl } = state;
    const preview = !objectives.length && eligibility(selected, state.faction, state.map).canAttack;
    const warning = summary.legs.some(leg => ['missing', 'moved'].includes(leg.status));
    return `<h3>Route Plan · ${objectives.length}/${maxStops}</h3>
        <div class="war-switch" role="group" aria-label="Route strategy">
            <button data-strategy="easy" aria-pressed="${strategy === 'easy'}">Easiest</button>
            <button data-strategy="short" aria-pressed="${strategy === 'short'}">Fewest stops</button>
        </div>
        ${warning ? '<p role="alert">Map changed. A castle moved or is missing. Check the marked stops before sharing.</p>' : ''}
        ${preview ? `<p>Preview #${selected.index} ${stopAction(state, selected)}</p>${brief(route)}` : ''}
        ${!objectives.length ? '' : `
            <p><b>${summary.totalHops} hops · ${summary.totalEnemyCaptures} captures · +${summary.rarityGain.toFixed(2)}% rarity</b></p>
            <div class="war-actions war-share-actions">
                <button data-share="link" ${shareUrl ? '' : 'disabled'}>Copy link</button>
                <button data-share="callout" ${shareUrl ? '' : 'disabled'}>Copy callout</button>
                <button data-fit-plan>Fit route</button>
                <button data-clear>Clear</button>
            </div>
            <div id="plan-fallback"></div>
            <ol class="war-stops">${summary.legs.map((leg, i) => stop(state, leg, i)).join('')}</ol>`}
        ${objectives.length || preview ? `<p>${summary.preparation}</p>` : ''}`;
}

export function targets(state, castleRow) {
    const { plan, faction, mode, map } = state;
    const { anchor, bonus, invalidStartReason } = plan;
    const start = anchor ? `<p>Start <button data-castle="${anchor.index}">#${anchor.index} (${anchor.x}, ${anchor.y})</button> <button data-pin="${anchor.index}">Clear</button></p>`
        : invalidStartReason ? `<p role="alert">${invalidStartReason} <button data-unpin>Clear start</button></p>`
            : '<p class="muted">Pin a castle in Inspector to set your start.</p>';
    const mine = state.account.trim() ? `<h3>Your castles (${plan.mine.size})</h3>${[...plan.mine].map(c =>
        eligibility(c, faction, map).canPin
            ? `<button data-pin="${c.index}" aria-pressed="${c === anchor}">${c === anchor ? 'Clear' : 'Pin'} #${c.index}</button>`
            : `<button data-castle="${c.index}">View #${c.index}</button>`).join(' ')}` : '';
    const notice = state.planNotice ? `<p role="status">${state.planNotice}</p>` : '';
    if (!faction) return `${notice}${mine}${start}<p>Choose your faction to see attackable castles.</p>`;
    const header = `${notice}${mine}${start}
        <p><b>${bonus.count} castles · +${bonus.rarity}% rarity</b>${bonus.count < 100 ? ` · +${bonus.gain}% next` : ''}</p>
        <div class="war-switch" role="group" aria-label="Battle plan">
            <button data-mode="attack" aria-pressed="${mode === 'attack'}">Attack</button>
            <button data-mode="defend" aria-pressed="${mode === 'defend'}">Defend</button>
        </div>`;
    if (mode === 'defend') return `${header}<h3>Defend and reinforce</h3>
        ${plan.defense.map(({ castle, reason, rarityLoss }) => castleRow(castle,
            `<span class="war-reason">${reason} · ${rarityLoss}% rarity if lost</span>${impact(plan, castle)}`)).join('')
            || '<p>No allied castles to defend.</p>'}`;
    const locked = plan.locked.map(c => castleRow(c, '<span>Locked · Watch only</span>')).join('');
    return `${header}${routePanel(state)}
        <h3>${bonus.count ? 'Attackable frontline targets' : 'Nearest targets to Base Camp · Estimate'}</h3>
        <details data-leg="ranking"><summary>How targets are ranked</summary>
        <p>100 minus strength percentage, minus 10 × log₁₀(commanders + 1), plus 10 for Bloodmoon. Higher ranks first.</p>
        <p>Easiest weighs enemy strength and commanders. Fewest stops counts hops. Both skip locked enemies.</p></details>
        ${plan.targets.map(c => {
            const mark = eligibility(c, faction, map).canMark ? `<span>${markLabel}</span>` : '';
            return `<div class="war-target">${castleRow(c, impact(plan, c) + mark)}${stopAction(state, c)}</div>`;
        }).join('') || '<p>No attackable castles found.</p>'}
        ${locked ? '<h3>Watch only</h3>' + locked : ''}`;
}
