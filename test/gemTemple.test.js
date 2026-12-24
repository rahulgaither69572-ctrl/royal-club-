const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { GEM_TEMPLE: G } = require('../games/gemTempleRules');
const t = require('./support');

test.before(() => t.start());
test.after(() => t.stop());
const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');

test('the return is 97% with and without the extra bet, and the largest win is 15,000x', () => {
    const total = Object.values(G.SYMBOLS).reduce((s, x) => s + x.weight, 0);
    const chance = name => G.SYMBOLS[name].weight / total;
    // Every possible line, judged by the real rules in the middle row of a grid without other wins
    let line = 0;
    const names = Object.keys(G.SYMBOLS);
    for (const a of names) for (const b of names) for (const c of names) {
        const win = G.wins(['x1', 'x2', 'x3', a, b, c, 'y1', 'y2', 'y3']).find(w => w.cells[0] === 3);
        if (win) line += chance(a) * chance(b) * chance(c) * win.pays;
    }
    const mean = (list, value) => list.reduce((s, [v, w]) => s + value(v) * w, 0) / list.reduce((s, [, w]) => s + w, 0);
    const wheel = mean(G.WHEEL, v => v);
    for (const [mode, cost] of [['normal', 1], ['extra', 1.5]]) {
        const rtp = (5 * line * mean(G.SPECIAL[mode], v => (v === 'wheel' ? 1 : v)) + wheel * mean(G.SPECIAL[mode], v => Number(v === 'wheel'))) / cost;
        assert.ok(Math.abs(rtp - 0.97) < 0.001, `${mode}: ${rtp}`);
    }
    assert.equal(G.wins(Array(9).fill('wild')).reduce((s, w) => s + w.pays, 0) * 15, 15000);
});

test('lines, wilds and drawn symbols', () => {
    const pays = text => G.wins(text.split(' ')).map(w => w.pays);
    assert.deepEqual(pays('k k k a q j q j a'), [0.8]);
    assert.deepEqual(pays('wild a k q k a k j q'), [0.8]); // k k k from bottom left to top right
    assert.deepEqual(pays('wild ruby wild a q j k j a'), [5]);
    assert.deepEqual(pays('a k q j a k q j k'), []);
    const drawn = {};
    const spins = 20000;
    for (let i = 0; i < spins; i++) for (const s of G.play('server', 'client', i, 10, false, sha256).grid) drawn[s] = (drawn[s] || 0) + 1;
    for (const [name, { weight }] of Object.entries(G.SYMBOLS)) {
        const p = weight / 100;
        assert.ok(Math.abs(drawn[name] - spins * 9 * p) < 5 * Math.sqrt(spins * 9 * p * (1 - p)), `${name}: ${drawn[name]}`);
    }
    // Every prize is a whole number of chips
    for (const { pays: p } of Object.values(G.SYMBOLS)) assert.ok(Math.abs(p * 10 - Math.round(p * 10)) < 1e-9);
});

async function newPlayer(balance) {
    const p = await t.player(balance);
    p.ws.close();
    p.call = async (path, body) => {
        const res = await fetch(`http://${t.base}/api/${path}`, {
            method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: p.cookie }, body: body && JSON.stringify(body)
        });
        return { status: res.status, ...await res.json() };
    };
    p.spin = body => p.call('games/gem-temple', { id: crypto.randomUUID(), amount: 100, extra: false, ...body });
    return p;
}

test('spins move the right chips and can be verified, next to Limbo rounds with the same seeds', async () => {
    const p = await newPlayer(1000000);
    let balance = 1000000;
    const spins = [];
    for (let i = 0; i < 24; i++) {
        const s = await p.spin({ extra: i % 2 === 1 });
        assert.equal(s.cost, i % 2 ? 150 : 100);
        balance += s.payout - s.cost;
        assert.equal(s.balance, balance);
        assert.ok(!('seed' in s) && !('player' in s));
        spins.push(s);
    }
    await p.call('games/limbo', { id: crypto.randomUUID(), target: 200, amount: 100 });
    const old = (await p.call('fair/rotate', { clientSeed: 'mine', game: 'gem_temple' })).previous;
    assert.equal(sha256(old.serverSeed), old.serverHash);
    assert.deepEqual(old.rounds.map(r => r.nonce), Array.from({ length: 20 }, (_, i) => 24 - i));
    for (const s of spins) {
        const again = G.play(old.serverSeed, old.clientSeed, s.nonce, s.amount, s.extra, sha256);
        assert.deepEqual(again, { grid: s.grid, special: s.special, wheel: s.wheel, payout: s.payout });
    }
    assert.deepEqual((await p.call('fair?game=limbo')).previous.rounds.map(r => r.nonce), [25]);
    await t.checkLedger();
});

test('a repeated request is one spin, and bad bets are refused', async () => {
    const p = await newPlayer(140);
    for (const body of [{ amount: 5 }, { amount: 15 }, { amount: 5010 }, { amount: '100' }, { amount: -100 }, { extra: 1 }, { id: 'x' }, { extra: true }]) {
        assert.equal((await p.spin(body)).status, 400, JSON.stringify(body)); // the last one costs 150
    }
    assert.equal(await p.balance(), 140);
    const id = crypto.randomUUID();
    const answers = await Promise.all([1, 2, 3].map(() => p.spin({ id })));
    assert.equal(new Set(answers.map(a => JSON.stringify([a.grid, a.nonce, a.payout, a.balance]))).size, 1);
    assert.equal(await p.balance(), 40 + answers[0].payout);
    await t.checkLedger();
});
