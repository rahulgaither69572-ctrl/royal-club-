const { openDb } = require('./db');
const { createApp } = require('./app');

const PORT = process.env.PORT || 3000;

async function main() {
    const db = await openDb();
    const server = createApp(db).listen(PORT, err => {
        if (err) {
            console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Set another PORT in .env.` : err.message);
            return db.close().finally(() => process.exit(1));
        }
        console.log(`Royal Club is running at http://localhost:${PORT} (${db.kind})`);
    });
    const stop = () => {
        server.close(() => db.close().finally(() => process.exit(0)));
        server.closeAllConnections();
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
}

main().catch(err => {
    console.error('Could not start:', err.message);
    process.exit(1);
});
