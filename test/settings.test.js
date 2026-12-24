const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { GAMES, createSettings } = require('../server/settings');
const t = require('./support');

const PASSWORD = crypto.randomBytes(12).toString('hex');
let admin;
async function call(url, body, cookie = admin) {
    const res = await fetch(`http://${t.base}/api/${url}`, {
        method: body ? 'POST' : 'GET', headers: { ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) }, body: body && JSON.stringify(body)
    });
    return { ...await res.json(), code: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const set = (game, open, maxBet = GAMES[game].bets[1]) => call(`admin/games/${game}`, { open, maxBet, reason: 'test' });

test.before(async () => {
    await t.start({ start: 250, show: 200, crash: { bet: 400, end: 150, spread: 20 } });
    admin = (await t.makeAdmin('Boss', PASSWORD)).cookie;
});
test.after(() => t.stop());

test('every lobby game can be set, and only by an admin', async () => {
    const lobby = fs.readFileSync(path.join(__dirname, '../web/lib/games.ts'), 'utf8');
    const [groups, list] = lobby.split('export const GAMES');
    const names = [...list.matchAll(/ id: '([^']+)'/g)].map(m => m[1].replaceAll('-', '_'));
    const grouped = [...groups.slice(groups.indexOf('GROUPS')).matchAll(/ids: \[([^\]]+)\]/g)].flatMap(m => m[1].replace(/[' ]/g, '').replaceAll('-', '_').split(','));
    assert.deepEqual(grouped.sort(), Object.keys(GAMES).sort(), 'every game is in one group of the lobby');
    assert.deepEqual(names.sort(), Object.keys(GAMES).sort());

    const p = await t.player();
    for (const cookie of [null, p.cookie]) {
        assert.equal((await call('admin/games', null, cookie)).code, 401);
        assert.equal((await call('admin/games/mines', { open: false, maxBet: 100, reason: 'test' }, cookie)).code, 401);
    }
    t.quit(p);
    for (const body of [{ open: 1 }, { maxBet: 9 }, { maxBet: 5001 }, { maxBet: 50.5 }, { reason: '' }]) {
        assert.equal((await call('admin/games/mines', { open: true, maxBet: 100, reason: 'test', ...body })).code, 400, JSON.stringify(body));
    }
    // A free game has no bets, so only open or closed counts
    assert.equal((await call('admin/games/tappy_bird', { open: false, maxBet: 5000, reason: 'test' })).code, 200);
    const tappy = (await call('games', null, null)).games.find(g => g.game === 'tappy_bird');
    assert.deepEqual([tappy.open, tappy.maxBet, tappy.bets], [false, 0, null]);
    for (const game of ['poker', 'constructor']) assert.equal((await call(`admin/games/${game}`, { open: true, maxBet: 100, reason: 'test' })).code, 404);
});

test('a closed game and a lower limit stop new bets at once, open rounds can be finished', async () => {
    const p = await t.player();
    const bets = {
        coin_flip: ['games/coin-flip', { side: 'heads' }], limbo: ['games/limbo', { target: 200 }], dice: ['games/dice', { target: 50, over: true }],
        fortune_gems: ['games/play/fortune_gems', {}], wheelout: ['games/play/wheelout', {}], scratch: ['games/play/scratch', {}],
        gem_temple: ['games/gem-temple', { extra: false }], sky_builder: ['games/sky-builder/start', { boost: false, bonus: false }],
        chicken_road: ['games/rounds/chicken_road/start', { option: 'easy', choice: null }], tower_rush: ['games/rounds/tower_rush/start', { option: 'easy', choice: null }],
        balloon: ['games/rounds/balloon/start', { option: 0, choice: null }], mines: ['games/rounds/mines/start', { option: 1, choice: null }]
    };
    const bet = (game, amount) => call(bets[game][0], { id: crypto.randomUUID(), amount, ...bets[game][1] }, p.cookie);
    const { round } = await bet('mines', 100);
    for (const game of Object.keys(bets)) {
        const before = await p.balance();
        assert.equal((await set(game, false)).code, 200);
        assert.equal((await bet(game, 100)).code, 403, `${game} closed`);
        await set(game, true, 50);
        assert.equal((await bet(game, 100)).code, 403, `${game} limit`);
        assert.equal(await p.balance(), before);
        assert.equal((await bet(game, 50)).code, 200, `${game} within the limit`);
    }
    await set('mines', false);
    assert.equal((await call('games/rounds/mines/step', { id: round.id, steps: 0, choice: 1 }, p.cookie)).code, 200);
    const { games } = await call('games', null, null);
    assert.equal(games.find(g => g.game === 'mines').open, false);
    t.quit(p);
    await t.checkLedger();
});

test('settings are logged and survive a restart', async () => {
    await set('aviator', false);
    const again = createSettings(t.db);
    await again.load();
    assert.equal(again.get('aviator').open, false);
    assert.equal(again.get('coin_flip').maxBet, 50);
    const { rows } = await call('admin/log');
    assert.deepEqual(rows[0].detail, { game: 'Aviator', open: false, maxBet: 5000, reason: 'test' });
    assert.equal(rows[0].action, 'game');
});

test('closing a table game lets the running hand end and starts no other', async () => {
    const [a, b] = [await t.player(), await t.player()];
    await t.seat(50, a, b);
    await set('teen_patti', false);
    assert.equal(a.state.phase, 'betting', 'the hand goes on');
    const mover = [a, b].find(p => p.state.options);
    mover.act('pack');
    for (let i = 0; i < 400 && (a.state || b.state); i++) await t.wait(5);
    assert.deepEqual([a.state, b.state], [null, null], 'both were sent back to the lobby');
    a.messages = [];
    a.send({ type: 'join', boot: 50 });
    assert.match(await a.error(), /band hai/);
    await set('teen_patti', true, 50);
    a.send({ type: 'join', boot: 100 });
    assert.match(await a.error(), /₹50/);
    await t.tablesEmpty();
    await t.checkLedger();
});

test('crash takes no bets while closed', async () => {
    const p = await t.player(1000, 'crash');
    await set('crash', false);
    await p.until(s => s.phase === 'betting');
    p.messages = [];
    p.send({ type: 'bet', slot: 0, amount: 100, auto: null });
    assert.match(await p.error(), /band hai/);
    assert.equal(await p.balance(), 1000);
    t.quit(p);
});
