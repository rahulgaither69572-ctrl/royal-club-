const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { LIMBO } = require('../games/limboRules');
const t = require('./support');

test.before(() => t.start());
test.after(() => t.stop());

const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');

async function newPlayer(balance = 100000) {
    const p = await t.player(balance);
    p.ws.close();
    p.call = async (path, body) => {
        const res = await fetch(`http://${t.base}/api/${path}`, {
            method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: p.cookie }, body: body && JSON.stringify(body)
        });
        return { status: res.status, ...await res.json() };
    };
    p.bet = body => p.call('games/limbo', { id: crypto.randomUUID(), target: 200, amount: 100, ...body });
    return p;
}

test('the chance to reach a target is 0.99 / target', () => {
    const rounds = 200000;
    const results = Array.from({ length: rounds }, (_, i) => LIMBO.resultFromHash(sha256(`test:${i}`)));
    for (const target of [101, 150, 200, 1000, 10000]) {
        const p = 99 / target;
        const wins = results.filter(r => r >= target).length;
        assert.ok(Math.abs(wins - rounds * p) < 5 * Math.sqrt(rounds * p * (1 - p)), `${target}: ${wins}`);
    }
    assert.equal(LIMBO.resultFromHash('0'.repeat(64)), 100);
    assert.equal(LIMBO.resultFromHash('f'.repeat(64)), 100000);
    assert.equal(LIMBO.payout(50, 101), 50);
});

test('rounds pay the target multiplier, and can be verified after the seed is revealed', async () => {
    const p = await newPlayer();
    const before = await p.call('fair');
    assert.equal(before.previous, null);
    const played = [];
    let balance = 100000;
    for (let i = 0; i < 25; i++) {
        const target = i % 2 ? 150 : 333;
        const r = await p.bet({ target });
        assert.equal(r.payout, r.result >= target ? target : 0);
        balance += r.payout - 100;
        assert.equal(r.balance, balance);
        assert.equal(r.nonce, i + 1);
        assert.ok(!('seed' in r) && !('serverSeed' in r));
        played.push(r);
    }
    assert.equal(await p.balance(), balance);
    const during = await p.call('fair');
    assert.equal(during.played, 25);
    const { rows } = await t.db.query("SELECT server_seed FROM fair_seeds WHERE user_id = $1", [p.id]);
    assert.ok(rows.every(r => !JSON.stringify(during).includes(r.server_seed)), 'secret seeds are never sent');

    const after = await p.call('fair/rotate', { clientSeed: 'my-own_seed' });
    assert.equal(after.serverHash, before.nextServerHash, 'the announced seed is used next');
    assert.equal(after.clientSeed, 'my-own_seed');
    const old = after.previous;
    assert.equal(sha256(old.serverSeed), before.serverHash, 'the revealed seed is the one announced at the start');
    for (const r of played) {
        assert.equal(LIMBO.resultFromHash(sha256(LIMBO.roundText(old.serverSeed, old.clientSeed, r.nonce))), r.result);
    }
    assert.deepEqual(old.rounds.map(r => r.nonce), Array.from({ length: 20 }, (_, i) => 25 - i));
    assert.equal((await p.bet()).nonce, 1);
    await t.checkLedger();
});

test('the same bet sent again is one round, and many at once stay in order', async () => {
    const p = await newPlayer();
    const id = crypto.randomUUID();
    const answers = await Promise.all(Array.from({ length: 5 }, () => p.bet({ id })));
    assert.equal(new Set(answers.map(a => JSON.stringify(a))).size, 1);
    const many = await Promise.all(Array.from({ length: 15 }, () => p.bet()));
    assert.deepEqual(many.map(r => r.nonce).sort((a, b) => a - b), Array.from({ length: 15 }, (_, i) => i + 2));
    await t.checkLedger();
});

test('bad bets and seeds are refused without using up a round', async () => {
    const p = await newPlayer(40);
    for (const body of [{ target: 100 }, { target: 100001 }, { target: 150.5 }, { target: '200' }, { amount: 9 }, { amount: 5001 }, { amount: -10 }, { id: 1 },
        { amount: 10, target: 105 }, { amount: 50 }]) {
        assert.equal((await p.bet(body)).status, 400, JSON.stringify(body));
    }
    for (const clientSeed of ['', 'a b', '<b>', 'x'.repeat(65), 5]) assert.equal((await p.call('fair/rotate', { clientSeed })).status, 400);
    assert.equal(await p.balance(), 40);
    assert.equal((await p.call('fair')).played, 0);
});
