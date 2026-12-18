import { names } from './model.js';
import { stripPlanHash } from './plan-link.js';

const root = '/api/v1/warmap/rooms';
const key = 'warmap-room';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const secret = /^[a-f0-9]{64}$/;
const conflict = 'Room updated by another member. Review the latest state and retry.';
const claimExpired = 'Claim expired. Claim the order again.';

/** @typedef {{roomId:string,memberId:string,memberToken:string,league:string,faction:string}} Session */
/** @typedef {{index:number,x:number,y:number}} Objective */
/** @typedef {{roomId:string,inviteToken:string}} Invite */
/** @typedef {{league:string,faction:string,displayName:string,start:number|null,strategy:string,objectives:Objective[]}} Creation */
/** @typedef {{op:'set_start',start:number|null}|{op:'set_strategy',strategy:string}|{op:'clear_objectives'|'rotate_invite'}} Setting */
/** @typedef {({op:'add_objective'} & Objective)|{op:'remove_objective',index:number}|{op:'reorder_objectives',indices:number[]}} RouteEdit */
/** @typedef {{op:'add_order',castleIndex:number,x:number,y:number,action:'attack'|'mark'|'defend'|'scout'}} NewOrder */
/** @typedef {{op:'assign_order',orderId:string,memberId:string|null}} Assignment */
/** @typedef {{op:'claim_order'|'renew_claim'|'release_claim'|'complete_order'|'reopen_order'|'remove_order',orderId:string}} OrderEdit */
/** @typedef {Setting|RouteEdit|NewOrder|Assignment|OrderEdit} Edit */

function request(path, method, body, token, signal) {
    const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch(root + path, {
        method, headers, body: JSON.stringify(body), cache: 'no-store', redirect: 'error',
        signal: signal ?? AbortSignal.timeout(15000),
    });
}

const api = {
    /** @param {Creation} body */
    create: body => request('', 'POST', body),
    /** @param {Invite} invite @param {string} displayName */
    join: ({ roomId, inviteToken }, displayName) => request('/' + roomId + '/join', 'POST', { inviteToken, displayName }),
    /** @param {Session} session @param {AbortSignal} signal */
    read: ({ roomId, memberToken }, signal) => request('/' + roomId, 'GET', undefined, memberToken, signal),
    /** @param {Session} session @param {number} revision @param {Edit} edit */
    patch: ({ roomId, memberToken }, revision, edit) => request('/' + roomId, 'PATCH', { revision, ...edit }, memberToken),
    /** @param {Session} session */
    close: ({ roomId, memberToken }) => request('/' + roomId, 'DELETE', undefined, memberToken),
    /** @param {Session} session @param {string} id */
    remove: ({ roomId, memberToken }, id) => request('/' + roomId + '/members/' + id, 'DELETE', undefined, memberToken),
};

function parseInvite(hash) {
    if (!hash.startsWith('#room=')) return null;
    const parts = hash.slice(6).split('.');
    const [roomId, inviteToken] = parts;
    return parts.length === 2 && uuid.test(roomId) && secret.test(inviteToken) ? { roomId, inviteToken } : null;
}

function restore() {
    try {
        const s = JSON.parse(sessionStorage.getItem(key));
        if (s && uuid.test(s.roomId) && uuid.test(s.memberId) && secret.test(s.memberToken)
            && names.includes(s.faction) && ['sc', 'hc', 'ssf', 'hcssf'].includes(s.league)) return s;
    } catch {}
    return null;
}

function remember(session) {
    try {
        if (session) sessionStorage.setItem(key, JSON.stringify(session));
        else sessionStorage.removeItem(key);
    } catch {}
}

export function roomClient(state, update, refresh) {
    let session = restore(), invite, inviteToken, room, reader, timer, local;
    let notice = '', busy = false, failures = 0, polling = false;
    const league = () => state.map.data.league.slug;
    const matches = () => !!session && session.league === league();
    const eligible = () => matches() && !state.replaying && !document.hidden;
    const ready = () => eligible() && room && !failures && !busy;

    function cancelRead() {
        clearTimeout(timer);
        reader?.abort();
    }

    function schedule(immediate = false) {
        clearTimeout(timer);
        if (!eligible() || busy) return;
        const delay = Math.min(90000, (9000 + Math.random() * 3000) * 2 ** failures);
        timer = setTimeout(read, immediate ? 0 : delay);
    }

    function sync() {
        if (matches() && room) {
            const { faction, strategy, objectives, checks, anchorIndex, anchorFaction, sharedPlan, planNotice } = state;
            local ??= { faction, strategy, objectives, checks, anchorIndex, anchorFaction, sharedPlan, planNotice };
            const plan = room.plan;
            Object.assign(state, {
                faction: room.faction, anchorIndex: plan.start, anchorFaction: room.faction, strategy: plan.strategy,
                objectives: plan.objectives.map(o => o.index), checks: Object.fromEntries(plan.objectives.map(o => [o.index, o])),
                sharedPlan: null, planNotice: '',
            });
        }
        if (!matches() && local) restoreLocal();
        const next = eligible();
        if (polling === next) return;
        polling = next;
        cancelRead();
        if (polling) schedule(true);
    }

    function restoreLocal() {
        if (local) Object.assign(state, local);
        local = null;
    }

    function forget(message) {
        session = room = inviteToken = null;
        remember(null);
        failures = 0;
        notice = message;
    }

    async function receive(response, signal) {
        if (response.status === 403) {
            notice = session ? 'You don’t have permission to do that. Check the latest orders.'
                : 'Invalid invite. Ask the leader for a new link.';
            return !!session;
        }
        if ([401, 404, 410].includes(response.status)) {
            const message = response.status === 410 ? 'This War Room expired.' : response.status === 404
                ? 'This War Room has closed.' : 'Your membership ended or the room closed.';
            if (session) return forget(message);
            notice = message;
            return;
        }
        if (response.status === 429 || response.status >= 500) throw Error();
        const data = await response.json();
        if (signal?.aborted) return;
        if (!response.ok && !data.room) {
            notice = {
                room_full: 'This room is full.', invalid_start: 'Choose a friendly start or clear it.',
                attack_claimed: 'Another member has claimed this attack.', claim_expired: claimExpired,
            }[data.error] ?? (response.status === 409 ? conflict : 'Check the display name and plan, then retry.');
            return response.status === 409 && !!session;
        }
        room = data.room;
        failures = 0;
        if (data.memberToken) {
            session = {
                roomId: room.id, memberId: data.member.id, memberToken: data.memberToken,
                league: room.league, faction: room.faction,
            };
            remember(session);
            invite = null;
            history.replaceState(history.state, '', stripPlanHash(location.href));
        }
        if (data.inviteToken) inviteToken = data.inviteToken;
        if (response.status === 409) notice = data.error === 'claim_expired' ? claimExpired : conflict;
        if (eligible() && Date.parse(room.latestSnapshotAt) > (Date.parse(state.map.data.meta.sourceUpdatedAt) || 0)) {
            refresh(room.league);
        }
    }

    function disconnected() {
        if (session) failures++;
        notice = session ? '' : 'Unable to connect. Wait a moment and try again.';
    }

    async function read() {
        if (!eligible() || busy) return;
        cancelRead();
        const controller = reader = new AbortController();
        try {
            const response = await api.read(session, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]));
            if (!controller.signal.aborted) await receive(response, controller.signal);
        } catch {
            if (!controller.signal.aborted) disconnected();
        } finally {
            if (!controller.signal.aborted) {
                reader = null;
                update();
                schedule();
            }
        }
    }

    async function mutate(send, leaving = '') {
        if (busy || state.replaying || (session && !ready())) return;
        cancelRead();
        busy = true;
        notice = '';
        update();
        let reload = false;
        try {
            const response = await send();
            if (response.status === 204 && leaving) forget(leaving);
            else if (response.status === 204) reload = true;
            else {
                reload = await receive(response);
            }
        } catch {
            disconnected();
        } finally {
            busy = false;
            update();
            schedule(reload);
        }
    }

    function takeInvite(hash) {
        if (!hash.startsWith('#room=')) return false;
        history.replaceState(history.state, '', stripPlanHash(location.href));
        if (session) {
            notice = 'This tab already has a War Room. Open another invite in a separate tab.';
            return true;
        }
        invite = parseInvite(hash);
        notice = invite ? '' : 'Invalid invite link. Ask the leader for a new link.';
        return true;
    }

    document.addEventListener('visibilitychange', sync);
    window.addEventListener('online', read);
    return {
        sync, restoreLocal, takeInvite, read,
        get notice() { return notice; },
        get joining() { return !!invite; },
        get league() { return session?.league; },
        get active() { return !!matches(); },
        get room() { return matches() ? room : null; },
        get hasOrders() { return !!this.room?.plan.orders.some(o => !o.doneAt && !['missing', 'moved'].includes(o.status)); },
        get localFaction() { return local?.faction ?? state.faction; },
        get memberId() { return session?.memberId; },
        get leader() { return room?.members.some(m => m.id === session?.memberId && m.role === 'leader'); },
        get busy() { return busy; },
        get disconnected() { return failures > 0; },
        get writable() { return !!ready(); },
        get canInvite() { return !!inviteToken; },
        get inviteUrl() {
            if (!inviteToken) return null;
            const link = new URL('/warmap', location.origin);
            link.searchParams.set('league', session.league);
            link.hash = 'room=' + room.id + '.' + inviteToken;
            return link.href;
        },
        cancel() {
            if (busy) return;
            invite = null;
            notice = '';
            update();
        },
        async enter(displayName, link) {
            if (session || state.replaying || busy) return;
            if (link) {
                try { invite = parseInvite(new URL(link, location.href).hash); } catch {}
                if (!invite) {
                    notice = 'Invalid invite link. Ask the leader for a new link.';
                    return update();
                }
            }
            if (!displayName || displayName.length > 24) {
                notice = 'Enter a display name of 1 to 24 characters.';
                return update();
            }
            if (invite) {
                await mutate(() => api.join(invite, displayName));
                if (session && !matches()) refresh(session.league);
                return;
            }
            if (!state.faction) return;
            const objectives = state.objectives.map(index => {
                const c = state.checks[index] ?? state.map.byIndex.get(index);
                return c && { index, x: c.x, y: c.y };
            });
            if (objectives.some(o => !o)) {
                notice = 'Remove missing stops before creating the room.';
                return update();
            }
            await mutate(() => api.create({
                displayName, league: league(), faction: state.faction, start: state.anchorIndex, strategy: state.strategy, objectives,
            }));
        },
        patch(edit) {
            return mutate(() => api.patch(session, room.revision, edit));
        },
        remove(id) {
            return mutate(() => api.remove(session, id), id === session.memberId ? 'You left the War Room.' : '');
        },
        close() {
            return mutate(() => api.close(session), 'War Room closed.');
        },
    };
}
