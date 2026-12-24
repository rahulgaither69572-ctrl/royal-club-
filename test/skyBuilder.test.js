const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { SKY_BUILDER: S } = require('../games/skyBuilderRules');
const { createBank } = require('../server/bank');
const t = require('./support');

test.before(() => t.start());
test.after(() => t.stop());
const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');

test('the return is 97% for every way to play', () => {
    const rounds = 60000;
    for (const [boost, bonus, stopAt] of [[false, false, 1], [false, false, 4], [true, false, 3], [false, true, 1], [false, false, 9]]) {
        let sum = 0;
        let squares = 0;
        for (let i = 0; i < rounds; i++) {
            let r = { boost, bonus, nonce: i, floors: [], total: S.UNIT };
            while (r.floors.length < stopAt && r.total > 0) r = S.build(r, `${boost}${bonus}${stopAt}`, 'c', sha256);
            const back = r.total / S.UNIT / S.cost(1, bonus);
            sum += back;
            squares += back * back;
        }
        const mean = sum / rounds;
        const error = Math.sqrt((squares / rounds - mean * mean) / rounds);
        assert.ok(Math.abs(mean - 0.97) < 4.5 * error + 0.002, `${boost} ${bonus} ${stopAt}: ${mean} ± ${error}`);
    }
    assert.ok(Math.abs(S.START.reduce((s, [v, w]) => s + v / 100 * w, 0) / S.START.reduce((s, [, w]) => s + w, 0) / S.BONUS_PRICE - S.RTP) < 0.0001, 'bonus price');
    assert.ok(S.chance(8, false, false) < S.chance(7, false, false));
});

async function newPlayer(balance = 1000000) {
    const p = await t.player(balance);
    p.ws.close();
    p.call = async (path, body) => {
        const res = await fetch(`http://${t.base}/api/${path}`, {
            method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: p.cookie }, body: body && JSON.stringify(body)
        });
        return { status: res.status, ...await res.json() };
    };
    p.start = body => p.call('games/sky-builder/start', { id: crypto.randomUUID(), amount: 100, boost: false, bonus: false, ...body });
    p.build = (r, floors = r.floors.length) => p.call('games/sky-builder/build', { id: r.id, floors });
    p.cashOut = r => p.call('games/sky-builder/cash-out', { id: r.id });
    // Starts rounds until one is still open
    p.open = async body => {
        for (;;) {
            const res = await p.start(body);
            if (res.round.open) return res;
        }
    };
    return p;
}

test('rounds move the right chips and can be verified afterwards', async () => {
    const p = await newPlayer();
    let balance = 1000000;
    const done = [];
    for (let i = 0; i < 20; i++) {
        let res = await p.start({ boost: i % 2 === 0, bonus: i % 5 === 0 });
        balance -= i % 5 === 0 ? 1000 : 100;
        while (res.round.open && res.round.floors.length < 4) {
            assert.equal(res.balance, balance);
            assert.ok(!('seed' in res.round) && !('player' in res.round));
            res = await p.build(res.round);
        }
        if (res.round.open) res = await p.cashOut(res.round);
        assert.equal(res.round.payout, Math.floor(res.round.total / 100));
        balance += res.round.payout;
        assert.equal(res.balance, balance);
        done.unshift(res.round);
    }
    assert.ok(done.some(r => r.payout > 0) && done.some(r => r.payout === 0));
    const { previous: old } = await p.call('fair/rotate', { clientSeed: 'mine', game: 'sky_builder' });
    assert.equal(sha256(old.serverSeed), old.serverHash);
    assert.equal(old.rounds.length, 20);
    done.forEach((r, i) => {
        assert.deepEqual(old.rounds[i].floors, r.floors);
        let again = { ...r, floors: [], total: S.UNIT };
        while (again.floors.length < r.floors.length) again = S.build(again, old.serverSeed, old.clientSeed, sha256);
        assert.deepEqual(again.floors, r.floors);
    });
    await t.checkLedger();
});

test('repeated and simultaneous requests count once, and one round is open at a time', async () => {
    const p = await newPlayer();
    const { round, balance } = await p.open();
    const other = await p.start({ amount: 5000 });
    assert.deepEqual([other.round.id, other.balance], [round.id, balance], 'the open round comes back, no second bet');
    const builds = await Promise.all([1, 2, 3].map(() => p.build(round)));
    builds.forEach(b => assert.deepEqual(b.round.floors, builds[0].round.floors));
    assert.equal(builds[0].round.floors.length, 2);

    const { round: next } = builds[0].round.open ? builds[0] : await p.open();
    const before = await p.balance();
    const outs = await Promise.all([1, 2, 3].map(() => p.cashOut(next)));
    assert.equal(await p.balance(), before + outs[0].round.payout);
    const late = await p.build(next);
    assert.equal(late.round.open, false);
    assert.equal(late.round.floors.length, next.floors.length, 'no floor after the end');
    await t.checkLedger();
});

test('an open round keeps its seed secret, survives a restart, and belongs to its player only', async () => {
    const [p, q] = [await newPlayer(), await newPlayer()];
    const { round } = await p.open();
    assert.equal((await p.call('fair/rotate', { clientSeed: 'peek', game: 'sky_builder' })).status, 409);
    const secret = (await t.db.query('SELECT server_seed FROM fair_seeds WHERE user_id = $1', [p.id])).rows.map(r => r.server_seed);
    const seen = JSON.stringify([await p.call('fair?game=sky_builder'), await p.call('games/sky-builder'), round]);
    assert.ok(secret.every(s => !seen.includes(s)));
    for (const res of [await q.build(round), await q.cashOut(round)]) assert.equal(res.status, 404);

    const balance = await p.balance();
    await createBank(t.db).refundOpenHands(); // what a restart does
    assert.equal(await p.balance(), balance);
    assert.deepEqual((await p.call('games/sky-builder')).round.floors, round.floors);
    const out = await p.cashOut(round);
    assert.equal(out.balance, balance + out.round.payout);
    assert.equal((await p.call('fair/rotate', { clientSeed: 'now', game: 'sky_builder' })).status, 200);

    const lists = await q.call('games/sky-builder');
    assert.equal(lists.round, null);
    assert.equal(lists.mine.length, 0);
    assert.ok(lists.players.some(r => r.name === `pl***${p.name.at(-1)}`));
    assert.ok(!JSON.stringify(lists).includes(p.name), 'names are shortened');
});

test('bad bets are refused', async () => {
    const p = await newPlayer(500);
    for (const body of [{ amount: 9 }, { amount: 5001 }, { amount: 10.5 }, { amount: '100' }, { boost: 1 }, { bonus: null }, { id: 'x' }, { bonus: true }]) {
        assert.equal((await p.start(body)).status, 400, JSON.stringify(body)); // the last one costs 1000
    }
    assert.equal((await p.call('games/sky-builder/build', { id: crypto.randomUUID(), floors: 0 })).status, 404);
    assert.equal(await p.balance(), 500);
});
