const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateHand } = require('../server/teenPatti');
const t = require('./support');
const { player, seat, quit, checkBooks, cards, wait, table } = t;

test.before(() => t.start({ start: 250, turn: 1500, side: 400, show: 60 }));
test.after(() => t.stop());
test.afterEach(() => t.tablesEmpty()); // so no test joins a table left over from another

test('hand ranking', () => {
    const order = ['5♠ 3♥ 2♣', 'A♠ K♥ J♣', '2♠ 2♥ 3♣', '2♠ 2♥ A♣', 'A♠ A♥ K♣', '5♠ 3♠ 2♠', 'A♠ K♠ J♠',
        '2♠ 3♥ 4♣', 'Q♠ K♥ J♣', 'A♠ 2♥ 3♣', 'A♠ K♥ Q♣', '2♠ 3♠ 4♠', 'A♠ 2♠ 3♠', 'A♠ K♠ Q♠', '2♠ 2♥ 2♣', 'A♠ A♥ A♣'];
    const scores = order.map(h => evaluateHand(cards(h)).score);
    assert.deepEqual(scores, [...scores].sort((a, b) => a - b));
    assert.equal(new Set(scores).size, scores.length);
    assert.ok(evaluateHand(cards('10♠ 4♥ 3♣')).score > evaluateHand(cards('9♠ 8♥ 6♣')).score);
});

test('a full hand: hidden cards, turns, show and payout', async () => {
    const [a, b, c] = [await player(), await player(), await player()];
    // The player after the dealer gets the first cards: here b, then c, then a
    table.nextDeck = ['2♠ 2♥ 2♣', '9♠ 5♥ 3♣', 'A♠ K♥ 4♣'];
    await seat(50, a, b, c);
    assert.equal(b.state.pot, 150);
    assert.ok(b.state.options, 'b starts');
    assert.equal(a.state.options, null);
    for (const p of [a, b, c]) assert.ok(p.state.players.every(x => !x.cards), 'nobody has looked yet');

    a.send({ type: 'action', action: 'chaal', turn: b.state.options.turn, cost: 50 });
    assert.match(await a.error(), /baari/);
    b.send({ type: 'action', action: 'chaal', turn: b.state.options.turn, cost: 1 });
    assert.match(await b.error(), /badal/);
    b.act('show');
    assert.match(await b.error(), /Show/);

    b.act('see');
    await b.until(s => s.players.find(p => p.you).cards);
    await a.until(s => s.players.find(p => p.name === b.name).seen);
    for (const p of [a, c]) assert.ok(!JSON.stringify(p.messages).includes('"suit"'), 'others never receive the cards');

    assert.equal(b.state.options.chaal, 100, 'seen players pay double');
    b.act('raise');
    await c.until(s => s.options);
    assert.equal(c.state.options.chaal, 100);
    c.act('pack');
    await a.until(s => s.options);
    assert.equal(a.state.options.show, 100);
    a.act('show');
    await b.until(s => s.phase === 'show');
    assert.equal(b.state.players.find(p => p.you).won, 450);
    assert.ok(!a.state.players.find(p => p.name === c.name).cards, 'packed cards stay hidden');
    assert.ok(a.state.players.find(p => p.name === b.name).cards);
    quit(a, b, c);
    assert.deepEqual([await a.balance(), await b.balance(), await c.balance()], [99850, 100200, 99950]);
    await wait(150);
    await checkBooks();
});

test('equal hands: the one who asks for the show loses', async () => {
    const [a, b] = [await player(), await player()];
    table.nextDeck = ['A♠ K♥ 4♣', 'A♥ K♠ 4♦'];
    await seat(50, a, b);
    b.act('show');
    await a.until(s => s.phase === 'show');
    assert.equal(a.state.players.find(p => p.you).won, 150);
    quit(a, b);
});

// b starts, then c, then a. Everyone looks; b and c play chaal, so a can ask c
async function readyForSide(hands) {
    const [a, b, c] = [await player(), await player(), await player()];
    table.nextDeck = hands;
    await seat(50, a, b, c);
    assert.equal(b.state.options.side, null, 'not before looking');
    b.act('see');
    await b.until(s => s.options.chaal === 100);
    assert.equal(b.state.options.side, null, 'the previous player has not looked');
    a.act('see');
    c.act('see');
    await b.until(s => s.players.every(p => p.seen));
    b.act('chaal');
    await c.until(s => s.options);
    c.act('chaal');
    await a.until(s => s.options);
    assert.equal(a.state.options.side, 100);
    a.act('side');
    await c.until(s => s.side && s.side.forYou);
    await b.until(s => s.side);
    assert.equal(b.state.side.forYou, false);
    assert.equal(a.state.options, null);
    return [a, b, c];
}
const cardsOf = (viewer, p) => viewer.state.players.find(x => x.name === p.name).cards;

test('side show: only the two players see the cards, and the lower hand packs', async () => {
    const [a, b, c] = await readyForSide(['9♠ 5♥ 3♣', '2♠ 2♥ 3♦', 'A♠ A♥ 4♣']);
    b.send({ type: 'action', action: 'accept', turn: b.state.side.turn });
    assert.match(await b.error(), /side show/);
    c.send({ type: 'action', action: 'accept', turn: c.state.side.turn });
    await b.until(s => s.options);
    await wait(50);
    assert.ok(b.state.players.find(p => p.name === c.name).packed);
    assert.ok(cardsOf(a, c) && cardsOf(c, a));
    assert.ok(!cardsOf(b, a) && !cardsOf(b, c) && !cardsOf(a, b));
    assert.equal(await a.balance(), 99850);
    b.act('show');
    await a.until(s => s.phase === 'show');
    assert.equal(a.state.players.find(p => p.you).won, 550);
    assert.ok(!cardsOf(b, c), 'the packed hand stays hidden from the third player');
    quit(a, b, c);
});

test('side show: on equal hands the one who asked packs', async () => {
    const [a, b, c] = await readyForSide(['9♠ 5♥ 3♣', 'A♦ A♣ 4♦', 'A♠ A♥ 4♣']);
    c.send({ type: 'action', action: 'accept', turn: c.state.side.turn });
    await b.until(s => s.options);
    assert.ok(b.state.players.find(p => p.name === a.name).packed);
    assert.ok(!b.state.players.find(p => p.name === c.name).packed);
    quit(a, b, c);
});

test('side show: declined, unanswered or left, the game goes on', async () => {
    const deck = ['9♠ 5♥ 3♣', '2♠ 2♥ 3♦', 'A♠ A♥ 4♣'];
    for (const how of ['decline', 'timeout', 'target leaves', 'asker leaves']) {
        const [a, b, c] = await readyForSide(deck);
        if (how === 'decline') c.send({ type: 'action', action: 'decline', turn: c.state.side.turn });
        if (how === 'target leaves') c.send({ type: 'leave' });
        if (how === 'asker leaves') a.send({ type: 'leave' });
        await b.until(s => s.options && !s.side);
        const packed = b.state.players.filter(p => p.packed).length;
        assert.equal(packed, 0, how);
        assert.equal(b.state.players.length, how.endsWith('leaves') ? 2 : 3, how);
        if (c.state && a.state) assert.ok(!cardsOf(a, c) && !cardsOf(c, a), how);
        quit(a, b, c);
        await t.tablesEmpty();
    }
});

test('leaving folds, and the last player wins', async () => {
    const [a, b] = [await player(), await player()];
    table.nextDeck = null;
    await seat(50, a, b);
    a.send({ type: 'leave' });
    await b.until(s => s.phase === 'show');
    assert.equal(await b.balance(), 100050);
    assert.ok(!b.state.players.some(p => p.cards && !p.you));
    await b.until(s => s.phase === 'waiting');
    quit(a, b);
});

test('a dropped player can come back, and an absent one is folded', async () => {
    const [a, b] = [await player(), await player()];
    table.nextDeck = null;
    await seat(50, a, b);
    b.ws.close();
    await a.until(s => s.players.some(p => p.offline));
    b.state = null;
    await b.connect();
    await b.until(s => s.phase === 'betting' && s.options);
    b.ws.close();
    await a.until(s => s.phase === 'show', 4000);
    assert.equal(await a.balance(), 100050);
    await a.until(s => s.phase === 'waiting');
    assert.equal(a.state.players.length, 1);
    quit(a);
});

test('joining needs enough chips, one seat per player, and different boots stay apart', async () => {
    const [poor, a, b] = [await player(3999), await player(), await player()];
    poor.send({ type: 'join', boot: 50 });
    assert.match(await poor.error(), /4,000/);
    a.send({ type: 'join', boot: 50 });
    a.send({ type: 'join', boot: 50 });
    b.send({ type: 'join', boot: 100 });
    await a.until(() => true);
    await b.until(() => true);
    await wait(100);
    assert.equal(a.state.players.length, 1);
    assert.equal(b.state.phase, 'waiting');
    a.send({ type: 'join', boot: 7 });
    quit(poor, a, b);
});

test('connections without a login or from another site are refused', async () => {
    const p = await player();
    const attempt = (headers, game = 'teen_patti') => new Promise(resolve => {
        const socket = t.connect(game, headers);
        const done = result => { socket.close(); resolve(result); };
        socket.on('connect', () => done('open'));
        socket.on('connect_error', err => done(err.message));
    });
    const Origin = `http://${t.base}`;
    assert.equal(await attempt({ Origin }), 'login');
    assert.equal(await attempt({ Origin, Cookie: p.cookie }, 'constructor'), 'game');
    assert.equal(await attempt({ Origin: 'http://evil.example', Cookie: p.cookie }), 'websocket error');
    assert.equal(await attempt({ Cookie: p.cookie }), 'websocket error');
    assert.equal(p.ws.connected, true);
    p.ws.send('not json');
    p.ws.send(null);
    p.ws.send({ type: 'action' });
    assert.match(await p.error(), /join/);
    quit(p);
});

test('stopping the server gives back the bets of an open hand', async () => {
    const [a, b] = [await player(), await player()];
    await seat(500, a, b);
    b.act('chaal');
    await a.until(s => s.options);
    assert.equal(await b.balance(), 99000);
    await t.realtime.close();
    assert.deepEqual([await a.balance(), await b.balance()], [100000, 100000]);
    await checkBooks();
});
