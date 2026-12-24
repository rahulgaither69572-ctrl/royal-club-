// Roles, the team, support messages, rounds, notes and the settings of the club
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const totp = require('../server/totp');
const t = require('./support');

const PASSWORD = crypto.randomBytes(12).toString('hex');
const who = {}; // role -> cookie
async function call(path, body, cookie = who.owner) {
    const res = await fetch(`http://${t.base}/api/${path}`, {
        method: body ? 'POST' : 'GET', headers: { ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) }, body: body && JSON.stringify(body)
    });
    const data = await res.json();
    return { ...data, given: data.code, code: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const invite = (username, role, cookie) => call('admin/team/invite', { username, role, reason: 'test' }, cookie);
const accept = (username, code) => call('admin/setup', { username, code, password: PASSWORD }, null);
async function connectApp(cookie) {
    const { secret } = await call('admin/2fa/start', {}, cookie);
    assert.equal((await call('admin/2fa/enable', { code: totp.codeAt(secret, totp.currentStep()) }, cookie)).code, 200);
    return cookie;
}
async function hire(username, role) {
    const { given } = await invite(username, role);
    const made = await accept(username, given);
    assert.deepEqual([made.code, made.role], [200, role]);
    return connectApp(made.cookie);
}
const pid = async p => (await t.db.query('SELECT player_id FROM users WHERE id = $1', [p.id])).rows[0].player_id;
const CLUB = { maintenance: false, notice: '', contact: '', register: true, spin: true, signupChips: 10000, referralChips: 2000, chipsPerDay: 10000 };
const setClub = (change, cookie) => call('admin/club', { ...CLUB, ...change, reason: 'test' }, cookie);

test.before(async () => {
    await t.start({ start: 250, show: 200 });
    who.owner = (await t.makeAdmin('boss', PASSWORD)).cookie;
    who.manager = await hire('manu', 'manager');
    who.support = await hire('sia', 'support');
});
test.after(() => t.stop());

test('each role reaches its own part and nothing more', async () => {
    const p = await t.player();
    const id = await pid(p);
    const hand = crypto.randomUUID();
    const routes = [
        ['support', 'support'], ['support', `support/${id}`], ['support', 'users'], ['support', `users/${id}`], ['support', `users/${id}/ledger`], ['support', 'rounds'], ['support', 'security'],
        ['support', `hands/${hand}`], ['support', `support/${id}`, { text: 'x' }], ['support', `support/${id}/done`, {}], ['support', `users/${id}/notes`, { text: '' }], ['support', `users/${id}/logout`, {}],
        ['manager', 'dashboard'], ['manager', 'reports'], ['manager', 'reports/games.csv'], ['manager', 'games'], ['manager', 'suspicious'], ['manager', 'club'],
        ['manager', 'games/mines', {}], ['manager', `users/${id}/status`, {}], ['manager', `users/${id}/chips`, {}], ['manager', `users/${id}/reset-code`, {}],
        ['owner', 'log'], ['owner', 'team'], ['owner', 'club', {}], ['owner', 'team/invite', {}], ['owner', 'team/invite/cancel', {}], ['owner', 'team/manu', {}]
    ];
    const ranks = ['support', 'manager', 'owner'];
    for (const [needed, path, body] of routes) {
        for (const role of ranks) {
            const { code } = await call(`admin/${path}`, body, who[role]);
            const allowed = ranks.indexOf(role) >= ranks.indexOf(needed);
            assert.equal(code !== 403, allowed, `${role} at ${path}: ${code}`);
        }
        assert.equal((await call(`admin/${path}`, body, p.cookie)).code, 401, path);
    }
    t.quit(p);
});

test('an invite works once, for its username only, and not after its end', async () => {
    for (const body of [{ username: 'a' }, { username: 'new one' }, { role: 'king' }, { reason: '' }]) {
        assert.equal((await call('admin/team/invite', { username: 'nina', role: 'support', reason: 'test', ...body })).code, 400, JSON.stringify(body));
    }
    const { given } = await invite('nina', 'support');
    assert.equal((await accept('boss', given)).code, 403, 'not for another account');
    assert.equal((await call('admin/setup', { username: 'nina', code: given, password: 'short' }, null)).code, 400);
    const both = await Promise.all([accept('nina', given), accept('nina', given)]);
    assert.deepEqual(both.map(r => r.code).sort(), [200, 403]);
    const old = await invite('omar', 'support');
    await t.db.query("UPDATE admin_invites SET expires_at = now() - interval '1 second'");
    assert.equal((await accept('omar', old.given)).code, 403);
    const taken = await invite('omar', 'support');
    await call('admin/team/invite/cancel', { username: 'omar' });
    assert.equal((await accept('omar', taken.given)).code, 403);
    assert.equal((await call('admin/team')).admins.some(a => a.username === 'omar'), false);
    await t.db.query('DELETE FROM admin_invites');
});

test('a colleague gets a new password by invite and keeps the role', async () => {
    const before = await hire('raj', 'support');
    const { given } = await invite('raj', 'owner');
    assert.equal((await call('admin/users', null, before)).code, 200, 'nothing changes until the code is used');
    const again = await accept('raj', given);
    assert.deepEqual([again.role, again.needs2fa], ['support', true]);
    assert.equal((await call('admin/users', null, before)).code, 401);
});

test('role changes and switching off work at once, and an owner always remains', async () => {
    const cookie = await hire('tara', 'support');
    const set = (name, role, active, by) => call(`admin/team/${name}`, { role, active, reason: 'test' }, by);
    assert.equal((await call('admin/games', null, cookie)).code, 403);
    await set('tara', 'manager', true);
    assert.equal((await call('admin/games', null, cookie)).code, 200);
    await set('tara', 'manager', false);
    assert.equal((await call('admin/games', null, cookie)).code, 401);
    assert.equal((await call('admin/login', { username: 'tara', password: PASSWORD }, null)).code, 403);
    assert.equal((await invite('tara', 'support')).code, 409);
    assert.equal((await set('boss', 'support', true)).code, 409, 'not oneself');
    assert.equal((await set('nobody', 'support', true)).code, 404);

    // Two owners who remove each other at the same moment: only one succeeds
    const second = await hire('zoya', 'owner');
    const codes = (await Promise.all([set('zoya', 'support', true), set('boss', 'support', true, second)])).map(r => r.code).sort();
    assert.deepEqual(codes, [200, 403]);
    const { rows } = await t.db.query("SELECT username FROM admins WHERE role = 'owner' AND active");
    assert.equal(rows.length, 1);
    await t.db.query("UPDATE admins SET role = 'owner' WHERE username = 'boss'");
});

test('support: a conversation from both sides', async () => {
    const p = await t.player();
    const other = await t.player();
    const id = await pid(p);
    const mine = (path, body) => call(path, body, p.cookie);
    assert.equal((await call('support', null, null)).code, 401);
    for (const text of ['', '   ', 'x'.repeat(1001), 5]) assert.equal((await mine('support', { text })).code, 400);
    await mine('support', { text: '<b>Help</b>' });
    assert.deepEqual((await call('admin/support', null, who.support)).rows.map(r => [r.playerId, r.waiting, r.last]), [[id, true, '<b>Help</b>']]);

    const seen = await call(`admin/support/${id}`, null, who.support);
    await mine('support', { text: 'One more thing' });
    assert.equal((await call(`admin/support/${id}/done`, { lastId: seen.messages.at(-1).id }, who.support)).code, 409, 'a new message is not closed unread');

    assert.equal((await mine('me')).unread, false);
    await call(`admin/support/${id}`, { text: 'Done!' }, who.support);
    assert.equal((await mine('me')).unread, true);
    const read = await mine('support');
    assert.deepEqual(read.messages.map(m => [m.mine, m.text]), [[true, '<b>Help</b>'], [true, 'One more thing'], [false, 'Done!']]);
    assert.equal(JSON.stringify(read).includes('sia'), false, 'players do not learn who answered');
    assert.equal((await mine('me')).unread, false);
    assert.equal((await call('admin/support')).waiting, 0);
    assert.equal((await call('support', null, other.cookie)).messages.length, 0);

    const { messages } = await mine('support', { text: 'Thanks' });
    assert.equal((await call(`admin/support/${id}/done`, { lastId: messages.at(-1).id }, who.support)).waiting, false);
    let last;
    for (let i = 0; i < 25; i++) last = await mine('support', { text: 'again' });
    assert.equal(last.code, 429);
    t.quit(p, other);
});

test('notes are only for the team, and logout ends every session', async () => {
    const p = await t.player();
    const id = await pid(p);
    assert.equal((await call(`admin/users/${id}/notes`, { text: 'x'.repeat(501) })).code, 400);
    await call(`admin/users/${id}/notes`, { text: 'Called about a lost phone' }, who.support);
    const shown = await call(`admin/users/${id}`);
    assert.deepEqual(shown.notes.map(n => [n.admin, n.text]), [['sia', 'Called about a lost phone']]);
    assert.equal(shown.devices, 1);
    assert.equal((await call(`admin/users/${id}/logout`, { reason: 'lost phone' }, who.support)).code, 200);
    assert.equal((await call('me', null, p.cookie)).code, 401);
    assert.equal((await call(`admin/users/${id}`)).devices, 0);
});

test('rounds: filters, pages and one player\'s share', async () => {
    const [a, b] = [await t.player(), await t.player()];
    const id = await pid(a);
    await t.db.query('UPDATE users SET balance = 100000 WHERE id = ANY($1::bigint[])', [[a.id, b.id]]);
    const add = async (game, minutes, moves) => {
        const hand = crypto.randomUUID();
        await t.db.query("INSERT INTO hands (id, game, boot, status, created_at, ended_at) VALUES ($1, $2, 10, 'done', now() - $3 * interval '1 minute', now())", [hand, game, minutes]);
        for (const [p, amount, kind] of moves) await t.db.query('INSERT INTO ledger (user_id, amount, balance_after, reason, hand_id) VALUES ($1, $2, 0, $3, $4)', [p.id, amount, `${game}_${kind}`, hand]);
        return hand;
    };
    const both = await add('crash', 1, [[a, -100, 'bet'], [b, -50, 'bet'], [b, 5000, 'win']]);
    for (let i = 0; i < 55; i++) await add('dice', 2 + i, [[a, -10, 'bet']]);
    const get = async query => (await call(`admin/rounds?${query}`, null, who.support));
    const first = await get('game=dice');
    assert.equal(first.rows.length, 50);
    const rest = await get(`game=dice&before=${first.next}`);
    assert.deepEqual([rest.rows.length, rest.next], [5, null]);
    assert.equal(new Set([...first.rows, ...rest.rows].map(r => r.id)).size, 55);
    const show = r => [r.id, r.players, r.bet, r.won];
    assert.deepEqual((await get('won=5000')).rows.map(show), [[both, 2, 150, 5000]]);
    assert.deepEqual((await get(`game=crash&player=${id.toLowerCase()}`)).rows.map(show), [[both, 1, 100, 0]]);
    assert.equal((await get('player=RC-0')).code, 404);
    // Made-up rounds must not stay in the books that other tests check
    await t.db.query('DELETE FROM ledger WHERE hand_id IS NOT NULL');
    await t.db.query('DELETE FROM hands');
    t.quit(a, b);
});

test('the richest players come first when asked', async () => {
    const { rows, next } = await call('admin/users?sort=chips');
    assert.equal(next, null);
    assert.ok(rows.every((r, i) => !i || rows[i - 1].balance >= r.balance));
});

test('club settings: checked, logged, and at work at once', async () => {
    for (const bad of [{ signupChips: -1 }, { signupChips: 100001 }, { chipsPerDay: 1.5 }, { maintenance: 'yes' }, { notice: 'x'.repeat(301) }, { contact: null }]) {
        assert.equal((await setClub(bad)).code, 400, JSON.stringify(bad));
    }
    assert.equal((await setClub({ maintenance: true }, who.manager)).code, 403);
    const p = await t.player();
    const dice = () => call('games/dice', { id: crypto.randomUUID(), amount: 10, target: 50, over: true }, p.cookie);
    const register = n => call('register', { username: `club_${n}`, mobile: `club${n}@example.com`, password: 'correct horse' }, null);

    assert.equal((await setClub({ maintenance: true, notice: ' Back at 6 ', register: false, spin: false, chipsPerDay: 1000 })).code, 200);
    assert.deepEqual([(await call('games', null, null)).club.notice, (await dice()).code, (await register(1)).code], ['Back at 6', 403, 403]);
    assert.equal((await call('rewards/spin', { id: crypto.randomUUID() }, p.cookie)).code, 403);
    const chips = amount => call('rewards/chips', { id: crypto.randomUUID(), amount }, p.cookie);
    assert.deepEqual([(await chips(5000)).code, (await chips(1000)).code, (await chips(1000)).code], [409, 200, 409]);

    assert.equal((await setClub({ signupChips: 500 })).code, 200);
    assert.deepEqual([(await dice()).code, (await register(2)).user.wallet], [200, 500]);
    const { createSettings } = require('../server/settings');
    const restarted = createSettings(t.db);
    await restarted.load();
    assert.equal(restarted.club().signupChips, 500);

    const log = await call('admin/log?action=club&admin=boss');
    assert.deepEqual(log.rows.map(r => r.detail.changes), [
        { maintenance: false, notice: '', register: true, spin: true, signupChips: 500, chipsPerDay: 10000 },
        { maintenance: true, notice: 'Back at 6', register: false, spin: false, chipsPerDay: 1000 }
    ]);
    await setClub({});
    t.quit(p);
});

test('maintenance ends a table after the running hand', async () => {
    const players = [await t.player(), await t.player()];
    await setClub({ maintenance: true });
    assert.match(await new Promise(resolve => {
        const socket = t.connect('teen_patti', { Cookie: players[0].cookie, Origin: `http://${t.base}` });
        socket.on('message', m => {
            if (m.type === 'ready') socket.emit('message', { type: 'join', boot: 10 });
            if (m.type === 'error') { socket.close(); resolve(m.message); }
        });
    }), /Maintenance/);
    await setClub({});
    t.quit(...players);
});
