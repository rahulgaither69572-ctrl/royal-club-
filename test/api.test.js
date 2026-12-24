const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { openDb } = require('../server/db');
const { createServer } = require('../api/dist/server');
const { drawSlice } = require('../server/rewards');
const { GAMES } = require('../server/settings');
const { REWARDS } = require('../games/rewardRules');

let db, app, base;

test.before(async () => {
    db = await openDb({ memory: true });
    ({ app } = await createServer(db, { secureCookies: false }));
    await app.listen(0);
    base = `http://localhost:${app.getHttpServer().address().port}`;
});
test.after(async () => {
    await app.close();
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

const ledgerMatches = async playerId => {
    const { rows } = await db.query(
        'SELECT u.balance, sum(l.amount) AS total FROM users u JOIN ledger l ON l.user_id = u.id WHERE u.player_id = $1 GROUP BY u.id', [playerId]);
    assert.equal(Number(rows[0].balance), Number(rows[0].total));
};

test('a browser cannot change its balance', async () => {
    const reg = await newPlayer();
    const { playerId } = reg.body.user;
    assert.equal((await call('/api/wallet/changes', { id: crypto.randomUUID(), playerId, amount: 5000, win: true }, reg.cookie)).status, 404);
    assert.equal((await call('/api/me', null, reg.cookie)).body.user.wallet, 10000);
});

test('one daily spin, which pays what the wheel shows', async () => {
    assert.deepEqual([...new Set(REWARDS.SPIN)].sort((a, b) => a - b), [0, 20, 30]);
    assert.equal((await call('/api/rewards/spin', { id: crypto.randomUUID() })).status, 401);
    const reg = await newPlayer();
    const { playerId } = reg.body.user;
    const spin = (id = crypto.randomUUID()) => call('/api/rewards/spin', { id }, reg.cookie);
    assert.equal((await spin('x')).status, 400);
    assert.equal((await call('/api/rewards', null, reg.cookie)).body.spun, false);

    const ids = Array.from({ length: 5 }, () => crypto.randomUUID());
    const answers = await Promise.all(ids.map(spin));
    const first = answers.findIndex(a => a.status === 200);
    assert.deepEqual(answers.map(a => a.status).sort(), [200, 409, 409, 409, 409]);
    const { slice, prize, balance } = answers[first].body;
    assert.equal(prize, REWARDS.SPIN[slice]);
    assert.equal(balance, 10000 + prize);
    assert.deepEqual((await spin(ids[first])).body, answers[first].body, 'a retry gets the same answer');
    assert.equal((await call('/api/rewards', null, reg.cookie)).body.spun, true);
    assert.equal((await call('/api/me', null, reg.cookie)).body.user.wallet, balance);

    await db.query('UPDATE daily_spins SET day = day - 1');
    assert.equal((await spin()).status, 200, 'the next day');
    await ledgerMatches(playerId);
});

test('every slice of the daily wheel comes up equally often', () => {
    const counts = REWARDS.SPIN.map(() => 0);
    const spins = 60000;
    for (let i = 0; i < spins; i++) counts[drawSlice()]++;
    const p = 1 / counts.length;
    counts.forEach(c => assert.ok(Math.abs(c - spins * p) < 5 * Math.sqrt(spins * p * (1 - p)), counts.join()));
});

test('free chips stop at the daily limit', async () => {
    const reg = await newPlayer();
    const take = (amount, id = crypto.randomUUID()) => call('/api/rewards/chips', { id, amount }, reg.cookie);
    for (const amount of [0, -1000, 999, 100000, '1000', null]) assert.equal((await take(amount)).status, 400, String(amount));
    const id = crypto.randomUUID();
    await take(5000, id);
    assert.deepEqual((await take(5000, id)).body, { balance: 15000, chipsLeft: 5000 });
    assert.equal((await take(10000)).status, 409);
    const answers = await Promise.all(Array.from({ length: 8 }, () => take(1000)));
    assert.equal(answers.filter(a => a.status === 200).length, 5);
    assert.equal((await call('/api/me', null, reg.cookie)).body.user.wallet, 20000);
    await db.query("UPDATE ledger SET created_at = created_at - interval '1 day'");
    assert.equal((await take(10000)).status, 200, 'the next day');
    await ledgerMatches(reg.body.user.playerId);
});

test('only public files are served, and only JSON is accepted', async () => {
    for (const file of ['/', '/style.css', '/js/sound.js', '/admin/']) assert.equal((await fetch(base + file)).status, 200, file);

    const pages = await Promise.all([...Object.keys(GAMES), 'nothing'].map(game => fetch(`${base}/play/${game.replaceAll('_', '-')}`)));
    const known = pages.filter(page => page.status === 200 && page.url.includes('/play/'));
    assert.equal(known.length, Object.keys(GAMES).length, 'every game has its page, others lead to the lobby');

    // Scripts travel compressed, but arrive as scripts
    const [script] = /\/_next\/static\/[^"]+\.js/.exec(await (await fetch(`${base}/play/crash`)).text());
    const small = await fetch(base + script);
    const plain = await fetch(base + script, { headers: { 'Accept-Encoding': 'identity' } });
    assert.equal(small.headers.get('content-encoding'), 'gzip');
    assert.match(small.headers.get('content-type'), /javascript/);
    assert.equal(plain.headers.get('content-encoding'), null);
    assert.equal(await small.text(), await plain.text());
    for (const file of ['/server/db.js', '/games/rummyHand.js', '/play.html', '/.env', '/.data/pg/PG_VERSION', '/package.json', '/js/..%2fpackage.json']) {
        assert.notEqual((await fetch(base + file)).status, 200, file);
    }
    assert.equal((await fetch(base + '/api/logout', { method: 'POST', body: 'x=1' })).status, 415);
});
