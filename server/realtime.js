// Which player is connected to which game, and finding a table. The Socket.IO part is api/src/realtime/realtime.module.ts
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

function createRealtime(db, { timing, decks = {}, settings = createSettings(db) } = {}) {
    const bank = createBank(db);
    const clients = new Map();  // user id -> connection
    const seatedAt = new Map(); // user id -> table
    const tables = new Set();
    let closing = false;

    const send = (userId, message) => {
        const connection = clients.get(userId);
        if (connection) connection.send(message);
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

    return {
        hasGame: game => Object.hasOwn(GAMES, game) || Object.hasOwn(live, game),
        // A connection is { game, send(message), close(reason) }. A player has one: a new one replaces the old
        async connect(user, connection) {
            if (closing) return connection.close('stopping');
            const previous = clients.get(user.id);
            clients.set(user.id, connection);
            if (previous) previous.close('elsewhere');
            stopWatching(user.id); // the player may have opened another game

            // Take back a seat at this game. A seat at another game is given up, and one being left just now is waited for.
            const { game } = connection;
            const table = seatedAt.get(user.id);
            if (table) {
                await (table.game === game ? table.setOnline(user.id, true) : table.leave(user.id)).catch(() => {});
            }
            if (clients.get(user.id) !== connection || seatedAt.has(user.id)) return;
            if (live[game]) await live[game].connect(user);
            else send(user.id, { type: 'ready' });
        },
        async message(user, connection, message) {
            if (Date.now() > (connection.windowEnd || 0)) {
                connection.count = 0;
                connection.windowEnd = Date.now() + 5000;
            }
            if (++connection.count > MAX_MESSAGES) return connection.close('too many messages');
            if (clients.get(user.id) !== connection || !message || typeof message !== 'object') return;
            try {
                await handle(user, connection.game, message);
            } catch (err) {
                if (!(err instanceof GameError)) console.error('Message failed:', err);
                send(user.id, { type: 'error', message: err instanceof GameError ? err.message : 'Server mein dikkat hai. Dobara try karein.' });
            }
        },
        disconnect(user, connection) {
            if (clients.get(user.id) !== connection) return; // replaced by a newer connection
            clients.delete(user.id);
            stopWatching(user.id);
            const seated = seatedAt.get(user.id);
            if (seated) seated.setOnline(user.id, false).catch(() => {});
        },
        // Tables, and live games with a round still running
        tableCount: () => tables.size + Object.values(live).filter(game => game.looping).length,
        // For the admin panel. No cards: an admin must not know more about a running hand than the players
        overview: () => ({
            online: clients.size,
            tables: [...tables].filter(t => t.players.length > 0).map(t => ({ game: t.game, stake: t.stake, phase: t.phase, players: t.players.map(p => p.name) }))
        }),
        // Disconnects a player who was blocked or whose password was reset. Their hand is folded, and open bets in live rounds are settled
        async kick(userId, reason = 'blocked') {
            const connection = clients.get(userId);
            clients.delete(userId);
            if (connection) connection.close(reason);
            const table = seatedAt.get(userId);
            if (table) await table.leave(userId).catch(err => console.error('Could not remove a player:', err));
            if (connection && live[connection.game]) await live[connection.game].leave({ id: userId }).catch(err => console.error('Could not remove a player:', err));
        },
        // Call once before players connect
        recover: () => bank.refundOpenHands(),
        // Stops all tables and gives back the bets of unfinished hands
        async close() {
            closing = true;
            const running = [...Object.values(live).map(game => game.close()), ...[...tables].map(t => t.close())];
            const connections = [...clients.values()];
            await Promise.all(running);
            tables.clear();
            await bank.refundOpenHands();
            connections.forEach(connection => connection.close('stopping'));
        }
    };
}

module.exports = { createRealtime };
