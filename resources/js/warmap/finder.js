import { origin } from './model.js';
import { eligibility } from './eligibility.js';

const bearings = 'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ');
const reminder = 'Try Atlas Search for discovered castles or check the Faction Influence Panel.';

export function distanceFrom(from) {
    return castle => Math.hypot(castle.x - from.x, castle.y - from.y);
}

export function offsetFrom(from, to) {
    const dx = to.x - from.x, dy = to.y - from.y;
    const distanceBlocks = distanceFrom(from)(to);
    const compass = distanceBlocks ? bearings[(Math.round(Math.atan2(dx, dy) * 8 / Math.PI) + 16) % 16] : 'Here';
    const parts = [];
    function add(blocks, direction) {
        if (!blocks) return;
        const count = Math.abs(blocks);
        const unit = parts.length ? '' : count === 1 ? ' block' : ' blocks';
        parts.push(count + unit + ' ' + direction);
    }
    add(dx, dx > 0 ? 'east' : 'west');
    add(dy, dy > 0 ? 'north' : 'south');
    return { compass, distanceBlocks, offsetText: parts.join(', ') || 'Here' };
}

function landmark(castle, map, faction, anchor) {
    if (anchor && anchor !== castle && eligibility(anchor, faction, map).canPin) return anchor;
    const distance = distanceFrom(castle);
    let nearest, shortest = Infinity;
    for (const other of faction ? map.castles : castle.neighbors) {
        if (other === castle || !other.account || (faction && other.faction !== faction)) continue;
        const blocks = distance(other);
        if (blocks > shortest || (blocks === shortest && other.index > nearest.index)) continue;
        shortest = blocks;
        nearest = other;
    }
    return nearest;
}

export function describeCastleLocation(castle, map, { faction, anchor }) {
    const owner = castle.account;
    const inGameName = owner + "'s Castle";
    const coords = `(${castle.x}, ${castle.y})`;
    const fromCamp = offsetFrom(origin, castle);
    const other = landmark(castle, map, faction, anchor);
    const reference = other ? { castle: other, ...offsetFrom(other, castle) } : null;
    const fromReference = reference && `From #${other.index} ${other.account} · ${reference.offsetText}`;
    const directionsText = [
        `${inGameName} · ${castle.faction} #${castle.index} ${coords}`,
        'From Base Camp (0, 0) · ' + fromCamp.offsetText, fromReference, reminder,
    ].filter(Boolean).join(' | ');
    return { inGameName, owner, coords, fromCamp, reference, fromReference, reminder, ownerText: owner, directionsText };
}

const confirmations = new WeakMap();

export async function copyText(text, triggerEl, fallbackContainer) {
    fallbackContainer.replaceChildren();
    try {
        await navigator.clipboard.writeText(text);
        const previous = confirmations.get(triggerEl);
        const label = previous?.label ?? triggerEl.textContent;
        clearTimeout(previous?.timer);
        triggerEl.textContent = 'Copied';
        const timer = setTimeout(() => {
            triggerEl.textContent = label;
            confirmations.delete(triggerEl);
        }, 1600);
        confirmations.set(triggerEl, { label, timer });
    } catch {
        const field = document.createElement('input');
        field.readOnly = true;
        field.value = text;
        field.setAttribute('aria-label', 'Select and copy manually');
        fallbackContainer.replaceChildren(field);
        field.select();
    }
}
