const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const t = require('./support');

let cookie;
let a, b, c;
const get = path => fetch(`http://${t.base}/api/admin/${path}`, { headers: { Cookie: cookie } });
const report = async range => (await get(`reports?${range}`)).json();
const YEAR = 'from=2025-03-01&to=2025-03-03';

// A finished round: moves are [player, chips, kind]
async function round(game, endedAt, moves, status = 'done') {
    const id = crypto.randomUUID();
    await t.db.query('INSERT INTO hands (id, game, boot, status, ended_at) VALUES ($1, $2, 10, $3, $4)', [id, game, status, status === 'open' ? null : endedAt]);
    for (const [p, amount, kind] of moves) {
        await t.db.query('INSERT INTO ledger (user_id, amount, balance_after, reason, hand_id, created_at) VALUES ($1, $2, 0, $3, $4, $5)', [p.id, amount, `${game}_${kind}`, id, endedAt]);
    }
}

test.before(async () => {
    await t.start();
    cookie = (await t.makeAdmin('boss', crypto.randomBytes(12).toString('hex'))).cookie;
    [a, b, c] = [await t.player(), await t.player(), await t.player()];
    await t.db.query("UPDATE users SET username = '-1 test' WHERE id = $1", [c.id]);
    await round('mines', '2025-03-01T00:00:00Z', [[a, -100, 'bet'], [a, 250, 'win']]); // first moment of the range
    await round('mines', '2025-03-01T12:00:00Z', [[b, -400, 'bet']]);
    await round('rummy', '2025-03-03T23:59:59Z', [[a, -160, 'boot'], [b, -160, 'boot'], [a, 120, 'return'], [b, 160, 'return'], [b, 40, 'win']]); // last moment
    await round('dice', '2025-03-03T10:00:00Z', [[c, -10, 'bet']]);
    // Not in the report
    await round('mines', '2025-02-28T23:59:59Z', [[a, -5000, 'bet']]);
    await round('mines', '2025-03-04T00:00:00Z', [[a, -5000, 'bet']]);
    await round('mines', '2025-03-02T10:00:00Z', [[a, -5000, 'bet']], 'open');
    await round('crash', '2025-03-02T10:00:00Z', [[a, -5000, 'bet'], [a, 5000, 'refund']], 'refunded');
    await t.db.query("INSERT INTO ledger (user_id, amount, balance_after, reason, created_at) VALUES ($1, 30, 0, 'daily_spin', '2025-03-02T10:00:00Z')", [a.id]);
});
test.after(() => { t.quit(a, b, c); return t.stop(); });

test('totals, games, days and players', async () => {
    const r = await report(YEAR);
    assert.deepEqual(r.total, { rounds: 4, players: 3, bet: 550, won: 290, house: 260 });
    assert.deepEqual(r.games, [
        { game: 'mines', rounds: 2, players: 2, bet: 500, won: 250, house: 250 },
        { game: 'dice', rounds: 1, players: 1, bet: 10, won: 0, house: 10 },
        { game: 'rummy', rounds: 1, players: 2, bet: 40, won: 40, house: 0 } // chips held and given back are no bets
    ]);
    assert.deepEqual(r.days.map(d => [d.day, d.rounds, d.house, d.given]), [['2025-03-01', 2, 250, 0], ['2025-03-02', 0, 0, 30], ['2025-03-03', 2, 10, 0]]);
    assert.deepEqual(r.winners.map(p => [p.username, p.net]), [[a.name, 110]]);
    assert.deepEqual(r.losers.map(p => [p.username, p.net]), [[b.name, -360], ['-1 test', -10]]);
    assert.deepEqual(r.given, [{ reason: 'daily_spin', times: 1, chips: 30 }]);
    for (const list of [r.games, r.days]) assert.equal(list.reduce((sum, x) => sum + x.house, 0), r.total.house);
});

test('new players and signup chips of today', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const r = await report(`from=${today}&to=${today}`);
    assert.equal(r.days[0].joined, 3);
    assert.deepEqual(r.given, [{ reason: 'signup', times: 3, chips: 300000 }]);
});

test('CSV files: right numbers, no formulas, logged', async () => {
    const res = await get(`reports/players.csv?${YEAR}`);
    assert.match(res.headers.get('content-type'), /text\/csv/);
    assert.match(res.headers.get('content-disposition'), /attachment; filename="?royal-club-players-2025-03-01-2025-03-03\.csv"?/);
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.equal(bytes.subarray(0, 3).toString('hex'), 'efbbbf');
    const lines = bytes.subarray(3).toString().trim().split('\r\n');
    assert.equal(lines.length, 4);
    assert.ok(lines[1].endsWith(`"${a.name}",2,140,250,110`), lines[1]);
    assert.ok(lines[2].includes('"\'-1 test"'), lines[2]);
    assert.equal((await (await get(`reports/days.csv?${YEAR}`)).text()).trim().split('\r\n').length, 4);
    assert.equal((await get(`reports/users.csv?${YEAR}`)).status, 404);
    const { rows } = await (await get('log')).json();
    assert.deepEqual(rows[0].detail, { file: 'days', from: '2025-03-01', to: '2025-03-03' });
});

test('wrong dates are refused, and only admins get reports', async () => {
    for (const q of ['', 'from=2025-03-01', 'from=2025-02-30&to=2025-03-01', 'from=2025-03-02&to=2025-03-01', 'from=2024-01-01&to=2025-06-01', "from=2025-03-01'&to=2025-03-01"]) {
        assert.equal((await get(`reports?${q}`)).status, 400, q);
    }
    for (const path of ['reports', 'reports/players.csv']) assert.equal((await fetch(`http://${t.base}/api/admin/${path}?${YEAR}`, { headers: { Cookie: a.cookie } })).status, 401);
});
