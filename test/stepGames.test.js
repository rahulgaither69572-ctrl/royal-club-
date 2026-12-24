const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { STEP_GAMES: S } = require('../games/stepRules');
const { createBank } = require('../server/bank');
const { sha256 } = require('../server/fairness');
const t = require('./support');

test.before(() => t.start());
test.after(() => t.stop());

const seedsFor = i => ({ serverSeed: 'rules', clientSeed: 'c', nonce: i });
const CHOICES = { mines: i => i, chicken_road: () => 0, tower_rush: i => i % 3, balloon: () => 0 };
const picksFor = (game, steps) => Array.from({ length: steps }, (_, i) => CHOICES[game](i));

test('the return is as advertised wherever the player stops', () => {
    const rounds = 8000;
    const cases = [['mines', 3, 1, 0.98], ['mines', 3, 5, 0.98], ['mines', 10, 3, 0.98], ['mines', 24, 1, 0.98],
        ['chicken_road', 'easy', 8, 0.97], ['chicken_road', 'medium', 3, 0.97], ['chicken_road', 'hard', 2, 0.97],
        ['tower_rush', 'easy', 4, 0.97], ['tower_rush', 'normal', 2, 0.97], ['tower_rush', 'hard', 2, 0.97],
        ['balloon', 0, 1, 0.97], ['balloon', 0, 6, 0.97]];
    for (const [game, option, stop, rtp] of cases) {
        let sum = 0;
        let squares = 0;
        for (let i = 0; i < rounds; i++) {
            let state;
            for (let steps = 1; steps <= stop && !(state && state.lost); steps++) state = S.play(game, seedsFor(i), option, picksFor(game, steps), sha256);
            const back = state.multiplier / 100;
            sum += back;
            squares += back * back;
        }
        const mean = sum / rounds;
        const error = Math.sqrt((squares / rounds - mean * mean) / rounds);
        assert.ok(Math.abs(mean - rtp) < 4.5 * error + 0.006, `${game} ${option} ${stop}: ${mean} ± ${error}`);
    }
    for (let target = 2; target <= 98; target++) {
        for (const over of [true, false]) {
            const wins = Array.from({ length: 100 }, (_, r) => r).filter(r => S.dice.wins(r, target, over)).length;
            assert.equal(wins, S.dice.chance(target, over));
            assert.ok(Math.abs(wins * S.dice.multiplier(target, over) / 10000 - 0.985) < 0.005);
        }
    }
});

test('a round that was good so far never changes with later steps', () => {
    for (const game of Object.keys(CHOICES)) {
        const option = { mines: 3, chicken_road: 'medium', tower_rush: 'normal', balloon: 0 }[game];
        for (let i = 0; i < 300; i++) {
            let last = 100;
            for (let steps = 1; steps <= 8; steps++) {
                const now = S.play(game, seedsFor(i), option, picksFor(game, steps), sha256);
                if (now.lost) break;
                assert.ok(now.multiplier > last, `${game}: ${last} -> ${now.multiplier}`);
                last = now.multiplier;
            }
        }
    }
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
    p.start = (game, option, body) => p.call(`games/rounds/${game}/start`, { id: crypto.randomUUID(), amount: 100, option, choice: null, ...body });
    p.step = (game, r, choice = CHOICES[game](r.picks.length), steps = r.picks.length) => p.call(`games/rounds/${game}/step`, { id: r.id, steps, choice });
    p.cashOut = (game, r) => p.call(`games/rounds/${game}/cash-out`, { id: r.id });
    return p;
}
const OPTIONS = { mines: 5, chicken_road: 'medium', tower_rush: 'normal', balloon: 0 };

test('rounds move the right chips, hide what is hidden, and can be verified afterwards', async () => {
    const p = await newPlayer();
    let balance = 1000000;
    for (const [game, option] of Object.entries(OPTIONS)) {
        const done = [];
        for (let i = 0; i < 12; i++) {
            let res = await p.start(game, option);
            balance -= 100;
            while (res.round.open && res.round.picks.length < 2) {
                assert.equal(res.balance, balance);
                for (const secret of ['layout', 'seed', 'player']) assert.ok(!(secret in res.round), `${game} shows ${secret}`);
                const { detail } = (await t.db.query('SELECT detail FROM hands WHERE id = $1', [res.round.id])).rows[0];
                assert.ok(!('layout' in detail), 'not stored early either');
                res = await p.step(game, res.round);
                assert.equal(res.status, 200);
            }
            if (res.round.open) res = await p.cashOut(game, res.round);
            assert.ok(res.round.layout, 'shown at the end');
            assert.equal(res.round.payout, res.round.lost ? 0 : res.round.multiplier);
            balance += res.round.payout;
            assert.equal(res.balance, balance);
            done.unshift(res.round);
        }
        const { previous: old } = await p.call('fair/rotate', { clientSeed: 'mine', game });
        assert.equal(old.rounds.length, 12);
        done.forEach((r, i) => {
            assert.equal(old.rounds[i].nonce, r.nonce);
            const again = S.play(game, { ...old, nonce: r.nonce }, r.option, r.picks, sha256);
            assert.deepEqual([again.lost, again.multiplier], [r.lost, r.multiplier]);
            assert.deepEqual(JSON.parse(JSON.stringify(again.layout)), r.layout);
        });
    }
    await t.checkLedger();
});

test('repeated and simultaneous requests count once', async () => {
    const p = await newPlayer();
    let res;
    do res = await p.start('tower_rush', 'easy', { choice: 0 }); while (!res.round.open);
    const same = await p.start('tower_rush', 'hard', { amount: 5000 });
    assert.deepEqual([same.round.id, same.balance], [res.round.id, res.balance], 'the open round comes back, no second bet');
    const steps = await Promise.all([1, 2, 3].map(() => p.step('tower_rush', res.round, 1)));
    steps.forEach(s => assert.equal(s.round.picks.length, 2));

    let open = steps[0];
    while (!open.round.open) open = await p.start('tower_rush', 'easy', { choice: 0 });
    const before = await p.balance();
    const outs = await Promise.all([1, 2, 3].map(() => p.cashOut('tower_rush', open.round)));
    assert.equal(await p.balance(), before + outs[0].round.payout);
    const late = await p.step('tower_rush', open.round);
    assert.equal(late.round.picks.length, open.round.picks.length, 'no step after the end');
    await t.checkLedger();
});

test('an open round keeps its seed secret, survives a restart, and belongs to its player only', async () => {
    const [p, q] = [await newPlayer(), await newPlayer()];
    let res;
    do res = await p.start('mines', 1, { choice: 7 }); while (!res.round.open);
    const refused = await p.call('fair/rotate', { clientSeed: 'peek', game: 'dice' });
    assert.equal(refused.status, 409);
    assert.match(JSON.stringify(refused), /Mines/);
    for (const other of [await q.step('mines', res.round, 3), await q.cashOut('mines', res.round), await p.cashOut('balloon', res.round)]) assert.equal(other.status, 404);
    const balance = await p.balance();
    await createBank(t.db).refundOpenHands(); // what a restart does
    assert.equal(await p.balance(), balance);
    assert.deepEqual((await p.call('games/rounds/mines')).round.picks, [7]);
    assert.equal((await q.call('games/rounds/mines')).round, null);
    assert.equal((await p.step('mines', res.round, 7)).status, 400, 'the same tile again');
    assert.equal((await p.step('mines', res.round, 25)).status, 400);
    assert.equal((await p.cashOut('mines', res.round)).balance, balance + 102);
});

test('dice pays by the rules, once, and can be verified', async () => {
    const p = await newPlayer();
    let balance = 1000000;
    const done = [];
    for (let i = 0; i < 20; i++) {
        const bet = { id: crypto.randomUUID(), amount: 100, target: 50, over: i % 2 === 0 };
        const res = await p.call('games/dice', bet);
        assert.equal(res.payout, S.dice.wins(res.result, 50, bet.over) ? 197 : 0);
        balance += res.payout - 100;
        assert.equal(res.balance, balance);
        assert.deepEqual(await p.call('games/dice', bet), res, 'a repeated request changes nothing');
        done.unshift(res.result);
    }
    const { previous: old } = await p.call('fair/rotate', { clientSeed: 'x', game: 'dice' });
    assert.deepEqual(old.rounds.map(r => S.dice.roll({ ...old, nonce: r.nonce }, sha256)), done);
    await t.checkLedger();
});

test('bad bets are refused', async () => {
    const p = await newPlayer(500);
    for (const [option, body] of [[0], [25], ['3'], [null], [3, { amount: 9 }], [3, { amount: 5001 }], [3, { amount: '100' }], [3, { id: 'x' }], [3, { choice: 25 }], [3, { choice: undefined }], [3, { amount: 1000 }]]) {
        assert.equal((await p.start('mines', option, body)).status, 400, JSON.stringify([option, body]));
    }
    for (const option of ['constructor', 'toString', 3]) assert.equal((await p.start('tower_rush', option)).status, 400);
    for (const game of ['constructor', 'dice', 'poker']) assert.equal((await p.start(game, 3)).status, 404);
    for (const body of [{ target: 1 }, { target: 99 }, { target: 50.5 }, { over: 'x' }, { amount: 5001 }, { target: 98, amount: 10 }]) {
        assert.equal((await p.call('games/dice', { id: crypto.randomUUID(), amount: 100, target: 50, over: false, ...body })).status, 400, JSON.stringify(body));
    }
    assert.equal(await p.balance(), 500);
});
