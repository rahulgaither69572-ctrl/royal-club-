const test = require('node:test');
const assert = require('node:assert/strict');
const { CRASH } = require('../games/crashRules');
const { CrashGame, buildChain, sha256 } = require('../server/crash');
const t = require('./support');
const { quit, wait, table } = t;

test.before(() => t.start({ crash: { bet: 400, end: 150, spread: 20 } }));
test.afterEach(() => t.tablesEmpty()); // the next test must not join a round of this one
test.after(() => t.stop());

const player = balance => t.player(balance, 'crash');
const betting = p => p.until(s => s.phase === 'betting' && p.timeLeft() > 200 && !s.mine[0] && !s.mine[1]);
const bet = async (p, slot, amount, auto = null) => {
    p.send({ type: 'bet', slot, amount, auto });
    await p.until(s => s.mine[slot]);
};
const crashed = (p, round = p.state.round) => p.until(s => s.phase === 'crashed' && s.round === round, 8000);

test('the curve and the seed chain', () => {
    assert.equal(CRASH.multiplierAt(0), 100);
    for (const m of [101, 150, 200, 1000, 100000]) assert.equal(CRASH.multiplierAt(CRASH.msUntil(m) + 0.01), m);
    const chain = buildChain('secret', 50);
    for (let k = 1; k <= 50; k++) assert.equal(sha256(chain[k]), chain[k - 1]);
    const rounds = 100000;
    let reached = 0;
    for (let i = 0; i < rounds; i++) if (CRASH.resultFromSeed(`s${i}`, sha256) >= 200) reached++;
    assert.ok(Math.abs(reached / rounds - 0.495) < 0.008, `${reached} of ${rounds} reach 2x`);
});

test('two bets in one round: one cashed out by hand, one automatic', async () => {
    table.crash = 115; // after about 2.3 seconds
    const p = await player();
    await betting(p);
    await bet(p, 0, 1000);
    await bet(p, 1, 500, 105);
    assert.equal(await p.balance(), 98500);
    await p.until(s => s.phase === 'running');
    assert.equal(p.state.crash, null);
    const chain = (await t.db.query('SELECT * FROM crash_chains')).rows[0];
    const seed = buildChain(chain.terminal_seed, chain.length)[p.state.round];
    assert.equal(sha256(seed), p.state.commit);
    assert.ok(!JSON.stringify(p.messages).includes(seed), 'the seed stays secret during the round');
    await p.until(s => s.mine[1].cashed);
    assert.deepEqual([p.state.mine[1].cashed, p.state.mine[1].payout], [105, 525]);
    p.send({ type: 'cashout', slot: 0 });
    await p.until(s => s.mine[0].cashed);
    const { cashed, payout } = p.state.mine[0];
    assert.ok(cashed >= 105 && cashed < 115);
    assert.equal(payout, cashed * 10);
    p.send({ type: 'cashout', slot: 0 }); // a second press changes nothing
    await crashed(p);
    assert.equal(p.state.crash, 115);
    assert.equal(p.state.balance, 98500 + 525 + payout);
    assert.equal(await p.balance(), p.state.balance);
    quit(p);
    await t.checkLedger();
});

test('an automatic cash out wins at exactly the crash point and loses above it', async () => {
    table.crash = 103;
    const p = await player();
    await betting(p);
    await bet(p, 0, 100, 103);
    await bet(p, 1, 100, 104);
    await crashed(p);
    assert.deepEqual(p.state.mine.map(b => b.payout), [103, 0]);
    await wait(50);
    p.send({ type: 'cashout', slot: 1 });
    assert.match(await p.error(), /Der ho gayi|nahi mili/);
    assert.equal(await p.balance(), 99903);
    quit(p);
});

test('an instant crash loses every bet', async () => {
    table.crash = 100;
    const p = await player();
    await betting(p);
    await bet(p, 0, 100, 101);
    await crashed(p);
    assert.equal(await p.balance(), 99900);
    quit(p);
});

test('cancel, bad bets, and bets after the start', async () => {
    table.crash = 110;
    const p = await player(150);
    await betting(p);
    for (const [body, message] of [[{ slot: 2, amount: 100 }, /Galat/], [{ slot: 0, amount: 5 }, /₹10/], [{ slot: 0, amount: 5001 }, /5,000/],
        [{ slot: 0, amount: 100.5 }, /₹10/], [{ slot: 0, amount: 100, auto: 100 }, /1.01x/], [{ slot: 0, amount: 200 }, /chips nahi/]]) {
        await betting(p);
        p.send({ type: 'bet', ...body });
        assert.match(await p.error(), message, JSON.stringify(body));
    }
    await betting(p);
    p.send({ type: 'bet', slot: 0, amount: 100 });
    p.send({ type: 'bet', slot: 0, amount: 50 });
    assert.match(await p.error(), /lag chuki/);
    await p.until(s => s.mine[0]);
    p.send({ type: 'cancel', slot: 0 });
    await p.until(s => !s.mine[0] && s.balance === 150);
    await p.until(s => s.phase === 'running');
    p.send({ type: 'bet', slot: 0, amount: 100 });
    assert.match(await p.error(), /band/);
    assert.equal(await p.balance(), 150);
    quit(p);
    await t.checkLedger();
});

test('everyone plays the same round; automatic cash out survives a lost connection, leaving cashes out', async () => {
    table.crash = 112;
    const [a, b, c] = [await player(), await player(), await player()];
    await Promise.all([a, b, c].map(betting));
    await Promise.all([bet(a, 0, 100), bet(b, 0, 100, 106), bet(c, 0, 1000)]);
    await a.until(s => s.phase === 'running');
    assert.equal(a.state.betCount, 3);
    assert.ok(a.state.bets.some(x => x.name === c.name && x.amount === 1000));
    b.ws.close();
    await wait(300);
    c.messages = [];
    c.send({ type: 'leave' });
    for (let i = 0; i < 200 && !c.messages.some(m => m.type === 'left'); i++) await wait(5);
    const left = c.messages.find(m => m.type === 'left');
    assert.ok(left.settled[0].payout >= 1000);
    assert.equal(left.balance, 99000 + left.settled[0].payout);
    await crashed(a);
    assert.equal(await b.balance(), 100006);
    assert.equal(await a.balance(), 99900);
    quit(a, c);
});

test('finished rounds can be verified, and each one was fixed by the round before', () => {
    const game = new CrashGame({});
    game.chain = { seeds: buildChain('secret', 40) };
    for (const next of [1, 4, 30]) {
        const { rounds, base } = game.pastRounds(next);
        assert.equal(rounds.length, Math.min(15, next - 1));
        rounds.forEach((r, i) => {
            assert.equal(r.round, next - 1 - i);
            assert.equal(sha256(r.seed), rounds[i + 1] ? rounds[i + 1].seed : base);
            assert.equal(CRASH.resultFromSeed(r.seed, sha256), r.result);
        });
    }
});

test('stopping the server gives open bets back', async () => {
    table.crash = 200;
    const p = await player();
    await betting(p);
    await bet(p, 0, 700);
    await p.until(s => s.phase === 'running');
    assert.equal(await p.balance(), 99300);
    await t.realtime.close();
    assert.equal(await p.balance(), 100000);
    await t.checkLedger();
});
