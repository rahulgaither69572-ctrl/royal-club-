const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const t = require('./support');

const PASSWORD = crypto.randomBytes(12).toString('hex');
let admin;

async function call(path, body, cookie = admin) {
    const res = await fetch(`http://${t.base}/api/${path}`, {
        method: body ? 'POST' : 'GET', headers: { ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) }, body: body && JSON.stringify(body)
    });
    const setCookie = res.headers.get('set-cookie');
    return { status: res.status, ...await res.json(), code: res.status, setCookie, cookie: setCookie && setCookie.split(';')[0] };
}
const pid = async p => (await t.db.query('SELECT player_id FROM users WHERE id = $1', [p.id])).rows[0].player_id;
const logCount = async () => Number((await t.db.query('SELECT count(*) AS n FROM admin_log')).rows[0].n);

test.before(async () => {
    await t.start({ start: 250, show: 200, crash: { bet: 400, end: 150, spread: 20 } });
    const code = await t.app.locals.openAdminSetup(false);
    const username = 'Boss';
    assert.equal((await call('admin/setup', { code: 'wrong', username, password: PASSWORD }, null)).code, 403);
    assert.equal((await call('admin/setup', { code, username, password: 'short' }, null)).code, 400);
    const made = await call('admin/setup', { code, username, password: PASSWORD }, null);
    assert.equal(made.code, 200);
    assert.match(made.setCookie, /HttpOnly.*SameSite=Strict/i);
    admin = made.cookie;
    assert.equal((await call('admin/setup', { code, username: 'second', password: PASSWORD }, null)).code, 403, 'the code works once');
    assert.equal(await t.app.locals.openAdminSetup(false), null, 'no new code while there is an admin');
});
test.after(() => t.stop());

test('only an admin gets in, a player session does not count', async () => {
    const p = await t.player();
    const id = await pid(p);
    for (const cookie of [null, p.cookie, p.cookie.replace('rc_session', 'rc_admin'), admin.replace('rc_admin', 'rc_session')]) {
        for (const path of ['dashboard', 'users', `users/${id}`, `users/${id}/ledger`, 'suspicious', 'log', `hands/${crypto.randomUUID()}`]) {
            assert.equal((await call(`admin/${path}`, null, cookie)).code, 401, path);
        }
        for (const path of ['status', 'chips']) assert.equal((await call(`admin/users/${id}/${path}`, { blocked: true, reason: 'test' }, cookie)).code, 401);
    }
    t.quit(p);
});

test('login, logout and expired sessions', async () => {
    assert.equal((await call('admin/login', { username: 'boss', password: 'wrong' }, null)).code, 401);
    assert.equal((await call('admin/login', { username: 'nobody', password: PASSWORD }, null)).code, 401);
    const { cookie } = await call('admin/login', { username: 'BOSS', password: PASSWORD }, null);
    assert.equal((await call('admin/dashboard', null, cookie)).code, 200);
    await call('admin/logout', {}, cookie);
    assert.equal((await call('admin/dashboard', null, cookie)).code, 401);
    const again = (await call('admin/login', { username: 'boss', password: PASSWORD }, null)).cookie;
    await t.db.query("UPDATE admin_sessions SET expires_at = now() - interval '1 second' WHERE token_hash = $1",
        [crypto.createHash('sha256').update(again.split('=')[1]).digest('hex')]);
    assert.equal((await call('admin/dashboard', null, again)).code, 401);
    const { rows } = await call('admin/log');
    assert.ok(rows.some(r => r.action === 'login_failed'));
});

test('search treats every character literally and never sends password hashes', async () => {
    const p = await t.player();
    assert.equal((await call(`admin/users?q=${p.name}`)).rows[0].username, p.name);
    assert.equal((await call('admin/users?q=%25')).rows.length, 0);
    assert.equal((await call("admin/users?q=';--")).rows.length, 0);
    const one = await call(`admin/users/${await pid(p)}`);
    assert.equal(one.contact, `${p.name.replace('player_', 'p')}@example.com`);
    assert.ok(!JSON.stringify(one).includes('password'));
    assert.equal((await call('admin/users/RC-nope')).code, 404);
    t.quit(p);
});

test('chips: added once per request, never below zero, always logged', async () => {
    const p = await t.player(1000);
    const path = `admin/users/${await pid(p)}/chips`;
    const request = { id: crypto.randomUUID(), amount: 500, reason: 'Contest prize' };
    const answers = await Promise.all([1, 2, 3].map(() => call(path, request)));
    assert.deepEqual(answers.map(a => a.balance), [1500, 1500, 1500]);
    assert.equal((await call(path, { id: crypto.randomUUID(), amount: -1500, reason: 'Correction' })).balance, 0);
    const logged = await logCount();
    for (const bad of [{ amount: -1 }, { amount: 0 }, { amount: 1.5 }, { amount: '5' }, { amount: 10000001 }, { id: 'x' }, { reason: ' ' }]) {
        assert.equal((await call(path, { id: crypto.randomUUID(), amount: 5, reason: 'valid', ...bad })).code, 400, JSON.stringify(bad));
    }
    assert.equal(await logCount(), logged);
    assert.equal(await p.balance(), 0);
    const [last, first] = (await call('admin/log')).rows;
    assert.deepEqual([first.detail.amount, first.detail.reason, last.detail.amount, last.admin], [500, 'Contest prize', -1500, 'boss']);
    await t.checkLedger();
    t.quit(p);
});

test('blocking during a hand folds it; no cards leak while it runs, and the finished hand is in the history', async () => {
    const [a, b] = [await t.player(), await t.player()];
    await t.seat(100, a, b);
    const idA = await pid(a);
    const { live } = await call('admin/dashboard');
    assert.deepEqual(live.tables.map(x => [x.game, x.stake, x.players]), [['teen_patti', 100, [a.name, b.name]]]);
    assert.ok(!/card|suit/.test(JSON.stringify(live)));
    const open = (await call(`admin/users/${idA}`)).hands[0];
    assert.equal(open.status, 'open');
    assert.equal((await call(`admin/hands/${open.id}`)).detail, null);
    assert.equal((await call(`admin/users/${idA}/chips`, { id: crypto.randomUUID(), amount: -10, reason: 'mid hand' })).code, 409);

    const closed = new Promise(resolve => a.ws.on('close', resolve));
    assert.equal((await call(`admin/users/${idA}/status`, { blocked: true, reason: 'Cheating' })).status, 'blocked');
    assert.equal(await closed, 4003);
    assert.equal((await call('me', null, a.cookie)).code, 401);
    await assert.rejects(a.connect());
    await b.until(s => s.balance === 100100);
    const hand = await call(`admin/hands/${open.id}`);
    assert.equal(hand.status, 'done');
    assert.equal(hand.detail.players.length, 2);
    assert.equal(hand.chips.reduce((sum, c) => sum + c.amount, 0), 0);
    assert.equal((await call('admin/users?blocked=1')).rows[0].playerId, idA);
    assert.equal((await call(`admin/users/${idA}/status`, { blocked: false, reason: 'Mistake' })).status, 'active');
    t.quit(b);
    await t.tablesEmpty();
    await t.checkBooks();
});

test('blocking during a Crash round cashes out the running bet', async () => {
    t.table.crash = 130;
    const p = await t.player(1000, 'crash');
    await p.until(s => s.phase === 'betting' && s.msLeft > 200);
    p.send({ type: 'bet', slot: 0, amount: 100 });
    await p.until(s => s.mine[0]);
    await p.until(s => s.phase === 'running');
    await t.wait(300);
    await call(`admin/users/${await pid(p)}/status`, { blocked: true, reason: 'Testing' });
    assert.ok(await p.balance() > 1000);
    await t.checkLedger();
});

test('pairs who keep playing together are listed with who won', async () => {
    const [a, b, c] = [await t.player(), await t.player(), await t.player()];
    const hand = async (loser, winner, amount) => {
        const id = crypto.randomUUID();
        await t.db.query("INSERT INTO hands (id, game, boot, status, detail) VALUES ($1, 'rummy', 1, 'done', '{}')", [id]);
        for (const [p, change] of [[loser, -amount], [winner, amount]]) {
            await t.db.query("INSERT INTO ledger (user_id, amount, balance_after, reason, hand_id) VALUES ($1, $2, 0, 'rummy_bet', $3)", [p.id, change, id]);
        }
    };
    for (let i = 0; i < 6; i++) await hand(a, b, 50);
    for (let i = 0; i < 4; i++) await hand(c, b, 10);
    const { rows } = await call('admin/suspicious');
    assert.equal(rows.length, 1, 'four shared hands are not enough');
    assert.deepEqual(rows[0].players.map(p => [p.username, p.net]), [[a.name, -300], [b.name, 300]]);
    assert.deepEqual([rows[0].together, rows[0].share, rows[0].referred], [6, 100, false]);
    t.quit(a, b, c);
});

test('long lists come in pages without gaps', async () => {
    await t.db.query("INSERT INTO users (player_id, username, contact, password_hash) SELECT 'PG-' || i, 'paged ' || i, 'pg' || i || '@example.com', 'x' FROM generate_series(1, 120) i");
    const seen = [];
    let next = '';
    do {
        const res = await call(`admin/users?q=paged${next && `&before=${next}`}`);
        seen.push(...res.rows.map(r => r.playerId));
        next = res.next;
    } while (next);
    assert.equal(seen.length, 120);
    assert.equal(new Set(seen).size, 120);
});

test('a new setup code replaces a forgotten password and ends old sessions', async () => {
    const code = await t.app.locals.openAdminSetup(true);
    const changed = await call('admin/setup', { code, username: 'boss', password: `${PASSWORD}-new` }, null);
    assert.equal(changed.code, 200);
    assert.equal((await call('admin/dashboard')).code, 401);
    assert.equal((await call('admin/dashboard', null, changed.cookie)).code, 200);
});
