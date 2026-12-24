const test = require('node:test');
const assert = require('node:assert/strict');
const { MIN_BALANCE } = require('../server/teenPatti');
const t = require('./support');
const { player, quit, checkBooks, wait } = t;

test.before(() => t.start({ start: 20, turn: 1000, side: 150, show: 20 }));
test.after(() => t.stop());

test('many random hands: chips are never created or lost, and nobody runs out mid-hand', async () => {
    const { db } = t;
    const players = [];
    for (let i = 0; i < 9; i++) players.push(await player(100000));
    const total = async () => (await db.query('SELECT sum(balance) AS s FROM users WHERE id = ANY($1)', [players.map(p => p.id)])).rows[0].s;
    const before = Number(await total());
    const problems = [];
    for (const p of players) {
        p.onMessage = m => {
            if (m.type === 'state') p.sideOffered = !!m.options?.side;
            // The player next to them can leave while the request is on its way. The state before the refusal then no longer offers it
            const late = m.type === 'error' && /side show nahi maang/.test(m.message) && !p.sideOffered;
            if (m.type === 'error' && !late && !/badal|baari|hand mein nahi|khatam ho gaya|Pehle table join/.test(m.message)) problems.push(m.message);
            if (m.type === 'left' && Math.random() < 0.5) p.send({ type: 'join', boot: 100 });
            if (m.type === 'state' && m.side && m.side.forYou && Math.random() < 0.8) {
                p.send({ type: 'action', action: Math.random() < 0.7 ? 'accept' : 'decline', turn: m.side.turn });
            }
            if (m.type !== 'state' || !m.options) return;
            const r = Math.random();
            if (m.canSee && r < 0.5) return p.send({ type: 'action', action: 'see' });
            const turn = `${m.handId}:${m.options.turn}:${m.options.chaal}`;
            if (p.played === turn) return; // the same turn is sent again whenever something else changes
            p.played = turn;
            p.act(m.options.side && Math.random() < 0.8 ? 'side' : r < 0.6 && m.options.raise ? 'raise' : r < 0.9 ? 'chaal' : m.options.show ? 'show' : r < 0.95 ? 'pack' : 'chaal');
            if (Math.random() < 0.01) p.send({ type: 'leave' });
        };
        p.send({ type: 'join', boot: 100 });
    }
    await wait(8000);
    players.forEach(p => { p.onMessage = null; });
    quit(...players);
    await wait(2500);
    assert.deepEqual(problems, []);
    const hands = Number((await db.query("SELECT count(*) AS c FROM hands WHERE status = 'done' AND boot = 100")).rows[0].c);
    assert.ok(hands > 10, `only ${hands} hands were played`);
    // The entry limit is only fair if it covers the most a player can put into one hand
    const most = Number((await db.query("SELECT max((p->>'staked')::int) AS m FROM hands, jsonb_array_elements(detail->'players') p")).rows[0].m);
    assert.ok(most <= 100 * MIN_BALANCE, `a player put in ${most}`);
    console.log(`${hands} hands, most put in by one player: ${most / 100} boots`);
    const sides = await db.query("SELECT m->>'move' AS move, count(*) AS c FROM hands, jsonb_array_elements(detail->'moves') m WHERE m->>'move' LIKE 'side%' GROUP BY 1");
    console.log(sides.rows.map(r => `${r.move}: ${r.c}`).join(', '));
    assert.ok(sides.rows.some(r => r.move === 'side'), 'side shows were played too');
    assert.equal((await db.query("SELECT 1 FROM hands WHERE status = 'open'")).rows.length, 0);
    assert.equal(Number(await total()), before);
    await checkBooks();
});
