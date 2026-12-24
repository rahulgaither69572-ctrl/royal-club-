const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeRummyHand } = require('../games/rummyHand');
const t = require('./support');
const { quit, checkBooks, wait, table } = t;

const timing = { start: 250, turn: 10000, show: 150 }; // read again for every new table
test.before(() => t.start(timing));
test.after(() => t.stop());
test.afterEach(() => t.tablesEmpty());

const player = balance => t.player(balance, 'rummy');
const seat = (...players) => t.seat(2, ...players);
const parse = text => text.split(' ').map((c, i) => {
    const name = c.slice(0, -1);
    const rank = { A: 1, J: 11, Q: 12, K: 13 }[name] || Number(name);
    return { id: String(i), suit: c.slice(-1), name, rank, points: rank === 1 || rank > 9 ? 10 : rank };
});
const move = (p, action, extra) => p.send({ type: 'action', action, turn: p.state.options?.turn, ...extra });
const cardId = (p, text) => p.state.cards.find(c => c.name + c.suit === text).id;
const pick = async (p, from) => {
    move(p, 'pick', { from });
    await p.until(s => s.options?.picked);
};
const see = (viewer, p) => viewer.state.players.find(x => x.name === p.name);

// Complete once its 13 cards are 3 sequences and a set; joker is 9
const GOOD = 'A♠ 2♠ 3♠ 4♥ 5♥ 6♥ 7♣ 8♣ 9♣ K♠ K♥ K♦ 5♦';
const BAD = 'A♥ 3♥ J♥ 2♣ 5♣ J♣ 3♦ 7♦ Q♦ 6♠ 8♠ J♠ 4♦'; // no sequence: 10+3+10+2+5+10+3+7+10+6+8+10+4 = 88, capped at 80
const REST = ['9♦', '2♦']; // joker, open card

test('judging hands', () => {
    const joker = { rank: 9 };
    const check = text => analyzeRummyHand(parse(text), joker);
    assert.equal(check('A♠ 2♠ 3♠ 4♥ 5♥ 6♥ 7♣ 8♣ 9♣ K♠ K♥ K♦ K♣').isValid, true);
    assert.equal(check('Q♠ K♠ A♠ 4♥ 5♥ 6♥ 7♥ 2♣ 2♦ 2♥ J♠ J♥ 9♦').isValid, true, 'high ace, and a joker in a set');
    assert.equal(check('A♠ 2♠ 3♠ 4♠ 5♥ 5♣ 5♦ 7♣ 7♦ 7♥ K♠ K♥ K♦').isValid, false, 'one sequence is not enough');
    assert.equal(check('4♥ 5♥ 9♦ 6♣ 7♣ 9♠ K♠ K♥ K♦ 2♠ 2♥ 2♦ 2♣').isValid, false, 'no pure sequence');
    assert.equal(check('K♠ A♠ 2♠ 4♥ 5♥ 6♥ 7♣ 8♣ 10♣ K♥ K♦ K♣ 3♦').isValid, false, 'a sequence does not go round the corner');
    assert.equal(check(BAD).points, 80);
});

test('a full hand: hidden cards, turn rules, declare and payout', async () => {
    const [a, b] = [await player(), await player()];
    // b plays first and gets the first cards; the closed deck starts with K♣
    table.nextDeck = [GOOD, BAD, ...REST, 'K♣'];
    await seat(a, b);
    assert.deepEqual([await a.balance(), await b.balance()], [99840, 99840], 'the most a hand can cost is held');
    assert.equal(b.state.cards.length, 13);
    assert.ok(!see(b, a).cards && !see(a, b).cards);
    assert.equal(a.state.options, null);

    move(a, 'pick', { from: 'closed' });
    assert.match(await a.error(), /baari/);
    move(b, 'discard', { card: b.state.cards[0].id });
    assert.match(await b.error(), /uthayein/);
    await pick(b, 'closed');
    assert.equal(b.state.cards.length, 14);
    await a.until(s => s.players.some(p => p.action === 'Closed se uthaya'));
    assert.ok(!JSON.stringify(a.messages).includes('"K♣') && !a.messages.some(m => JSON.stringify(m).includes('♣K')), 'the drawn card stays secret');
    move(b, 'pick', { from: 'open' });
    assert.match(await b.error(), /utha chuke/);
    move(b, 'drop');
    assert.match(await b.error(), /pehle/);
    move(b, 'discard', { card: 'nonsense' });
    assert.match(await b.error(), /nahi hai/);

    move(b, 'declare', { card: cardId(b, '5♦') });
    await a.until(s => s.phase === 'show');
    await b.until(s => s.phase === 'show');
    assert.equal(see(b, b).won, 160);
    assert.equal(see(a, a).points, 80);
    assert.ok(see(a, b).cards && see(b, a).cards, 'cards open after a declare');
    assert.deepEqual([await a.balance(), await b.balance()], [99840, 100160]);
    const { rows } = await t.db.query('SELECT total_wins FROM users WHERE id = $1', [b.id]);
    assert.equal(Number(rows[0].total_wins), 160, 'returned chips are not winnings');
    quit(a, b);
    await checkBooks();
});

test('the open card cannot be put straight back, and the next player can take the discard', async () => {
    const [a, b] = [await player(), await player()];
    table.nextDeck = [GOOD, BAD, ...REST];
    await seat(a, b);
    await pick(b, 'open');
    move(b, 'discard', { card: cardId(b, '2♦') });
    assert.match(await b.error(), /usi baari/);
    move(b, 'discard', { card: cardId(b, '5♦') });
    await a.until(s => s.options);
    assert.equal(a.state.open.name + a.state.open.suit, '5♦');
    await pick(a, 'open');
    assert.ok(cardId(a, '5♦'));
    assert.equal(b.state.cards.length, 13);
    quit(a, b);
});

test('first drop costs 20 points, middle drop 40, and the rest play on', async () => {
    const [a, b, c] = [await player(), await player(), await player()];
    table.nextDeck = null;
    await seat(a, b, c);
    move(b, 'drop');
    await c.until(s => s.options);
    assert.equal(await b.balance(), 99960, 'the rest is given back at once');
    await pick(c, 'closed');
    move(c, 'discard', { card: c.state.options.picked });
    await a.until(s => s.options);
    await pick(a, 'closed');
    move(a, 'discard', { card: a.state.options.picked });
    await c.until(s => s.options);
    move(c, 'drop');
    await a.until(s => s.phase === 'show');
    assert.equal(see(a, a).won, 120);
    assert.ok(!see(a, c).cards && !see(c, a).cards, 'nobody has to show');
    assert.deepEqual([await a.balance(), await b.balance(), await c.balance()], [100120, 99960, 99920]);
    quit(a, b, c);
    await checkBooks();
});

test('a wrong declare costs 80 points and the others play on', async () => {
    const [a, b, c] = [await player(), await player(), await player()];
    table.nextDeck = null;
    await seat(a, b, c);
    await pick(b, 'closed');
    move(b, 'declare', { card: b.state.cards[0].id });
    await c.until(s => s.options);
    assert.equal(see(c, b).out, true);
    assert.ok(!see(c, b).cards);
    assert.equal(await b.balance(), 99840);
    c.send({ type: 'leave' });
    await a.until(s => s.phase === 'show');
    assert.deepEqual([await a.balance(), await c.balance()], [100200, 99960]);
    quit(a, b, c);
    await checkBooks();
});

test('leaving after taking the open card puts it back and gives the change', async () => {
    const [a, b, c] = [await player(), await player(), await player()];
    table.nextDeck = null;
    await seat(a, b, c);
    const { open } = b.state;
    await pick(b, 'open');
    b.messages = [];
    b.send({ type: 'leave' });
    await c.until(s => s.options);
    assert.equal(c.state.open.id, open.id);
    await wait(30);
    assert.equal(b.messages.find(m => m.type === 'left').balance, 99920);
    quit(a, b, c);
});

test('an absent player misses one turn, then is dropped and loses the seat', async () => {
    const [a, b] = [await player(), await player()];
    table.nextDeck = null;
    timing.turn = 1000;
    await seat(a, b);
    timing.turn = 10000;
    await a.until(s => s.options);
    assert.equal(see(a, b).action, 'Time up');
    assert.equal(b.state.cards.length, 13);
    await pick(a, 'closed');
    move(a, 'discard', { card: a.state.options.picked });
    await a.until(s => s.phase === 'show');
    assert.equal(see(a, a).won, 80);
    await a.until(s => s.phase === 'waiting');
    assert.ok(b.messages.some(m => m.type === 'left' && /baari/.test(m.message)));
    quit(a, b);
});

test('six players: the open pile is reshuffled when the closed deck runs out, and no card is lost', async () => {
    const all = [];
    for (let i = 0; i < 6; i++) all.push(await player());
    table.nextDeck = null;
    timing.start = 1500;
    await seat(...all);
    timing.start = 250;
    let reshuffled = false;
    for (let i = 0; i < 60; i++) {
        let p;
        while (!(p = all.find(x => x.state.options && !x.state.options.picked))) await wait(2);
        const before = p.state.stock;
        await pick(p, 'closed');
        if (p.state.stock > before) reshuffled = true;
        const { turn } = p.state.options;
        move(p, 'discard', { card: p.state.options.picked });
        await p.until(s => s.options?.turn !== turn);
    }
    assert.ok(reshuffled);
    await wait(30);
    const ids = all.flatMap(p => p.state.cards.map(c => c.id));
    assert.equal(new Set(ids).size, 78);
    quit(...all);
    await t.tablesEmpty();
    await checkBooks();
});

test('opening 3 Patti gives up the Rummy seat', async () => {
    const [a, b] = [await player(), await player()];
    table.nextDeck = null;
    await seat(a, b);
    const old = b.ws;
    await b.connect('teen_patti');
    await a.until(s => s.phase === 'show');
    for (let i = 0; i < 100 && !b.messages.some(m => m.type === 'ready' && b.ws !== old); i++) await wait(5);
    assert.equal(await b.balance(), 99960);
    b.messages = [];
    b.send({ type: 'join', boot: 50 });
    await b.until(s => s.game === 'teen_patti');
    quit(a, b);
});

test('a dropped connection keeps the seat and the cards', async () => {
    const [a, b] = [await player(), await player()];
    table.nextDeck = null;
    await seat(a, b);
    const before = b.state.cards.map(c => c.id);
    b.ws.close();
    await a.until(s => s.players.some(p => p.offline));
    b.state = null;
    await b.connect();
    await b.until(s => s.phase === 'playing');
    assert.deepEqual(b.state.cards.map(c => c.id), before);
    quit(a, b);
});

test('not enough chips, and a server stop returns everything', async () => {
    const [poor, a, b] = [await player(159), await player(), await player()];
    poor.send({ type: 'join', boot: 2 });
    assert.match(await poor.error(), /160/);
    a.send({ type: 'join', boot: 50 });
    assert.match(await a.error(), /Galat/);
    await seat(a, b);
    move(b, 'drop');
    await a.until(s => s.phase === 'show');
    await a.until(s => s.phase === 'playing');
    quit(poor);
    await t.realtime.close();
    assert.deepEqual([await a.balance(), await b.balance()], [100040, 99960]);
    await checkBooks();
});
