const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { INSTANT_GAMES: G } = require('../games/instantRules');
const { sha256 } = require('../server/fairness');
const t = require('./support');

test.before(() => t.start());
test.after(() => t.stop());

const near = (value, wanted, error, name) => assert.ok(Math.abs(value - wanted) < error, `${name}: ${value}, expected ${wanted}`);

test('the return of the wheel, the slot and the tickets, worked out exactly', () => {
    const { slices } = G.wheelout;
    assert.equal(slices.reduce((s, x) => s + x.weight, 0), 1000);
    assert.equal(slices.reduce((s, x) => s + x.weight * x.multiplier, 0), 97000);

    const { symbols, lines } = G.fortune_gems;
    let line = 0;
    symbols.forEach((a, i) => symbols.forEach((b, j) => symbols.forEach((c, k) => {
        line += a.weight * b.weight * c.weight / 1e6 * G.fortune_gems.lineMultiplier([i, j, k]) / 100;
    })));
    near(line * lines.length, 0.97, 0.01, 'Fortune Gems');

    const { prizes, WIN_CHANCE } = G.scratch;
    near(prizes.reduce((s, p) => s + p.weight * p.multiplier, 0) / 100 / 100000 * WIN_CHANCE, 0.97, 0.002, 'Scratch');
});

test('dealt rounds follow the rules and the expected chances', () => {
    const rounds = 20000;
    const count = { first: 0, black: 0, won: 0, slices: Array(10).fill(0), symbols: Array(7).fill(0) };
    for (let nonce = 0; nonce < rounds; nonce++) {
        const play = (game, bet) => G.play(game, { serverSeed: 's', clientSeed: 'c', nonce }, bet, sha256);
        const ab = play('andar_bahar', { andar: 100, bahar: 100 });
        const all = [ab.joker, ...ab.cards];
        assert.equal(new Set(all).size, all.length, 'one deck');
        assert.equal(ab.cards.filter(c => c % 13 === ab.joker % 13).length, 1);
        assert.equal(ab.cards.at(-1) % 13, ab.joker % 13);
        const first = G.andar_bahar.firstSide(ab.joker);
        assert.equal(ab.payout, ab.winner === first ? 190 : 200);
        if (ab.winner === first) count.first++;
        if (first === 'andar') count.black++;

        const ticket = play('scratch', { amount: 100 });
        const most = Math.max(...ticket.tiles.map(p => ticket.tiles.filter(q => q === p).length));
        assert.equal(ticket.tiles.length, 9);
        assert.equal(most, ticket.payout ? 3 : 2);
        if (ticket.payout) {
            assert.equal(ticket.payout, G.scratch.prizes[G.scratch.winner(ticket.tiles)].multiplier);
            count.won++;
        } else assert.equal(G.scratch.winner(ticket.tiles), null);

        count.slices[play('wheelout', { amount: 100 }).slice]++;
        play('fortune_gems', { amount: 100 }).grid.forEach(s => count.symbols[s]++);
    }
    near(count.black / rounds, 0.5, 0.017, 'black jokers');
    near(count.first / rounds, 0.515, 0.017, 'first side'); // the usual figure for Andar Bahar
    near(count.won / rounds, 0.38, 0.016, 'winning tickets');
    count.slices.forEach((n, i) => near(n / rounds, G.wheelout.slices[i].weight / 1000, 0.016, `slice ${i}`));
    count.symbols.forEach((n, i) => near(n / rounds / 9, G.fortune_gems.symbols[i].weight / 100, 0.006, `symbol ${i}`));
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
    p.play = (game, bet) => p.call(`games/play/${game}`, { id: crypto.randomUUID(), ...bet });
    return p;
}

test('rounds move the right chips, count once, and can be verified afterwards', async () => {
    const p = await newPlayer();
    let balance = 1000000;
    for (const game of ['andar_bahar', 'fortune_gems', 'wheelout', 'scratch']) {
        const done = [];
        for (let i = 0; i < 10; i++) {
            const bet = { id: crypto.randomUUID(), amount: 100 };
            if (game === 'andar_bahar') Object.assign(bet, { andar: 60, bahar: 40, joker: (await p.call('games/andar-bahar')).joker });
            const res = await p.play(game, bet);
            assert.equal(res.status, 200, JSON.stringify(res));
            assert.ok(!('seed' in res) && !('player' in res));
            balance += res.payout - 100;
            assert.equal(res.balance, balance);
            assert.deepEqual(await p.play(game, bet), res, 'a repeated request changes nothing');
            done.unshift(res);
        }
        const { previous: old } = await p.call('fair/rotate', { clientSeed: 'mine', game });
        assert.equal(old.rounds.length, 10);
        old.rounds.forEach((r, i) => {
            const again = G.play(game, { ...old, nonce: r.nonce }, r, sha256);
            for (const key of Object.keys(again)) {
                assert.deepEqual(r[key], again[key]);
                assert.deepEqual(done[i][key], again[key]);
            }
        });
    }
    await t.checkLedger();
});

test('a bet on an old joker is refused and costs nothing', async () => {
    const p = await newPlayer(1000);
    const { joker } = await p.call('games/andar-bahar');
    assert.equal((await p.call('games/andar-bahar')).joker, joker, 'it stays until the next round');
    const before = (await p.call('fair')).played;
    const wrong = await p.play('andar_bahar', { andar: 100, bahar: 0, joker: (joker + 1) % 52 });
    assert.equal(wrong.status, 409);
    assert.equal(await p.balance(), 1000);
    assert.equal((await p.call('fair')).played, before, 'no round was used up');
    assert.equal((await p.play('andar_bahar', { andar: 100, bahar: 0, joker })).status, 200);
});

test('bad bets are refused', async () => {
    const p = await newPlayer(500);
    for (const [game, bet] of [['wheelout', { amount: 9 }], ['wheelout', { amount: 5001 }], ['scratch', { amount: 10.5 }], ['fortune_gems', { amount: '100' }], ['scratch', { amount: 1000 }], ['scratch', { id: 'x', amount: 100 }],
        ['andar_bahar', { andar: -100, bahar: 200, joker: 1 }], ['andar_bahar', { andar: 0, bahar: 0, joker: 1 }], ['andar_bahar', { andar: 5, bahar: 10, joker: 1 }],
        ['andar_bahar', { andar: 3000, bahar: 3000, joker: 1 }], ['andar_bahar', { andar: 100, bahar: 0 }], ['andar_bahar', { andar: 100, bahar: 0, joker: 52 }]]) {
        assert.equal((await p.play(game, bet)).status, 400, JSON.stringify([game, bet]));
    }
    for (const game of ['constructor', 'play', 'poker']) assert.equal((await p.play(game, { amount: 100 })).status, 404);
    assert.equal(await p.balance(), 500);
});
