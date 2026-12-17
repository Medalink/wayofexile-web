const strongest = (a, b) => b.relative_strength - a.relative_strength || b.commanders - a.commanders || a.index - b.index;
const weakest = (a, b) => a.relative_strength - b.relative_strength || a.commanders - b.commanders || a.index - b.index;
const priority = mark => mark.type === 'flip' || mark.type === 'siege' ? 0 : mark.rank || (mark.type === 'weak' ? 4 : 5);
const byPriority = (a, b) => priority(a) - priority(b) || strongest(a.castle, b.castle);

function markFor(castle) {
    return { castle, type: 'castle', value: null, rank: 0 };
}

export function tactics(castles) {
    const ranks = [[], [], []], arrows = [], marks = castles.map(markFor);
    const bySlot = marks.slice(), ordered = castles.slice();
    const routes = castles.map(castle => ({ type: 'arrow', castle, target: null, value: 0 }));
    const targeted = new Uint8Array(castles.length);
    function update(map) {
        for (const group of ranks) group.length = 0;
        arrows.length = 0;
        targeted.fill(0);
        ordered.sort(strongest);
        for (const castle of ordered) {
            const group = ranks[castle.team];
            const mark = bySlot[castle.slot];
            const strength = castle.relative_strength;
            mark.rank = group.length < 3 ? group.push(castle) : 0;
            mark.type = castle.flags.UnderAttack ? 'siege' : strength < .25 ? 'weak' : mark.rank ? 'rank' : 'castle';
            mark.value = mark.type === 'weak' ? strength : mark.type === 'rank' ? mark.rank : null;
            if (strength < .75) continue;
            const arrow = routes[castle.slot];
            let target;
            for (const enemy of castle.neighbors) {
                if (enemy.team === castle.team || (target && weakest(enemy, target) >= 0)) continue;
                target = enemy;
            }
            if (!target || strength <= target.relative_strength || targeted[target.slot]) continue;
            targeted[target.slot] = 1;
            arrow.target = target;
            arrow.value = strength - target.relative_strength;
            arrows.push(arrow);
        }
        for (const event of map.data.events) {
            if (event.event_type !== 'flipped') continue;
            const castle = map.byIndex.get(event.castle_index);
            if (!castle || castle.flags.UnderAttack) continue;
            const age = map.time - Date.parse(event.occurred_at) / 1000;
            const mark = bySlot[castle.slot];
            if (age >= 0 && age < 3600 && (mark.type !== 'flip' || age < mark.value)) {
                mark.type = 'flip';
                mark.value = age;
            }
        }
        marks.sort(byPriority);
    }
    return { ranks, marks, arrows, update };
}
