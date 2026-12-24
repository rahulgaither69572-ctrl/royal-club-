// WebSocket connections and finding a table
const { WebSocketServer } = require('ws');
const { createBank } = require('./bank');
const { findUser } = require('./sessions');
const { GameError, chips } = require('./table');
const { TeenPattiTable } = require('./teenPatti');
const { RummyTable } = require('./rummy');
const { CrashGame } = require('./crash');
const { SideBets } = require('./sideBets');
const { CRASH, AVIATOR } = require('../games/crashRules');
const { DRAGON_TIGER } = require('../games/dragonTigerRules');
const { LOTTERIES } = require('../games/lotteryRules');
const { createSettings } = require('./settings');

// stakes: the boot in 3 Patti, chips per point in Rummy
const GAMES = {
    teen_patti: { Table: TeenPattiTable, stakes: [10, 50, 100, 500, 1000, 5000] },
    rummy: { Table: RummyTable, stakes: [1, 2, 5, 10] }
};
const MAX_MESSAGES = 30; // per connection in 5 seconds

function createRealtime(server, db, { timing, decks = {}, settings = createSettings(db) } = {}) {
    const bank = createBank(db);
    const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
    const clients = new Map();  // user id -> socket
    const seatedAt = new Map(); // user id -> table
    const tables = new Set();
    let closing = false;

    const send = (userId, message) => {
        const ws = clients.get(userId);
        if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
    };

    // Games with one live round for everybody (liveRounds.js)
    const live = {};
    const open = (Game, rules) => {
        const room = rules.ROOM || rules.GAME;
        live[room] = new Game({ db, bank, send, rules, timing: timing && timing[room], result: decks[room], refusal: amount => settings.refusal(rules.GAME, amount) });
    };
    [CRASH, AVIATOR].forEach(rules => open(CrashGame, rules));
    [DRAGON_TIGER, ...Object.values(LOTTERIES.rooms)].forEach(rules => open(SideBets, rules));
    const stopWatching = userId => Object.values(live).forEach(game => game.disconnect(userId));

    async function join(user, game, stake) {
        const { Table, stakes } = GAMES[game];
        if (!stakes.includes(stake)) throw new GameError('Galat amount.');
        const refusal = settings.refusal(game, stake);
        if (refusal) throw new GameError(refusal);
        const balance = await bank.getBalance(user.id);
        if (balance === null) throw new GameError('Yeh account block hai.');
        if (balance < Table.entry(stake)) throw new GameError(`Is table ke liye kam se kam ${chips(Table.entry(stake))} chips chahiye.`);
        // No waiting from here on, so two requests cannot take two seats
        if (closing || seatedAt.has(user.id) || !clients.has(user.id)) return;
        // Fill the fullest table first, so players do not wait alone at separate tables
        let table = [...tables].filter(t => t.game === game && t.stake === stake && t.seats.includes(null))
            .sort((a, b) => b.players.length - a.players.length)[0];
        if (!table) {
            table = new Table({
                stake, bank, send, timing, deck: decks[game], refusal: () => settings.refusal(game, stake),
                onLeave: id => {
                    seatedAt.delete(id);
                    // An empty table may still be finishing a hand; it stops by itself
                    if (table.players.length === 0) tables.delete(table);
                }
            });
            tables.add(table);
        }
        seatedAt.set(user.id, table);
        table.sit(user, balance);
    }

    async function handle(user, game, message) {
        if (live[game]) return live[game].handle(user, message);
        const table = seatedAt.get(user.id);
        if (message.type === 'join') {
            if (!table) await join(user, game, message.boot);
        } else if (message.type === 'leave') {
            if (table) await table.leave(user.id);
        } else if (message.type === 'action') {
            if (!table) throw new GameError('Pehle table join karein.');
            await table.act(user.id, message);
        }
    }

    wss.on('connection', async (ws, user) => {
        const previous = clients.get(user.id);
        clients.set(user.id, ws);
        if (previous) previous.close(4001, 'opened elsewhere');
        stopWatching(user.id); // the player may have opened another game

        ws.alive = true;
        ws.on('pong', () => { ws.alive = true; });
        ws.on('error', () => {}); // 'close' follows

        let count = 0;
        let windowEnd = 0;
        ws.on('message', async data => {
            if (Date.now() > windowEnd) {
                count = 0;
                windowEnd = Date.now() + 5000;
            }
            if (++count > MAX_MESSAGES) return ws.close(1008, 'too many messages');
            if (clients.get(user.id) !== ws) return;
            try {
                const message = JSON.parse(data);
                if (message && typeof message === 'object') await handle(user, ws.game, message);
            } catch (err) {
                if (err instanceof SyntaxError) return;
                if (!(err instanceof GameError)) console.error('Message failed:', err);
                send(user.id, { type: 'error', message: err instanceof GameError ? err.message : 'Server mein dikkat hai. Dobara try karein.' });
            }
        });
        ws.on('close', () => {
            if (clients.get(user.id) !== ws) return; // replaced by a newer connection
            clients.delete(user.id);
            stopWatching(user.id);
            const seated = seatedAt.get(user.id);
            if (seated) seated.setOnline(user.id, false).catch(() => {});
        });

        // Take back a seat at this game. A seat at another game is given up, and one being left just now is waited for.
        const table = seatedAt.get(user.id);
        if (table) {
            await (table.game === ws.game ? table.setOnline(user.id, true) : table.leave(user.id)).catch(() => {});
        }
        if (clients.get(user.id) !== ws || seatedAt.has(user.id)) return;
        if (live[ws.game]) live[ws.game].connect(user).catch(err => console.error('Live connection failed:', err));
        else send(user.id, { type: 'ready' });
    });

    const refuse = (socket, status) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    server.on('upgrade', async (req, socket, head) => {
        socket.on('error', () => {});
        try {
            const game = [...Object.keys(GAMES), ...Object.keys(live)].find(g => req.url === `/ws/${g}`);
            if (closing || !game) return refuse(socket, '404 Not Found');
            // Browsers always send Origin: another website must not play with this player's cookie
            const origin = URL.parse(req.headers.origin);
            if (!origin || origin.host !== req.headers.host) return refuse(socket, '403 Forbidden');
            const user = await findUser(db, req.headers.cookie);
            if (!user) return refuse(socket, '401 Unauthorized');
            wss.handleUpgrade(req, socket, head, ws => {
                ws.game = game;
                wss.emit('connection', ws, { id: String(user.id), name: user.username });
            });
        } catch (err) {
            console.error('Connection failed:', err);
            refuse(socket, '500 Internal Server Error');
        }
    });

    // Finds connections that died without saying so
    const heartbeat = setInterval(() => {
        wss.clients.forEach(ws => {
            if (!ws.alive) return ws.terminate();
            ws.alive = false;
            ws.ping();
        });
    }, 15000);

    return {
        // Tables, and live games with a round still running
        tableCount: () => tables.size + Object.values(live).filter(game => game.looping).length,
        // For the admin panel. No cards: an admin must not know more about a running hand than the players
        overview: () => ({
            online: clients.size,
            tables: [...tables].filter(t => t.players.length > 0).map(t => ({ game: t.game, stake: t.stake, phase: t.phase, players: t.players.map(p => p.name) }))
        }),
        // Disconnects a player who was blocked or whose password was reset. Their hand is folded, and open bets in live rounds are settled
        async kick(userId, reason = 'blocked') {
            const ws = clients.get(userId);
            clients.delete(userId);
            if (ws) ws.close(reason === 'blocked' ? 4003 : 4004, reason);
            const table = seatedAt.get(userId);
            if (table) await table.leave(userId).catch(err => console.error('Could not remove a player:', err));
            if (ws && live[ws.game]) await live[ws.game].leave({ id: userId }).catch(err => console.error('Could not remove a player:', err));
        },
        // Call once before players connect
        recover: () => bank.refundOpenHands(),
        // Stops all tables and gives back the bets of unfinished hands
        async close() {
            closing = true;
            clearInterval(heartbeat);
            const running = [...Object.values(live).map(game => game.close()), ...[...tables].map(t => t.close())];
            wss.clients.forEach(ws => ws.close(1001, 'server stopping'));
            await Promise.all(running);
            tables.clear();
            await bank.refundOpenHands();
            wss.clients.forEach(ws => ws.terminate());
        }
    };
}

module.exports = { createRealtime };
