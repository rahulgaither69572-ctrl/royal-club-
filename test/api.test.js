const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { openDb } = require('../server/db');
const { createApp } = require('../server/app');

let db, server, base;

test.before(async () => {
    db = await openDb({ memory: true });
    server = createApp(db, { secureCookies: false }).listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://localhost:${server.address().port}`;
});
test.after(async () => {
    server.close();
    server.closeAllConnections();
    await db.close();
});

async function call(path, body, cookie) {
    const res = await fetch(base + path, {
        method: body ? 'POST' : 'GET',
        headers: { ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) },
        body: body && JSON.stringify(body)
    });
    const setCookie = res.headers.get('set-cookie');
    return { status: res.status, body: await res.json(), setCookie, cookie: setCookie && setCookie.split(';')[0] };
}

let n = 0;
const newPlayer = (extra = {}) => {
    n++;
    return call('/api/register', { username: `player_${n}`, mobile: `p${n}@example.com`, password: 'correct horse', ...extra });
};

test('register, session, logout and login', async () => {
    const reg = await newPlayer();
    assert.equal(reg.status, 201);
    assert.equal(reg.body.user.wallet, 10000);
    assert.match(reg.setCookie, /HttpOnly/);
    assert.equal(JSON.stringify(reg.body).includes('argon2'), false);

    assert.equal((await call('/api/me', null, reg.cookie)).body.user.playerId, reg.body.user.playerId);
    await call('/api/logout', {}, reg.cookie);
    assert.equal((await call('/api/me', null, reg.cookie)).status, 401);

    for (const identifier of [reg.body.user.playerId, reg.body.user.username.toUpperCase(), reg.body.user.mobile]) {
        assert.equal((await call('/api/login', { identifier, password: 'correct horse' })).status, 200);
    }
});

test('passwords and session tokens are stored only as hashes', async () => {
    const reg = await newPlayer({ password: 'my-secret-pass' });
    const { rows } = await db.query('SELECT password_hash FROM users WHERE player_id = $1', [reg.body.user.playerId]);
    assert.match(rows[0].password_hash, /^argon2id\$/);
    const sessions = await db.query('SELECT token_hash FROM sessions');
    assert.ok(sessions.rows.every(s => s.token_hash !== reg.cookie.split('=')[1]));
});

test('bad registrations are refused', async () => {
    const first = await newPlayer();
    assert.equal((await newPlayer({ username: first.body.user.username.toUpperCase() })).status, 409);
    assert.equal((await newPlayer({ mobile: first.body.user.mobile.toUpperCase() })).status, 409);
    assert.equal((await newPlayer({ password: 'short' })).status, 400);
    assert.equal((await newPlayer({ username: 'RC-123456' })).status, 400);
    assert.equal((await newPlayer({ username: '<b>x</b>' })).status, 400);
    assert.equal((await newPlayer({ mobile: '12345' })).status, 400);
    assert.equal((await newPlayer({ referral: 'RC-000000' })).status, 400);
});

test('a real referral code gives extra chips', async () => {
    const first = await newPlayer();
    const second = await newPlayer({ referral: first.body.user.playerId });
    assert.equal(second.body.user.wallet, 12000);
});

test('wrong password and unknown account look the same, then get limited', async () => {
    const reg = await newPlayer();
    const identifier = reg.body.user.playerId;
    const wrong = await call('/api/login', { identifier, password: 'wrong password' });
    const unknown = await call('/api/login', { identifier: 'nobody', password: 'wrong password' });
    assert.equal(wrong.status, 401);
    assert.deepEqual(wrong.body, unknown.body);
    let last;
    for (let i = 0; i < 10; i++) last = await call('/api/login', { identifier, password: 'wrong password' });
    assert.equal(last.status, 429);
});

test('blocked players lose access', async () => {
    const reg = await newPlayer();
    await db.query("UPDATE users SET status = 'blocked' WHERE player_id = $1", [reg.body.user.playerId]);
    assert.equal((await call('/api/me', null, reg.cookie)).status, 401);
    assert.equal((await call('/api/login', { identifier: reg.body.user.playerId, password: 'correct horse' })).status, 403);
});

test('wallet changes are counted once and match the ledger', async () => {
    const reg = await newPlayer();
    const { playerId } = reg.body.user;
    const send = (amount, win = false, id = crypto.randomUUID(), pid = playerId) =>
        call('/api/wallet/changes', { id, playerId: pid, amount, win }, reg.cookie);

    const id = crypto.randomUUID();
    await send(-500, false, id);
    assert.equal((await send(-500, false, id)).body.user.wallet, 9500);
    const won = await send(6000, true);
    assert.equal(won.body.user.wallet, 15500);
    assert.equal(won.body.user.vipLevel, 'VIP 2');
    await Promise.all(Array.from({ length: 20 }, () => send(-100)));
    assert.equal((await call('/api/me', null, reg.cookie)).body.user.wallet, 13500);
    assert.equal((await send(-999999)).body.user.wallet, 0);
    assert.equal((await send(1.5)).status, 400);
    assert.equal((await send(100, false, crypto.randomUUID(), 'RC-1')).status, 409);

    const { rows } = await db.query(
        'SELECT u.balance, sum(l.amount) AS total FROM users u JOIN ledger l ON l.user_id = u.id WHERE u.player_id = $1 GROUP BY u.id', [playerId]);
    assert.equal(Number(rows[0].balance), Number(rows[0].total));
});

test('only public files are served, and only JSON is accepted', async () => {
    for (const file of ['/', '/style.css', '/js/app.js', '/games/rummy.js']) assert.equal((await fetch(base + file)).status, 200, file);
    for (const file of ['/server/app.js', '/.env', '/.data/pg/PG_VERSION', '/package.json', '/js/..%2fpackage.json']) {
        assert.notEqual((await fetch(base + file)).status, 200, file);
    }
    assert.equal((await fetch(base + '/api/logout', { method: 'POST', body: 'x=1' })).status, 415);
});
