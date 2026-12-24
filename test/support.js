// Shared by the table tests: a server with an in-memory database, and players that connect to it
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { io } = require('socket.io-client');
const { openDb } = require('../server/db');
const { createServer } = require('../api/dist/server'); // npm run build makes it from api/src
const totp = require('../server/totp');

const NAMES = { A: 14, K: 13, Q: 12, J: 11 };
const cards = text => text.split(' ').map(c => ({ suit: c.slice(-1), name: c.slice(0, -1), rank: NAMES[c.slice(0, -1)] || Number(c.slice(0, -1)) }));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

let db, app, realtime, openAdminSetup, base;
const table = { nextDeck: null, crash: null, aviator: null, cards: null, lottery: null }; // hands in dealing order, or null for a random shuffle

async function start(timing, options) {
    db = await openDb({ memory: true });
    ({ app, realtime, openAdminSetup } = await createServer(db, { secureCookies: false, ...options, timing, decks: { teen_patti: nextDeckOrShuffle, rummy: rummyDeck, crash: () => table.crash, aviator: () => table.aviator, dragon_tiger: () => table.cards, color_30: () => table.lottery } }));
    await app.listen(0);
    base = `localhost:${app.getHttpServer().address().port}`;
}

function nextDeckOrShuffle() {
    if (table.nextDeck) return table.nextDeck.flatMap(cards).reverse(); // dealt from the end
    const deck = [];
    for (const suit of '♠♥♣♦') for (let rank = 2; rank <= 14; rank++) deck.push({ suit, rank, name: String(rank) });
    for (let i = 51; i > 0; i--) {
        const j = crypto.randomInt(i + 1);
        [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
}

// Two decks for Rummy. nextDeck lists the hands in dealing order, then the joker, the open card and the closed deck
function rummyDeck() {
    const deck = [];
    for (let d = 0; d < 2; d++) for (const suit of '♠♥♣♦') {
        for (const name of 'A 2 3 4 5 6 7 8 9 10 J Q K'.split(' ')) {
            const rank = { A: 1, J: 11, Q: 12, K: 13 }[name] || Number(name);
            deck.push({ id: `${d}${suit}${name}`, suit, name, rank, points: rank === 1 || rank > 9 ? 10 : rank });
        }
    }
    for (let i = deck.length - 1; i > 0; i--) {
        const j = crypto.randomInt(i + 1);
        [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const wanted = (table.nextDeck || []).flatMap(text => text.split(' ')).map(text => {
        const at = deck.findIndex(c => c.name + c.suit === text);
        assert.ok(at >= 0, `no ${text} left`);
        return deck.splice(at, 1)[0];
    });
    return [...deck, ...wanted.reverse()];
}

const connect = (game, headers) => io(`http://${base}`, { transports: ['websocket'], reconnection: false, forceNew: true, auth: { game }, extraHeaders: headers });

let n = 0;
const everyone = [];
async function player(balance = 100000, game = 'teen_patti') {
    n++;
    const { rows } = await db.query(
        "INSERT INTO users (player_id, username, contact, password_hash, balance) VALUES ($1, $2, $3, 'x', $4) RETURNING id",
        [`RC-${n}`, `player_${n}`, `p${n}@example.com`, balance]);
    const id = rows[0].id;
    await db.query("INSERT INTO ledger (user_id, amount, balance_after, reason) VALUES ($1, $2, $2, 'signup')", [id, balance]);
    const token = crypto.randomBytes(16).toString('hex');
    await db.query("INSERT INTO sessions VALUES ($1, $2, now() + interval '1 hour')", [crypto.createHash('sha256').update(token).digest('hex'), id]);
    const p = { id, name: `player_${n}`, cookie: `rc_session=${token}`, state: null, messages: [] };
    p.connect = (at = game) => new Promise((resolve, reject) => {
        p.ws = connect(at, { Cookie: p.cookie, Origin: `http://${base}` });
        p.ws.on('message', m => {
            p.messages.push(m);
            if (m.type === 'state') { p.state = m; p.stateAt = Date.now(); }
            if (m.type === 'left') p.state = null;
            if (p.onMessage) p.onMessage(m);
        });
        p.ws.on('connect', resolve);
        p.ws.on('connect_error', reject);
    });
    p.timeLeft = () => p.state.msLeft - (Date.now() - p.stateAt); // msLeft is from when the state was sent
    p.send = m => p.ws.send(m);
    p.act = action => p.send({ type: 'action', action, turn: p.state.options?.turn, cost: p.state.options?.[action] });
    p.until = async (check, ms = 5000) => {
        const end = Date.now() + ms;
        while (!(p.state && check(p.state))) {
            if (Date.now() > end) throw new Error(`${p.name} timed out: ${JSON.stringify(p.state)}`);
            await wait(5);
        }
        return p.state;
    };
    p.error = async () => {
        for (let i = 0; i < 400; i++) {
            const m = p.messages.find(x => x.type === 'error');
            if (m) { p.messages = []; return m.message; }
            await wait(5);
        }
        throw new Error('no error message');
    };
    p.balance = async () => Number((await db.query('SELECT balance FROM users WHERE id = $1', [id])).rows[0].balance);
    await p.connect();
    everyone.push(p);
    return p;
}

// Seats players one by one, so the first one listed is the first dealer
async function seat(boot, ...players) {
    for (const p of players) {
        p.send({ type: 'join', boot });
        await p.until(() => true);
    }
    for (const p of players) await p.until(s => ['betting', 'playing'].includes(s.phase));
    assert.ok(players.every(p => p.state.players.find(x => x.you).inHand), 'the hand started before everyone sat down');
}
// Like the screens, a seated player stays connected until the server confirms. Socket.IO drops what is sent right before closing
const quit = (...players) => players.forEach(p => {
    const { ws } = p;
    if (!ws.connected || !p.state) return ws.close();
    ws.on('message', m => { if (m.type === 'left') ws.close(); });
    p.send({ type: 'leave' });
});
const checkLedger = async () => {
    const { rows } = await db.query('SELECT u.id FROM users u JOIN ledger l ON l.user_id = u.id GROUP BY u.id HAVING sum(l.amount) <> u.balance');
    assert.equal(rows.length, 0, 'balances match the ledger');
};
const checkBooks = async () => {
    await checkLedger();
    const open = await db.query("SELECT h.id FROM hands h JOIN ledger l ON l.hand_id = h.id WHERE h.status <> 'open' GROUP BY h.id HAVING sum(l.amount) <> 0");
    assert.equal(open.rows.length, 0, 'every finished hand pays out exactly its pot');
};

// Creates an admin and connects an authenticator app
async function makeAdmin(username, password) {
    const post = async (path, body, cookie) => {
        const res = await fetch(`http://${base}/api/admin/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) }, body: JSON.stringify(body) });
        assert.equal(res.status, 200, path);
        return { ...await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
    };
    const { cookie } = await post('setup', { code: await openAdminSetup(true), username, password });
    const { secret } = await post('2fa/start', {}, cookie);
    const { codes } = await post('2fa/enable', { code: totp.codeAt(secret, totp.currentStep()) }, cookie);
    return { cookie, secret, codes };
}

async function tablesEmpty() {
    quit(...everyone.splice(0)); // a failed test may have left players behind
    for (let i = 0; realtime.tableCount() > 0; i++) {
        if (i > 1000) throw new Error('a table never emptied');
        await wait(5);
    }
}

async function stop() {
    await realtime.close();
    await app.close();
    await db.close();
}

module.exports = {
    start, stop, connect, tablesEmpty, makeAdmin, player, seat, quit, checkBooks, checkLedger, cards, wait, table,
    get db() { return db; }, get openAdminSetup() { return openAdminSetup; }, get base() { return base; }, get realtime() { return realtime; }
};
