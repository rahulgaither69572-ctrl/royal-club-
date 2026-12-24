// Provably fair rounds. The hash of a server seed is shown before the seed is used and the seed itself afterwards,
// so a player can recompute every round. All functions need a transaction that has locked the player's row.
const crypto = require('crypto');

const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');
const newSeed = bytes => crypto.randomBytes(bytes).toString('hex');
const isValidClientSeed = seed => typeof seed === 'string' && /^[\w-]{1,64}$/.test(seed);

const addSeed = (tx, userId, status, clientSeed = null) => tx.query(
    'INSERT INTO fair_seeds (user_id, server_seed, client_seed, status) VALUES ($1, $2, $3, $4)', [userId, newSeed(32), clientSeed, status]);

async function ensureSeeds(tx, userId) {
    const { rows } = await tx.query("SELECT 1 FROM fair_seeds WHERE user_id = $1 AND status = 'active'", [userId]);
    if (rows.length) return;
    await addSeed(tx, userId, 'active', newSeed(8));
    await addSeed(tx, userId, 'next');
}

// Uses up one round number. decide(serverSeed, clientSeed, nonce) returns the result, which is stored with the round
async function playRound(tx, userId, decide) {
    await ensureSeeds(tx, userId);
    const seed = (await tx.query("UPDATE fair_seeds SET nonce = nonce + 1 WHERE user_id = $1 AND status = 'active' RETURNING *", [userId])).rows[0];
    return { seed: String(seed.id), nonce: seed.nonce, ...decide(seed.server_seed, seed.client_seed, seed.nonce) };
}

// What the next round of the player would be. Show only the part that is public before the bet
async function peek(tx, userId, look) {
    await ensureSeeds(tx, userId);
    const seed = (await tx.query("SELECT * FROM fair_seeds WHERE user_id = $1 AND status = 'active'", [userId])).rows[0];
    return look(seed.server_seed, seed.client_seed, seed.nonce + 1);
}

// Reveals the active server seed. The announced next one takes over, together with the player's own seed
// While a round is open nothing is changed, because its seed also decides the steps still to come. Returns that round's game
async function rotate(tx, userId, clientSeed) {
    await ensureSeeds(tx, userId);
    const open = await tx.query(
        `SELECT h.game FROM hands h JOIN fair_seeds s ON h.detail->>'seed' = s.id::text WHERE h.status = 'open' AND s.user_id = $1 AND s.status = 'active'`, [userId]);
    if (open.rows.length) return open.rows[0].game;
    await tx.query("UPDATE fair_seeds SET status = 'revealed' WHERE user_id = $1 AND status = 'active'", [userId]);
    await tx.query("UPDATE fair_seeds SET status = 'active', client_seed = $2 WHERE user_id = $1 AND status = 'next'", [userId, clientSeed]);
    await addSeed(tx, userId, 'next');
    return null;
}

// What the player may know: hashes of unused and active seeds, and the last revealed seed with its latest rounds of one game
async function describe(tx, userId, game) {
    await ensureSeeds(tx, userId);
    const { rows } = await tx.query('SELECT * FROM fair_seeds WHERE user_id = $1 ORDER BY id DESC LIMIT 3', [userId]);
    const find = status => rows.find(r => r.status === status);
    const [active, next, old] = [find('active'), find('next'), find('revealed')];
    let previous = null;
    if (old) {
        const rounds = await tx.query(
            `SELECT detail FROM hands WHERE game = $2 AND detail->>'seed' = $1 ORDER BY (detail->>'nonce')::int DESC LIMIT 20`, [String(old.id), game]);
        previous = {
            serverSeed: old.server_seed, serverHash: sha256(old.server_seed), clientSeed: old.client_seed, played: old.nonce,
            rounds: rounds.rows.map(({ detail: { seed, player, ...round } }) => round)
        };
    }
    return {
        serverHash: sha256(active.server_seed), clientSeed: active.client_seed, played: active.nonce,
        nextServerHash: sha256(next.server_seed), previous
    };
}

module.exports = { sha256, playRound, peek, rotate, describe, isValidClientSeed };
