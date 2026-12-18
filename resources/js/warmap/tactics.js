import { canSuggestAttack } from './eligibility.js';

const strongest = (a, b) => b.relative_strength - a.relative_strength || b.commanders - a.commanders || a.index - b.index;
const weakest = (a, b) => a.relative_strength - b.relative_strength || a.commanders - b.commanders || a.index - b.index;
const priority = mark => mark.type === 'flip' || mark.type === 'siege' ? 0 : mark.rank || (mark.type === 'weak' ? 4 : 5);
const byPriority = (a, b) => priority(a) - priority(b) || strongest(a.castle, b.castle);

function markFor(castle) {
    return { castle, type: 'castle', rank: 0 };
}

export function tactics(castles) {
    const ranks = [[], [], []], arrows = [], marks = castles.map(markFor);
    const bySlot = marks.slice(), ordered = castles.slice();
    const routes = castles.map(castle => ({ type: 'arrow', castle, target: null, value: 0 }));
    const targeted = new Uint8Array(castles.length);
    function update(map, flips) {
        for (const group of ranks) group.length = 0;
        arrows.length = 0;
        targeted.fill(0);
        ordered.sort(strongest);
        for (const castle of ordered) {
            const group = ranks[castle.team];
            const mark = bySlot[castle.slot];
            const strength = castle.relative_strength;
            const staffed = castle.commanders > 0;
            castle.flipped = false;
            castle.suggestedTarget = null;
            mark.rank = staffed && group.length < 3 ? group.push(castle) : 0;
            mark.type = castle.flags.UnderAttack ? 'siege' : strength < .25 ? 'weak' : mark.rank ? 'rank' : 'castle';
            if (!staffed || strength < .75) continue;
            const arrow = routes[castle.slot];
            let target;
            for (const enemy of castle.neighbors) {
                if (!canSuggestAttack(castle, enemy) || (target && weakest(enemy, target) >= 0)) continue;
                target = enemy;
            }
            if (!target || strength <= target.relative_strength || targeted[target.slot]) continue;
            targeted[target.slot] = 1;
            castle.suggestedTarget = target;
            arrow.target = target;
            arrow.value = strength - target.relative_strength;
            arrows.push(arrow);
        }
        for (const { index, at } of flips) {
            if (at > map.time || map.time - at >= 3600) continue;
            const castle = map.byIndex.get(index);
            if (!castle) continue;
            castle.flipped = true;
            if (!castle.flags.UnderAttack) bySlot[castle.slot].type = 'flip';
        }
        marks.sort(byPriority);
    }
    return { ranks, marks, arrows, update };
}
