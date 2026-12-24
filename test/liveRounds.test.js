// Aviator and Dragon vs Tiger. What they share with Crash is tested in crash.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { AVIATOR } = require('../games/crashRules');
const { DRAGON_TIGER: DT } = require('../games/dragonTigerRules');
const { sha256, buildChain } = require('../server/liveRounds');
const t = require('./support');
const { quit, table } = t;

test.before(() => t.start({ aviator: { bet: 500, end: 150, spread: 20 }, dragon_tiger: { bet: 600, end: 300, spread: 20 } }));
test.afterEach(() => t.tablesEmpty()); // the next test must not join a round of this one
test.after(() => t.stop());

const K = 12; // king of spades
const betting = p => p.until(s => s.phase === 'betting' && p.timeLeft() > 350 && !s.mine);
const bet = async (p, side, amount) => {
    const had = (p.state.mine && p.state.mine.stakes[side]) || 0;
    p.send({ type: 'bet', side, amount });
    await p.until(s => s.mine && s.mine.stakes[side] === had + amount);
};

test('chances and prizes', () => {
    const rounds = 100000;
    const count = { dragon: 0, tiger: 0, tie: 0 };
    let doubled = 0;
    for (let i = 0; i < rounds; i++) {
        const result = DT.resultFromSeed(`s${i}`, sha256);
        assert.ok([result.dragon, result.tiger].every(c => Number.isInteger(c) && c >= 0 && c < 52));
        count[DT.winner(result)]++;
        if (AVIATOR.resultFromSeed(`s${i}`, sha256) >= 200) doubled++;
    }
    assert.ok(Math.abs(count.tie / rounds - 1 / 13) < 0.005, `${count.tie} ties`);
    assert.ok(Math.abs(count.dragon / rounds - 6 / 13) < 0.008 && Math.abs(count.tiger / rounds - 6 / 13) < 0.008, JSON.stringify(count));
    assert.ok(Math.abs(doubled / rounds - 0.485) < 0.008, `${doubled} reach 2x`);
    for (const [result, prizes] of [[{ dragon: K, tiger: 0 }, [200, 0, 0]], [{ dragon: 0, tiger: K }, [0, 0, 200]], [{ dragon: 5, tiger: 18 }, [50, 900, 50]]]) {
        assert.deepEqual(DT.SIDES.map(side => DT.multiplier(side, result)), prizes);
    }
    for (const m of [101, 200, 10000]) assert.equal(AVIATOR.multiplierAt(AVIATOR.msUntil(m) + 0.01), m);
});

test('Dragon vs Tiger: everyone plays the same round, the cards stay secret until bets are closed', async () => {
    table.cards = { dragon: K, tiger: 0 };
    const [a, b] = [await t.player(100000, 'dragon_tiger'), await t.player(100000, 'dragon_tiger')];
    await Promise.all([betting(a), betting(b)]);
    await bet(a, 'dragon', 500);
    await bet(a, 'dragon', 100);
    await bet(a, 'tie', 50);
    await bet(b, 'tiger', 1000);
    await a.until(s => s.totals.tiger === 1000);
    assert.deepEqual(a.state.totals, { dragon: 600, tie: 50, tiger: 1000 });
    assert.equal(a.state.result, null);
    const chain = (await t.db.query("SELECT * FROM crash_chains WHERE game = 'dragon_tiger'")).rows[0];
    const seed = buildChain(chain.terminal_seed, chain.length)[a.state.round];
    assert.equal(sha256(seed), a.state.commit);
    assert.ok(!JSON.stringify([a.messages, b.messages]).includes(seed));

    const { round } = a.state;
    await a.until(s => s.phase === 'result' && s.balance === 100550);
    assert.deepEqual(a.state.result, table.cards);
    assert.equal(a.state.mine.payout, 1200);
    assert.equal(a.state.history[0].seed, seed);
    await b.until(s => s.round > round);
    assert.deepEqual([await a.balance(), await b.balance()], [100550, 99000]);
    const { detail } = (await t.db.query("SELECT detail FROM hands WHERE game = 'dragon_tiger' AND (detail->>'round')::int = $1", [round])).rows[0];
    assert.deepEqual(detail.result, table.cards);
    assert.deepEqual(detail.players.map(p => p.payout).sort(), [0, 1200]);
    quit(a, b);
    await t.checkLedger();
});

test('Dragon vs Tiger: a tie, taking bets back, and leaving', async () => {
    table.cards = { dragon: 5, tiger: 18 };
    const [a, b] = [await t.player(10000, 'dragon_tiger'), await t.player(10000, 'dragon_tiger')];
    await Promise.all([betting(a), betting(b)]);
    await bet(b, 'tie', 200);
    b.send({ type: 'leave' });
    await b.until(() => true).catch(() => {});
    for (let i = 0; i < 200 && b.state; i++) await t.wait(5);
    assert.equal(await b.balance(), 10000, 'leaving gives the bet back');
    await bet(a, 'tie', 100);
    a.send({ type: 'clear' });
    await a.until(s => !s.mine && s.balance === 10000);
    await betting(a);
    await bet(a, 'dragon', 101);
    await bet(a, 'tie', 100);
    await a.until(s => s.phase === 'result' && s.balance === 10000 - 201 + 950);
    quit(a, b);
    await t.checkLedger();
});

test('Dragon vs Tiger: bad bets, the limit of a round, and bets that come too late', async () => {
    table.cards = { dragon: K, tiger: 0 };
    const p = await t.player(6000, 'dragon_tiger');
    for (const body of [{ side: 'x', amount: 100 }, { side: 'constructor', amount: 100 }, { side: 'dragon', amount: 9 }, { side: 'dragon', amount: 10.5 }, { side: 'dragon', amount: 5001 }]) {
        await betting(p);
        p.send({ type: 'bet', ...body });
        assert.match(await p.error(), /Galat/, JSON.stringify(body));
    }
    await betting(p);
    [1, 2, 3].forEach(() => p.send({ type: 'bet', side: 'tiger', amount: 2000 })); // together above 5000
    assert.match(await p.error(), /5,000/);
    await p.until(s => s.mine && s.mine.stakes.tiger === 4000 && s.balance === 2000);
    await p.until(s => s.phase === 'result');
    p.messages = [];
    p.send({ type: 'bet', side: 'tiger', amount: 100 });
    assert.match(await p.error(), /band/);
    await betting(p);
    p.send({ type: 'bet', side: 'dragon', amount: 2500 });
    assert.match(await p.error(), /chips nahi/);
    await p.until(s => !s.mine);
    assert.equal(await p.balance(), 2000);
    quit(p);
    await t.checkLedger();
});

test('Aviator has its own rounds, limits and seeds', async () => {
    table.aviator = 150;
    const p = await t.player(10000, 'aviator');
    await p.until(s => s.phase === 'betting' && s.msLeft > 300);
    p.send({ type: 'bet', slot: 0, amount: 100, auto: 10001 });
    assert.match(await p.error(), /100x/);
    await p.until(s => s.phase === 'betting' && s.msLeft > 300);
    p.send({ type: 'bet', slot: 0, amount: 1000, auto: 120 });
    p.send({ type: 'bet', slot: 1, amount: 100, auto: 200 });
    await p.until(s => s.mine[0] && s.mine[1]);
    await p.until(s => s.phase === 'crashed' && s.mine[0]);
    assert.equal(p.state.crash, 150);
    assert.deepEqual(p.state.mine.map(b => b.payout), [1200, 0]);
    await p.until(s => s.balance === 10100);
    const { rows } = await t.db.query('SELECT game, count(*) AS n FROM crash_chains GROUP BY game ORDER BY game');
    assert.deepEqual(rows.map(r => r.game), ['aviator', 'dragon_tiger']);
    quit(p);
    await t.checkLedger();
});

test('stopping the server gives open bets back', async () => {
    table.cards = null;
    const p = await t.player(1000, 'dragon_tiger');
    await betting(p);
    await bet(p, 'dragon', 700);
    await t.realtime.close();
    assert.equal(await p.balance(), 1000);
    await t.checkLedger();
});
