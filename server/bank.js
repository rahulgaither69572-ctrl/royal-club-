// Moves chips between players and hands. Every move is one transaction and one ledger row.

function createBank(db) {
    // Adds (or takes, when negative) chips. Returns the new balance, or null if the player cannot pay.
    async function move(tx, userId, amount, reason, handId, minBalance = 0) {
        const { rows } = await tx.query(
            `UPDATE users SET balance = balance + $2, total_wins = total_wins + $3
             WHERE id = $1 AND balance + $2 >= 0 AND balance >= $4 AND (status = 'active' OR $2 > 0) RETURNING balance`,
            [userId, amount, reason.endsWith('_win') ? amount : 0, minBalance]);
        if (!rows[0]) return null;
        await tx.query('INSERT INTO ledger (user_id, amount, balance_after, reason, hand_id) VALUES ($1, $2, $3, $4, $5)',
            [userId, amount, rows[0].balance, reason, handId]);
        return Number(rows[0].balance);
    }

    const stakes = async (tx, handId) => (await tx.query(
        'SELECT user_id, -sum(amount) AS staked FROM ledger WHERE hand_id = $1 GROUP BY user_id ORDER BY user_id', [handId])).rows;

    return {
        async getBalance(userId) {
            const { rows } = await db.query("SELECT balance FROM users WHERE id = $1 AND status = 'active'", [userId]);
            return rows[0] ? Number(rows[0].balance) : null;
        },

        // Takes the boot from everyone who can afford the table. With fewer than two such players nothing is taken.
        async openHand(handId, game, boot, minBalance, userIds) {
            const balances = new Map();
            const rejected = [];
            const tooFew = new Error('too few players');
            try {
                await db.tx(async tx => {
                    await tx.query('INSERT INTO hands (id, game, boot) VALUES ($1, $2, $3)', [handId, game, boot]);
                    // Always lock players in the same order, so two tables cannot block each other
                    for (const id of [...userIds].sort((a, b) => Number(a) - Number(b))) {
                        const balance = await move(tx, id, -boot, `${game}_boot`, handId, minBalance);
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

        // Pays out exactly what the ledger says was put in. Safe to call again after a lost connection.
        settle: (handId, game, winnerIds, detail) => db.tx(async tx => {
            const closed = await tx.query(
                "UPDATE hands SET status = 'done', ended_at = now(), detail = $2 WHERE id = $1 AND status = 'open' RETURNING id",
                [handId, JSON.stringify(detail)]);
            const result = new Map();
            if (!closed.rows.length) {
                const paid = await tx.query(
                    'SELECT user_id, amount, balance_after FROM ledger WHERE hand_id = $1 AND reason = $2', [handId, `${game}_win`]);
                paid.rows.forEach(r => result.set(String(r.user_id), { won: Number(r.amount), balance: Number(r.balance_after) }));
                return result;
            }
            const pot = (await stakes(tx, handId)).reduce((sum, r) => sum + Number(r.staked), 0);
            const share = Math.floor(pot / winnerIds.length);
            // Odd chips go to the first winner
            const won = new Map(winnerIds.map((id, i) => [id, share + (i === 0 ? pot - share * winnerIds.length : 0)]));
            for (const id of [...winnerIds].sort((a, b) => Number(a) - Number(b))) {
                result.set(String(id), { won: won.get(id), balance: await move(tx, id, won.get(id), `${game}_win`, handId) });
            }
            return result;
        }),

        // Gives back the bets of hands that never finished
        async refundOpenHands() {
            const { rows } = await db.query("SELECT id, game FROM hands WHERE status = 'open'");
            for (const hand of rows) {
                await db.tx(async tx => {
                    const closed = await tx.query(
                        "UPDATE hands SET status = 'refunded', ended_at = now() WHERE id = $1 AND status = 'open' RETURNING id", [hand.id]);
                    if (!closed.rows.length) return;
                    for (const r of await stakes(tx, hand.id)) await move(tx, r.user_id, Number(r.staked), `${hand.game}_refund`, hand.id);
                });
            }
            return rows.length;
        }
    };
}

module.exports = { createBank };
