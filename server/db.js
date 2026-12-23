// Database access. With DATABASE_URL set this is a PostgreSQL server; without it (local
// development only) it is PGlite, a PostgreSQL that runs inside Node and saves to .data/
const fs = require('fs');
const path = require('path');

const SCHEMA = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
const LOCAL_DIR = path.join(__dirname, '..', '.data', 'pg');

async function openPostgres(url) {
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: url, max: 10 });
    pool.on('error', err => console.error('Idle database connection failed:', err.message));
    return {
        kind: 'PostgreSQL',
        query: (sql, params) => pool.query(sql, params),
        exec: sql => pool.query(sql),
        close: () => pool.end(),
        async tx(fn) {
            const client = await pool.connect();
            let broken;
            try {
                await client.query('BEGIN');
                const result = await fn(client);
                await client.query('COMMIT');
                return result;
            } catch (err) {
                await client.query('ROLLBACK').catch(e => { broken = e; });
                throw err;
            } finally {
                client.release(broken);
            }
        }
    };
}

async function openLocal(dir) {
    const { PGlite } = require('@electric-sql/pglite');
    if (dir) fs.mkdirSync(dir, { recursive: true });
    const lite = await PGlite.create(dir);
    return {
        kind: dir ? 'local database in .data/pg' : 'in-memory database',
        query: (sql, params) => lite.query(sql, params),
        exec: sql => lite.exec(sql),
        close: () => lite.close(),
        tx: fn => lite.transaction(fn)
    };
}

async function openDb({ url = process.env.DATABASE_URL, memory = false } = {}) {
    if (!memory && !url && process.env.NODE_ENV === 'production') {
        throw new Error('DATABASE_URL must be set in production.');
    }
    const db = memory ? await openLocal() : url ? await openPostgres(url) : await openLocal(LOCAL_DIR);
    await db.exec(SCHEMA);
    return db;
}

module.exports = { openDb };
