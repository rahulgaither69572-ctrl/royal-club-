// The lotteries. Bets on sides, limits and refunds are tested with Dragon vs Tiger in liveRounds.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { LOTTERIES } = require('../games/lotteryRules');
const { sha256 } = require('../server/liveRounds');
const t = require('./support');
const { quit, table } = t;
const { rooms } = LOTTERIES;

const fast = { bet: 1500, end: 200, spread: 20 };
test.before(() => t.start({ color_30: fast, color_60: fast, trx: fast, k3: fast, '5d': fast }));
test.afterEach(() => t.tablesEmpty());
test.after(() => t.stop());

const range = n => Array.from({ length: n }, (_, i) => i);
const mean = (room, side, results) => results.reduce((sum, r) => sum + rooms[room].multiplier(side, r), 0) / results.length;

test('the exact return of every bet', () => {
    const numbers = range(10).map(number => ({ number }));
    const dice = range(216).map(i => ({ dice: [i % 6 + 1, Math.floor(i / 6) % 6 + 1, Math.floor(i / 36) + 1] }));
    const digits = range(100000).map(i => ({ digits: [...String(i).padStart(5, '0')].map(Number) }));
    for (const [room, results] of [['color_30', numbers], ['trx', numbers], ['k3', dice], ['5d', digits]]) {
        for (const side of rooms[room].sides) {
            const back = mean(room, side, results);
            if (/(big|small|odd|even)$/.test(side)) assert.equal(back, 95, `${room} ${side}`);
            else assert.ok(back >= 89.99 && back <= 96, `${room} ${side}: ${back}`);
        }
    }
    assert.deepEqual([0, 5, 7, 8].map(number => ['red', 'green', 'violet'].map(c => rooms.trx.multiplier(c, { number }))),
        [[150, 0, 450], [0, 150, 450], [0, 200, 0], [200, 0, 0]]);
    assert.ok(!rooms['5d'].isSide('SUM:7') && !rooms.k3.isSide('sum2') && !rooms.trx.isSide('toString'));
});

test('results are spread evenly, and the timers have different ones', () => {
    const n = 20000;
    const counts = { color_30: Array(10).fill(0), trx: Array(10).fill(0), k3: Array(6).fill(0), '5d': Array(10).fill(0) };
    let same = 0;
    for (let i = 0; i < n; i++) {
        const of = room => rooms[room].resultFromSeed(`s${i}`, sha256);
        counts.color_30[of('color_30').number]++;
        const trx = of('trx');
        counts.trx[trx.number]++;
        assert.equal(trx.hash.replace(/\D/g, '').at(-1), String(trx.number));
        of('k3').dice.forEach(d => counts.k3[d - 1]++);
        of('5d').digits.forEach(d => counts['5d'][d]++);
        if (of('color_30').number === of('color_60').number) same++;
    }
    for (const [room, list] of Object.entries(counts)) {
        const all = list.reduce((a, b) => a + b, 0);
        list.forEach((c, i) => assert.ok(Math.abs(c / all - 1 / list.length) < 0.013, `${room} ${i}: ${c} of ${all}`));
    }
    assert.ok(Math.abs(same / n - 0.1) < 0.013, `${same} the same`);
});

test('a round of every game pays what its result says', async () => {
    const bets = { color_30: ['green', 'big', '3'], trx: ['red', 'violet', '0'], k3: ['small', 'triple', 'sum10'], '5d': ['A:big', 'SUM:odd', 'E:4'] };
    await Promise.all(Object.entries(bets).map(async ([room, sides]) => {
        const p = await t.player(10000, room);
        await p.until(s => s.phase === 'betting' && p.timeLeft() > 1000);
        for (const side of sides) p.send({ type: 'bet', side, amount: 100 });
        await p.until(s => s.mine && sides.every(side => s.mine.stakes[side] === 100) && s.balance === 9700);
        assert.equal(p.state.result, null);
        const { commit } = p.state;
        await p.until(s => s.phase === 'result');
        const { result, history } = p.state;
        assert.equal(sha256(history[0].seed), commit);
        assert.deepEqual(rooms[room].resultFromSeed(history[0].seed, sha256), result);
        const payout = sides.reduce((sum, side) => sum + rooms[room].multiplier(side, result), 0);
        assert.equal(p.state.mine.payout, payout);
        await p.until(s => s.balance === 9700 + payout);
        assert.equal(await p.balance(), 9700 + payout);
        quit(p);
    }));
    await t.checkLedger();
    const { rows } = await t.db.query("SELECT DISTINCT game FROM hands ORDER BY game");
    assert.deepEqual(rows.map(r => r.game), ['5d', 'color', 'k3', 'trx']);
});

test('the timers of Win Go are separate rooms; a wrong side is refused', async () => {
    table.lottery = { number: 7 };
    const [a, b] = [await t.player(1000, 'color_30'), await t.player(1000, 'color_60')];
    await a.until(s => s.phase === 'betting' && a.timeLeft() > 1000);
    a.send({ type: 'bet', side: '7', amount: 100 });
    await a.until(s => s.mine);
    await b.until(s => s.phase === 'betting');
    assert.deepEqual([b.state.totals, b.state.players], [{}, 0]);
    assert.notEqual(a.state.chain, b.state.chain);
    await a.until(s => s.balance === 1800);
    const { round } = b.state;
    await b.until(s => s.phase === 'betting' && s.round > round); // a full betting time
    const wrong = ['x', '10', 7, null, 'constructor'];
    b.messages = [];
    for (const side of wrong) b.send({ type: 'bet', side, amount: 100 });
    const errors = () => b.messages.filter(m => m.type === 'error');
    await b.until(() => errors().length === wrong.length);
    errors().forEach(m => assert.match(m.message, /Galat/));
    // Moving to another timer without leaving, as the page does
    await a.connect('color_60');
    await a.until(s => s.chain === b.state.chain);
    assert.equal(await b.balance(), 1000);
    quit(a, b);
});
