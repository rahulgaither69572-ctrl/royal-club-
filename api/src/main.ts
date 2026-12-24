import { openDb } from './domain';
import { createServer } from './server';

const PORT = process.env.PORT || 3000;

async function main() {
    const db = await openDb();
    const { app, realtime, openAdminSetup } = await createServer(db, {
        secureCookies: process.env.NODE_ENV === 'production', trustProxy: process.env.TRUST_PROXY, redisUrl: process.env.REDIS_URL
    });
    const refunded = await realtime.recover();
    if (refunded) console.log(`Refunded ${refunded} unfinished hand(s) from the last run.`);
    const setupCode = await openAdminSetup(process.env.ADMIN_SETUP === '1');

    try {
        await app.listen(PORT);
    } catch (err: any) {
        console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Set another PORT in .env.` : err.message);
        await db.close().catch(() => {});
        process.exit(1);
    }
    console.log(`Royal Club is running at http://localhost:${PORT} (${db.kind})`);
    if (setupCode) console.log(`Create an admin at http://localhost:${PORT}/admin/ with this one-time code: ${setupCode}`);

    let stopping = false;
    const stop = async () => {
        if (stopping) return;
        stopping = true;
        await realtime.close().catch(err => console.error('Could not refund open hands:', err.message));
        await app.close().catch(() => {});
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
