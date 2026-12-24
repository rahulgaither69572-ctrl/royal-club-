const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { flip } = require('../server/coinFlip');
const t = require('./support');

test.before(() => t.start());
test.after(() => t.stop());

async function newPlayer(balance) {
    const p = await t.player(balance);
    p.ws.close();
    p.flip = async (body, cookie = p.cookie) => {
        const res = await fetch(`http://${t.base}/api/games/coin-flip`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
            body: JSON.stringify({ id: crypto.randomUUID(), side: 'heads', amount: 100, ...body })
        });
        return { status: res.status, ...await res.json() };
    };
    return p;
}

test('payout and fairness of the coin', () => {
    assert.deepEqual(flip('tails', 50, () => 1), { side: 'tails', amount: 50, result: 'tails', payout: 98 });
    assert.equal(flip('tails', 50, () => 0).payout, 0);
    let heads = 0;
    for (let i = 0; i < 100000; i++) if (flip('heads', 50).payout) heads++;
    assert.ok(Math.abs(heads - 50000) < 1000, `${heads} heads in 100000`); // over 6 standard deviations
});

test('every bet moves exactly the chips it reports', async () => {
    const p = await newPlayer(10000);
    let expected = 10000;
    for (let i = 0; i < 20; i++) {
        const side = i % 2 ? 'heads' : 'tails';
        const r = await p.flip({ side });
        assert.equal(r.payout, r.result === side ? 196 : 0);
        expected += r.payout - 100;
        assert.equal(r.balance, expected);
    }
    assert.equal(await p.balance(), expected);
    await t.checkLedger();
});

test('sending the same bet again does not bet twice', async () => {
    const [p, other] = [await newPlayer(10000), await newPlayer(10000)];
    const id = crypto.randomUUID();
    const answers = await Promise.all(Array.from({ length: 5 }, () => p.flip({ id })));
    assert.equal(new Set(answers.map(a => JSON.stringify(a))).size, 1);
    assert.equal(await p.balance(), answers[0].balance);
    assert.equal((await other.flip({ id })).status, 400, 'an id belongs to one player');
    assert.equal(await other.balance(), 10000);
});

test('bad bets are refused, and nobody can bet more than they have', async () => {
    const p = await newPlayer(120);
    for (const body of [{ amount: 0 }, { amount: -100 }, { amount: 75 }, { amount: 5050 }, { amount: '100' }, { side: 'edge' }, { id: 'x' }]) {
        assert.equal((await p.flip(body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await p.flip({ amount: 150 })).status, 400);
    assert.equal(await p.balance(), 120);
    assert.equal((await p.flip({}, 'rc_session=wrong')).status, 401);
    await Promise.all(Array.from({ length: 10 }, () => p.flip()));
    assert.ok(await p.balance() >= 0);
});
