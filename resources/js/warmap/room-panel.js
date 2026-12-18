import { copyText, offsetFrom } from './finder.js';
import { origin } from './model.js';
import { formatCallout } from './plan-link.js';

const actions = { attack: 'Attack', mark: 'Mark of Silas', defend: 'Defend', scout: 'Scout' };
const statuses = {
    active: 'Active', captured: 'Captured', lost: 'Lost', locked: 'Siege locked',
    under_attack: 'Under attack', bloodmoon: 'Bloodmoon', moved: 'Moved', missing: 'Missing',
};
const button = (op, label, disabled = false) =>
    `<button data-room="${op}" ${disabled ? 'disabled' : ''}>${label}</button>`;
const status = o => statuses[o.status] + (o.bloodmoon && o.status !== 'bloodmoon' ? ' · Bloodmoon' : '');
const member = (room, id) => room.members.find(m => m.id === id)?.displayName;
const name = text => {
    const span = document.createElement('span');
    span.textContent = text;
    return span.innerHTML;
};

function entry(joining) {
    return `<h2>${joining ? 'Join War Room' : 'War Room'}</h2>
        <p>Share a route and castle orders with up to 12 players. Rooms expire after 3 days.</p>
        <label for="room-name">Display name</label>
        <input id="room-name" required maxlength="24" autocomplete="off">
        ${joining ? `<div class="war-actions">${button('join', 'Join War Room')}${button('cancel', 'Cancel')}</div>`
        : `<p id="room-prompt">Choose your faction below to create a room.</p>
            <div class="war-actions">${button('create', 'Create War Room')}</div>
            <details><summary>Join with invite link</summary>
                <label for="room-link">Invite link</label>
                <input id="room-link" type="url" autocomplete="off" spellcheck="false">
                <div class="war-actions">${button('join', 'Join War Room')}</div>
            </details>`}`;
}

function assignment(room, order, blocked) {
    const options = room.members.map(m => `<option value="${m.id}" ${order.memberId === m.id ? 'selected' : ''}>${name(m.displayName)}</option>`);
    return `<div class="war-actions">
        <select aria-label="Assign order on #${order.castleIndex}">
            <option value="">Unassigned</option>${options.join('')}
        </select>${button('assign_order', blocked || order.memberId ? 'Reassign' : 'Assign')}</div>`;
}

function orderRow(client, o) {
    const { room, leader, memberId } = client;
    const mine = o.memberId === memberId;
    const blocked = o.action === 'attack' && room.plan.orders.some(other =>
        other.action === 'attack' && o.castleIndex === other.castleIndex && other.id !== o.id && other.claimedUntil);
    const controls = [];
    if (o.doneAt && (mine || leader)) controls.push(button('reopen_order', 'Reopen'));
    if (!o.doneAt && !o.memberId) controls.push(button('claim_order', blocked ? 'Attack claimed' : 'Claim', blocked));
    if (mine && o.claimedUntil) {
        controls.push(button('renew_claim', 'Renew'), button('release_claim', 'Release'), button('complete_order', 'Done'));
    }
    if (leader) controls.push(button('remove_order', 'Remove order'));
    const owner = member(room, o.memberId);
    const time = o.claimedUntil && new Date(o.claimedUntil).toLocaleTimeString();
    const target = ['moved', 'missing'].includes(o.status) ? '#' + o.castleIndex
        : `<button data-castle="${o.castleIndex}">#${o.castleIndex}</button>`;
    return `<li class="war-stop" data-order="${o.id}">
        <b>${actions[o.action]} ${target}</b> · ${status(o)}
        <p>${o.doneAt ? 'Done' : time ? 'Claimed until ' + time : 'Open'}${owner ? ' · ' + name(owner) : ''}</p>
        <fieldset>${leader && !o.doneAt ? assignment(room, o, blocked) : ''}
            ${controls.length ? `<div class="war-actions">${controls.join('')}</div>` : ''}</fieldset>
    </li>`;
}

function active({ rooms: client, selected }) {
    const { room, leader } = client;
    const orders = room.plan.orders;
    const roster = room.members.map(m => `<li class="war-lord" data-seat="${m.id}">
        <span>${name(m.displayName)}${m.id === client.memberId ? ' (you)' : ''}${m.role === 'leader' ? ' · Leader' : ''}</span>
        ${leader && m.id !== client.memberId ? `<fieldset>${button('remove', 'Remove')}</fieldset>` : ''}</li>`);
    const issue = selected ? `<fieldset class="war-actions">
        <select aria-label="Order for castle #${selected.index}" id="order-action">
            ${Object.entries(actions).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}
        </select>${button('add_order', 'Issue on #' + selected.index, orders.length >= 24)}</fieldset>`
        : '<p>Select a castle on the map to issue an order.</p>';
    return `<h2>War Room</h2>
        <p>${room.league.toUpperCase()} · ${room.faction} · ${room.members.length}/12 · <strong id="room-status"></strong></p>
        <p>Expires ${new Date(room.expiresAt).toLocaleString()} · 3 days after creation</p>
        ${leader ? `<fieldset class="war-actions">
            ${client.canInvite ? button('invite', 'Copy invite') : ''}${button('rotate_invite', 'Rotate invite')}
            ${button('close', 'Close room')}</fieldset>`
            : `<p>The leader edits the shared route.</p><fieldset>${button('leave', 'Leave room')}</fieldset>`}
        <div class="war-actions">${button('callout', 'Copy squad callout')}</div>
        <div id="room-fallback"></div>
        <h3>Squad orders · ${orders.length}/24</h3>
        ${leader ? issue : ''}
        ${orders.length ? `<p>Claims last 10 minutes. Castle status comes from the live map.</p>
            <details id="room-orders" open><summary>Castle orders</summary>
                <ol class="war-stops">${orders.map(o => orderRow(client, o)).join('')}</ol></details>` : '<p>No orders yet.</p>'}
        <details id="room-roster"><summary>Squad roster (${room.members.length})</summary>
            <ul class="war-stops">${roster.join('')}</ul></details>`;
}

function squadCallout(state) {
    const room = state.rooms.room;
    const orders = room.plan.orders.filter(o => !o.doneAt).map(o => {
        const who = member(room, o.memberId);
        const direction = ['missing', 'moved'].includes(o.status) ? '' : ' from camp ' + offsetFrom(origin, o).offsetText;
        return `${actions[o.action]} #${o.castleIndex}${direction} · ${status(o)}${who ? ' · ' + who : ''}`;
    });
    const route = state.objectives.length ? formatCallout(state, state.summary, state.map, state.shareUrl ?? '') : room.faction;
    return [room.league.toUpperCase(), ...orders, route].join(' | ');
}

let previous;
export function renderRoom(state) {
    const client = state.rooms;
    const panel = document.querySelector('#war-room');
    const statusText = state.replaying ? 'Replay · Read-only' : client.disconnected ? 'Disconnected' : 'Live';
    let html = '';
    if (!client.league) html = entry(client.joining);
    else if (!client.active) html = button('return', 'Return to ' + client.league.toUpperCase() + ' room');
    else if (client.room) html = active(state);
    else html = '<h2>War Room</h2><p id="room-status"></p>';
    if (html !== previous) {
        const expanded = panel.querySelector('#room-roster')?.open;
        const collapsed = panel.querySelector('#room-orders')?.open === false;
        const focused = document.activeElement;
        const op = focused.dataset.room;
        const row = focused.closest('[data-order]')?.dataset.order;
        const action = panel.querySelector('#order-action')?.value;
        const displayName = panel.querySelector('#room-name')?.value;
        panel.innerHTML = `<div role="status" id="room-notice"></div>${html}
            <div class="war-actions" id="room-retry">${button('retry', 'Reconnect')}</div>`;
        previous = html;
        if (collapsed && panel.querySelector('#room-orders')) panel.querySelector('#room-orders').open = false;
        if (expanded && panel.querySelector('#room-roster')) panel.querySelector('#room-roster').open = true;
        if (action && panel.querySelector('#order-action')) panel.querySelector('#order-action').value = action;
        if (displayName && panel.querySelector('#room-name')) panel.querySelector('#room-name').value = displayName;
        const scope = row ? panel.querySelector(`[data-order="${row}"]`) : panel;
        if (op) scope?.querySelector(`[data-room="${op}"]`)?.focus({ preventScroll: true });
    }
    const status = panel.querySelector('#room-status');
    const connection = client.room || client.disconnected || state.replaying ? statusText : 'Connecting…';
    if (status && status.textContent !== connection) status.textContent = connection;
    const notice = panel.querySelector('#room-notice');
    const message = client.notice || (!client.league && state.replaying ? 'Replay · Read-only' : '');
    if (notice.textContent !== message) {
        notice.textContent = message;
        if (message) panel.parentElement.scrollTop = 0;
    }
    panel.querySelector('#room-retry').hidden = !client.disconnected || state.replaying || !client.active;
    for (const field of panel.querySelectorAll('fieldset')) field.disabled = !client.writable;
    for (const button of panel.querySelectorAll('[data-room="join"],[data-room="create"]')) {
        button.disabled = state.replaying || client.busy || (button.dataset.room === 'create' && !state.faction);
    }
    const prompt = panel.querySelector('#room-prompt');
    if (prompt) prompt.hidden = !!state.faction;
}

export function bindRoom(state, refresh) {
    const panel = document.querySelector('#war-room');
    const client = state.rooms;
    panel.addEventListener('click', event => {
        const button = event.target.closest('[data-room]');
        if (!button || button.matches(':disabled')) return;
        const op = button.dataset.room;
        const fallback = panel.querySelector('#room-fallback');
        if (op === 'cancel') return client.cancel();
        if (op === 'return') return refresh(client.league);
        if (op === 'retry') return client.read();
        if (op === 'create' || op === 'join') {
            const input = panel.querySelector('#room-name');
            const link = op === 'join' && panel.querySelector('#room-link');
            if (!input.reportValidity()) return;
            if (link && !link.value.trim()) return link.focus();
            return client.enter(input.value.trim(), link ? link.value.trim() : null);
        }
        if (op === 'callout') return copyText(squadCallout(state), button, fallback);
        if (!client.writable) return;
        if (op === 'invite') return copyText(client.inviteUrl, button, fallback);
        if (op === 'close') return client.close();
        if (op === 'leave') return client.remove(client.memberId);
        if (op === 'remove') return client.remove(button.closest('[data-seat]').dataset.seat);
        if (op === 'rotate_invite') {
            fallback.replaceChildren();
            return client.patch({ op });
        }
        if (op === 'add_order') {
            const { index: castleIndex, x, y } = state.selected;
            return client.patch({ op, castleIndex, x, y, action: panel.querySelector('#order-action').value });
        }
        const row = button.closest('[data-order]');
        const orderId = row.dataset.order;
        if (op === 'assign_order') return client.patch({ op, orderId, memberId: row.querySelector('select').value || null });
        return client.patch({ op, orderId });
    });
}
