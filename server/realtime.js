// WebSocket connections and finding a table
const { WebSocketServer } = require('ws');
const { createBank } = require('./bank');
const { findUser } = require('./sessions');
const { TeenPattiTable, GameError, MIN_BALANCE } = require('./teenPatti');

const BOOTS = [10, 50, 100, 500, 1000, 5000];
const MAX_MESSAGES = 30; // per connection in 5 seconds

function createRealtime(server, db, { timing, deck } = {}) {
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

    async function join(user, boot) {
        if (!BOOTS.includes(boot)) throw new GameError('Galat boot amount.');
        const balance = await bank.getBalance(user.id);
        if (balance === null) throw new GameError('Yeh account block hai.');
        if (balance < boot * MIN_BALANCE) {
            throw new GameError(`₹${boot} boot ke liye kam se kam ₹${(boot * MIN_BALANCE).toLocaleString('en-IN')} chips chahiye.`);
        }
        // No waiting from here on, so two requests cannot take two seats
        if (closing || seatedAt.has(user.id) || !clients.has(user.id)) return;
        // Fill the fullest table first, so players do not wait alone at separate tables
        let table = [...tables].filter(t => t.boot === boot && t.seats.includes(null))
            .sort((a, b) => b.players.length - a.players.length)[0];
        if (!table) {
            table = new TeenPattiTable({
                boot, bank, send, timing, deck,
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

    async function handle(user, message) {
        const table = seatedAt.get(user.id);
        if (message.type === 'join') {
            if (!table) await join(user, message.boot);
        } else if (message.type === 'leave') {
            if (table) await table.leave(user.id);
        } else if (message.type === 'action') {
            if (!table) throw new GameError('Pehle table join karein.');
            await table.act(user.id, message);
        }
    }

    wss.on('connection', (ws, user) => {
        const previous = clients.get(user.id);
        clients.set(user.id, ws);
        if (previous) previous.close(4001, 'opened elsewhere');

        const table = seatedAt.get(user.id);
        if (table) table.setOnline(user.id, true).catch(() => {});
        else send(user.id, { type: 'ready', minBoots: MIN_BALANCE });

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
                if (message && typeof message === 'object') await handle(user, message);
            } catch (err) {
                if (err instanceof SyntaxError) return;
                if (!(err instanceof GameError)) console.error('Message failed:', err);
                send(user.id, { type: 'error', message: err instanceof GameError ? err.message : 'Server mein dikkat hai. Dobara try karein.' });
            }
        });
        ws.on('close', () => {
            if (clients.get(user.id) !== ws) return; // replaced by a newer connection
            clients.delete(user.id);
            const seated = seatedAt.get(user.id);
            if (seated) seated.setOnline(user.id, false).catch(() => {});
        });
    });

    const refuse = (socket, status) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    server.on('upgrade', async (req, socket, head) => {
        socket.on('error', () => {});
        try {
            if (closing || req.url !== '/ws') return refuse(socket, '404 Not Found');
            // Browsers always send Origin: another website must not play with this player's cookie
            const origin = URL.parse(req.headers.origin);
            if (!origin || origin.host !== req.headers.host) return refuse(socket, '403 Forbidden');
            const user = await findUser(db, req.headers.cookie);
            if (!user) return refuse(socket, '401 Unauthorized');
            wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, { id: String(user.id), name: user.username }));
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
        tableCount: () => tables.size,
        // Call once before players connect
        recover: () => bank.refundOpenHands(),
        // Stops all tables and gives back the bets of unfinished hands
        async close() {
            closing = true;
            clearInterval(heartbeat);
            const running = [...tables].map(t => t.close());
            wss.clients.forEach(ws => ws.close(1001, 'server stopping'));
            await Promise.all(running);
            tables.clear();
            await bank.refundOpenHands();
            wss.clients.forEach(ws => ws.terminate());
        }
    };
}

module.exports = { createRealtime };
