const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const totp = require('../server/totp');
const { qrCode } = require('../server/qr');
const t = require('./support');

const PASSWORD = crypto.randomBytes(12).toString('hex');
let admin;
let app; // the authenticator app: { secret, codes }
// Codes work once; this forgets the last one, as if 30 seconds had passed
const freshCode = async () => {
    await t.db.query('UPDATE admins SET totp_last = 0');
    return totp.codeAt(app.secret, totp.currentStep());
};

async function call(path, body, cookie = admin) {
    const res = await fetch(`http://${t.base}/api/${path}`, {
        method: body ? 'POST' : 'GET', headers: { ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) }, body: body && JSON.stringify(body)
    });
    const setCookie = res.headers.get('set-cookie');
    const data = await res.json();
    return { status: res.status, ...data, code2: data.code, code: res.status, setCookie, cookie: setCookie && setCookie.split(';')[0] };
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
    assert.equal(made.needs2fa, true);
    admin = made.cookie;
    assert.equal((await call('admin/setup', { code, username: 'second', password: PASSWORD }, null)).code, 403, 'the code works once');
    assert.equal(await t.app.locals.openAdminSetup(false), null, 'no new code while there is an admin');

    // Nothing is open before the authenticator app is connected
    for (const path of ['dashboard', 'users', 'games', 'log', 'security']) assert.equal((await call(`admin/${path}`)).code, 403, path);
    assert.equal((await call('admin/2fa/enable', { code: '123456' })).code, 409);
    app = await call('admin/2fa/start', {});
    assert.equal((await call('admin/2fa/enable', { code: totp.codeAt(app.secret, totp.currentStep() + 5) })).code, 400);
    assert.equal((await call('admin/dashboard')).code, 403);
    app.codes = (await call('admin/2fa/enable', { code: totp.codeAt(app.secret, totp.currentStep()) })).codes;
    assert.equal(new Set(app.codes).size, 10);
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
    const { cookie } = await call('admin/login', { username: 'BOSS', password: PASSWORD, code: await freshCode() }, null);
    assert.equal((await call('admin/dashboard', null, cookie)).code, 200);
    await call('admin/logout', {}, cookie);
    assert.equal((await call('admin/dashboard', null, cookie)).code, 401);
    const again = (await call('admin/login', { username: 'boss', password: PASSWORD, code: await freshCode() }, null)).cookie;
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

test('codes of the app follow the RFC, and the QR code has the right shape', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // the example of RFC 6238
    assert.deepEqual([59, 1111111109, 1234567890, 20000000000].map(s => totp.codeAt(secret, Math.floor(s / 30))), ['287082', '081804', '005924', '353130']);
    assert.equal(totp.findStep(secret, '287082', 59000 + 30000), 1);
    assert.equal(totp.findStep(secret, '287082', 59000 + 61000), null);
    assert.match(totp.newSecret(), /^[A-Z2-7]{32}$/);
    // Compared bit by bit with another QR library when it was written; this is one of those codes
    const qr = qrCode(totp.uri(secret, 'boss'));
    assert.deepEqual([qr.length, qr[0].length], [41, 41]);
    assert.equal(crypto.createHash('sha256').update(qr.join('')).digest('hex').slice(0, 16), 'ac62beed36415d59');
    assert.throws(() => qrCode('x'.repeat(135)));
});

test('another phone needs a code of the old one, and replaces it', async () => {
    await t.db.query('UPDATE admins SET totp_last = 0');
    assert.equal((await call('admin/2fa/start', {})).code, 403);
    const next = await call('admin/2fa/start', { code: app.codes[1] });
    assert.equal((await call('admin/dashboard')).code, 200, 'the old app counts until the new one is confirmed');
    const { codes } = await call('admin/2fa/enable', { code: totp.codeAt(next.secret, totp.currentStep()) });
    assert.equal((await call('admin/security')).backupCodes, 10);
    assert.equal((await call('admin/2fa/start', { code: app.codes[2] })).code, 403, 'old backup codes are gone');
    app = { ...next, codes };
});

test('login needs the app: a code works once, backup codes too, and guessing is stopped', async () => {
    const login = code => call('admin/login', { username: 'boss', password: PASSWORD, ...(code && { code }) }, null);
    const asked = await login();
    assert.deepEqual([asked.code, asked.needsCode, asked.cookie], [200, true, null]);
    assert.equal((await call('admin/login', { username: 'boss', password: 'wrong', code: await freshCode() }, null)).code, 401);

    const code = await freshCode();
    const both = await Promise.all([login(code), login(code)]);
    assert.deepEqual(both.map(r => r.code).sort(), [200, 403], 'the same code twice');
    const [backup] = app.codes;
    const shown = backup.match(/.{4}/g).join('-').toUpperCase();
    assert.equal((await login(shown)).code, 200);
    assert.equal((await login(shown)).code, 403);
    assert.equal((await call('admin/security')).backupCodes, 9);

    await login(await freshCode()); // starts counting again
    for (let i = 0; i < 5; i++) assert.equal((await login('abc')).code, 403);
    assert.equal((await login(await freshCode())).code, 429);
    const actions = (await call('admin/log')).rows.map(r => r.action);
    assert.ok(actions.includes('code_failed') && actions.includes('backup_code'));
});

test('a password reset: the code works once, only for its player, and ends every session', async () => {
    const [p, other] = [await t.player(), await t.player()];
    const [id, otherId] = [await pid(p), await pid(other)];
    const make = async () => (await call(`admin/users/${id}/reset-code`, { reason: 'Asked by email' })).code2;
    const reset = (code, playerId = id, password = 'brand new pass') => call('reset-password', { playerId, code, password }, null);
    assert.equal((await call(`admin/users/${id}/reset-code`, { reason: '' })).code, 400);
    const old = await make();
    const code = await make();
    assert.notEqual(old, code);
    assert.equal((await reset(old)).code, 400, 'only the newest code');
    assert.equal((await reset(code, otherId)).code, 400);
    assert.equal((await reset(code, id, 'short')).code, 400);

    const closed = new Promise(resolve => p.ws.on('close', resolve));
    const answers = await Promise.all([reset(code), reset(code.toUpperCase(), id.toLowerCase())]);
    assert.deepEqual(answers.map(a => a.code).sort(), [200, 400]);
    assert.equal(await closed, 4004);
    assert.equal((await call('me', null, p.cookie)).code, 401);
    assert.equal((await call('me', null, answers.find(a => a.code === 200).cookie)).user.playerId, id);
    assert.equal((await call('login', { identifier: id, password: 'brand new pass' }, null)).code, 200);
    assert.equal((await call('me', null, other.cookie)).code, 200);

    const late = await make();
    await t.db.query("UPDATE password_resets SET expires_at = now() - interval '1 second'");
    assert.equal((await reset(late)).code, 400);
    const blocked = await make();
    await call(`admin/users/${id}/status`, { blocked: true, reason: 'Testing' });
    assert.equal((await reset(blocked)).code, 400);
    assert.equal((await call(`admin/users/${id}/reset-code`, { reason: 'Testing' })).code, 409);
    const log = (await call('admin/log')).rows;
    assert.ok(log.some(r => r.action === 'reset_used' && r.playerId === id));
    assert.ok(!JSON.stringify(log).includes(code));
    t.quit(other);
});

test('a new setup code replaces a forgotten password and ends old sessions', async () => {
    const code = await t.app.locals.openAdminSetup(true);
    const changed = await call('admin/setup', { code, username: 'boss', password: `${PASSWORD}-new` }, null);
    assert.equal(changed.code, 200);
    assert.equal((await call('admin/dashboard')).code, 401);
    assert.equal((await call('admin/dashboard', null, changed.cookie)).code, 403, 'the app has to be connected again');
    const { secret } = await call('admin/2fa/start', {}, changed.cookie);
    assert.equal(Number((await t.db.query('SELECT count(*) AS n FROM admin_backup_codes')).rows[0].n), 0);
    assert.equal((await call('admin/2fa/enable', { code: totp.codeAt(secret, totp.currentStep()) }, changed.cookie)).code, 200, 'also right after too many wrong codes');
});
