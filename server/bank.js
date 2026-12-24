// Moves chips between players and hands. Every move is one transaction and one ledger row.

// Rounds of these games are kept in the database, not in memory, so a restart does not end them
const RESUMABLE = ['sky_builder', 'mines', 'chicken_road', 'tower_rush', 'balloon'];

function createBank(db) {
    // Adds (or takes, when negative) chips. Returns the new balance, or null if the player cannot pay.
    async function move(tx, userId, amount, reason, handId, minBalance = 0, requestId = null) {
        const { rows } = await tx.query(
            `UPDATE users SET balance = balance + $2, total_wins = total_wins + $3
             WHERE id = $1 AND balance + $2 >= 0 AND balance >= $4 AND (status = 'active' OR $2 > 0) RETURNING balance`,
            [userId, amount, reason.endsWith('_win') ? amount : 0, minBalance]);
        if (!rows[0]) return null;
        await tx.query('INSERT INTO ledger (user_id, amount, balance_after, reason, hand_id, request_id) VALUES ($1, $2, $3, $4, $5, $6)',
            [userId, amount, rows[0].balance, reason, handId, requestId]);
        return Number(rows[0].balance);
    }

    const stakes = async (tx, handId) => (await tx.query(
        'SELECT user_id, -sum(amount) AS staked FROM ledger WHERE hand_id = $1 GROUP BY user_id ORDER BY user_id', [handId])).rows;

    // Stores the state of a round, and pays when it is over
    async function saveRound(tx, id, game, userId, balance, { over, ...detail }) {
        await tx.query("UPDATE hands SET detail = $2, status = $3, ended_at = CASE WHEN $3 = 'done' THEN now() END WHERE id = $1",
            [id, JSON.stringify(detail), over ? 'done' : 'open']);
        if (over && detail.payout > 0) balance = await move(tx, userId, detail.payout, `${game}_win`, id);
        return { id, detail, status: over ? 'done' : 'open', balance };
    }

    return {
        move,

        async getBalance(userId) {
            const { rows } = await db.query("SELECT balance FROM users WHERE id = $1 AND status = 'active'", [userId]);
            return rows[0] ? Number(rows[0].balance) : null;
        },

        // Takes the ante from everyone who can afford the table. With fewer than two such players nothing is taken.
        async openHand(handId, game, ante, minBalance, userIds) {
            const balances = new Map();
            const rejected = [];
            const tooFew = new Error('too few players');
            try {
                await db.tx(async tx => {
                    await tx.query('INSERT INTO hands (id, game, boot) VALUES ($1, $2, $3)', [handId, game, ante]);
                    // Always lock players in the same order, so two tables cannot block each other
                    for (const id of [...userIds].sort((a, b) => Number(a) - Number(b))) {
                        const balance = await move(tx, id, -ante, `${game}_boot`, handId, minBalance);
                        if (balance === null) rejected.push(id);
                        else balances.set(id, balance);
                    }
                    if (balances.size < 2) throw tooFew;
                });
            } catch (err) {
                if (err !== tooFew) throw err;
                return { started: false, balances, rejected };
            }
            return { started: true, balances, rejected };
        },

        bet: (handId, game, userId, amount) => db.tx(tx => move(tx, userId, -amount, `${game}_bet`, handId)),

        // Pays one player during a round. kind is 'win' or 'return'. A repeated requestId is paid only once.
        pay: (handId, game, userId, amount, kind, requestId) => db.tx(async tx => {
            const { rows } = await tx.query('SELECT balance FROM users WHERE id = $1 FOR UPDATE', [userId]);
            const seen = await tx.query('SELECT 1 FROM ledger WHERE user_id = $1 AND request_id = $2', [userId, requestId]);
            return seen.rows.length ? Number(rows[0].balance) : move(tx, userId, amount, `${game}_${kind}`, handId, 0, requestId);
        }),

        // Gives a player part of their own stake back while the hand goes on
        giveBack: (handId, game, userId, amount) => db.tx(tx => move(tx, userId, amount, `${game}_return`, handId)),

        // Closes a hand. split(stakes) gets what the ledger says each player still has in the hand (id -> chips) and
        // returns [{ id, won, returned }]: winnings, and the player's own chips. Everything must be paid out.
        // Safe to call again after a lost connection. Returns id -> { won, balance }.
        settle: (handId, game, detail, split) => db.tx(async tx => {
            const closed = await tx.query(
                "UPDATE hands SET status = 'done', ended_at = now(), detail = $2 WHERE id = $1 AND status = 'open' RETURNING id",
                [handId, JSON.stringify(detail)]);
            const result = new Map();
            if (!closed.rows.length) {
                const { rows } = await tx.query('SELECT user_id, amount, balance_after, reason FROM ledger WHERE hand_id = $1 ORDER BY id', [handId]);
                rows.forEach(r => result.set(String(r.user_id), {
                    won: r.reason === `${game}_win` ? Number(r.amount) : result.get(String(r.user_id))?.won || 0,
                    balance: Number(r.balance_after)
                }));
                return result;
            }
            const held = new Map((await stakes(tx, handId)).map(r => [String(r.user_id), Number(r.staked)]));
            const payouts = split(held);
            const sum = list => list.reduce((a, b) => a + b, 0);
            const paid = sum(payouts.map(p => (p.won || 0) + (p.returned || 0)));
            if (paid !== sum([...held.values()]) || payouts.some(p => p.won < 0 || p.returned < 0)) {
                throw new Error(`payout of ${paid} does not match the stakes`);
            }
            for (const { id, won = 0, returned = 0 } of payouts.sort((a, b) => Number(a.id) - Number(b.id))) {
                let balance;
                if (returned) balance = await move(tx, id, returned, `${game}_return`, handId);
                if (won) balance = await move(tx, id, won, `${game}_win`, handId);
                if (balance !== undefined) result.set(id, { won, balance });
            }
            return result;
        }),

        // A game that is over in one step: takes the bet and pays in the same transaction.
        // play(tx) decides the result and returns { payout, ... }, which is stored in `hands`.
        // Asking again with the same id returns the first result. Returns { detail, balance }, or null if the player cannot pay.
        playInstant: (id, game, userId, amount, play) => db.tx(async tx => {
            // The row lock makes bets of one player happen one at a time
            const user = (await tx.query("SELECT balance FROM users WHERE id = $1 AND status = 'active' FOR UPDATE", [userId])).rows[0];
            if (!user) return null;
            const earlier = (await tx.query('SELECT game, detail FROM hands WHERE id = $1', [id])).rows[0];
            if (earlier) {
                const same = earlier.game === game && earlier.detail && earlier.detail.player === String(userId);
                return same ? { detail: earlier.detail, balance: Number(user.balance) } : null;
            }
            if (Number(user.balance) < amount) return null;
            const stored = { ...await play(tx), player: String(userId) };
            await tx.query("INSERT INTO hands (id, game, boot, status, detail, ended_at) VALUES ($1, $2, $3, 'done', $4, now())",
                [id, game, amount, JSON.stringify(stored)]);
            let balance = await move(tx, userId, -amount, `${game}_bet`, id);
            if (stored.payout > 0) balance = await move(tx, userId, stored.payout, `${game}_win`, id);
            return { detail: stored, balance };
        }),

        // A game of several steps, one round per player at a time. play(tx) and step(tx, detail) return the new detail,
        // with over: true and a payout when the round has ended. Both return { id, detail, status, balance }.
        // startRound returns the open round if there is one, and null if the player cannot pay.
        startRound: (id, game, userId, cost, play) => db.tx(async tx => {
            const user = (await tx.query("SELECT balance FROM users WHERE id = $1 AND status = 'active' FOR UPDATE", [userId])).rows[0];
            if (!user) return null;
            const earlier = (await tx.query(
                "SELECT * FROM hands WHERE (id = $1 OR status = 'open') AND game = $2 AND detail->>'player' = $3 ORDER BY status = 'open' DESC LIMIT 1", [id, game, String(userId)])).rows[0];
            if (earlier) return { ...earlier, balance: Number(user.balance) };
            if (Number(user.balance) < cost) return null;
            const detail = { ...await play(tx), player: String(userId) };
            await tx.query('INSERT INTO hands (id, game, boot) VALUES ($1, $2, $3)', [id, game, cost]);
            return saveRound(tx, id, game, userId, await move(tx, userId, -cost, `${game}_bet`, id), detail);
        }),

        // Returns null if the player has no such round. A finished round is returned as it is.
        continueRound: (id, game, userId, step) => db.tx(async tx => {
            const user = (await tx.query("SELECT balance FROM users WHERE id = $1 AND status = 'active' FOR UPDATE", [userId])).rows[0];
            const hand = user && (await tx.query("SELECT * FROM hands WHERE id = $1 AND game = $2 AND detail->>'player' = $3", [id, game, String(userId)])).rows[0];
            if (!hand) return null;
            const balance = Number(user.balance);
            return hand.status === 'open' ? saveRound(tx, id, game, userId, balance, await step(tx, hand.detail)) : { ...hand, balance };
        }),

        // Gives back the bets of hands that never finished
        async refundOpenHands() {
            const { rows } = await db.query("SELECT id, game FROM hands WHERE status = 'open' AND NOT (game = ANY($1))", [RESUMABLE]);
            for (const hand of rows) {
                await db.tx(async tx => {
                    const closed = await tx.query(
                        "UPDATE hands SET status = 'refunded', ended_at = now() WHERE id = $1 AND status = 'open' RETURNING id", [hand.id]);
                    if (!closed.rows.length) return;
                    for (const r of await stakes(tx, hand.id)) if (Number(r.staked) > 0) await move(tx, r.user_id, Number(r.staked), `${hand.game}_refund`, hand.id);
                });
            }
            return rows.length;
        }
    };
}

module.exports = { createBank };
