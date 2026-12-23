const http = require('http');
const { openDb } = require('./db');
const { createApp } = require('./app');
const { createRealtime } = require('./realtime');

const PORT = process.env.PORT || 3000;

async function main() {
    const db = await openDb();
    const server = http.createServer(createApp(db));
    const realtime = createRealtime(server, db);
    const refunded = await realtime.recover();
    if (refunded) console.log(`Refunded ${refunded} unfinished hand(s) from the last run.`);

    server.on('error', err => {
        console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Set another PORT in .env.` : err.message);
        db.close().finally(() => process.exit(1));
    });
    server.listen(PORT, () => console.log(`Royal Club is running at http://localhost:${PORT} (${db.kind})`));

    let stopping = false;
    const stop = async () => {
        if (stopping) return;
        stopping = true;
        server.close();
        await realtime.close().catch(err => console.error('Could not refund open hands:', err.message));
        server.closeAllConnections();
        await db.close().catch(() => {});
        process.exit(0);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
}

main().catch(err => {
    console.error('Could not start:', err.message);
    process.exit(1);
});
