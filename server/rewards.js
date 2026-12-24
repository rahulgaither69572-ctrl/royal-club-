// Chips that are given away: one daily spin, and free chips up to a daily limit. A day starts at 00:00 UTC.
const crypto = require('crypto');
const { REWARDS } = require('../games/rewardRules');
const { ApiError } = require('./http');

const TODAY = "(now() AT TIME ZONE 'UTC')::date";

const drawSlice = () => crypto.randomInt(REWARDS.SPIN.length);

function createRewards(db, bank, settings) {
    const spinOf = async (tx, userId) => (await tx.query(`SELECT id, slice FROM daily_spins WHERE user_id = $1 AND day = ${TODAY}`, [userId])).rows[0];
    const chipsLeft = async (tx, userId) => {
        const { rows } = await tx.query(
            `SELECT coalesce(sum(amount), 0) AS taken FROM ledger WHERE user_id = $1 AND reason = 'free_chips' AND (created_at AT TIME ZONE 'UTC')::date = ${TODAY}`, [userId]);
        return Math.max(0, settings.club().chipsPerDay - Number(rows[0].taken));
    };
    // The row lock makes requests of one player happen one at a time
    const locked = (userId, fn) => db.tx(async tx => {
        const user = (await tx.query("SELECT balance FROM users WHERE id = $1 AND status = 'active' FOR UPDATE", [userId])).rows[0];
        if (!user) throw new ApiError(401, 'Pehle login karein.');
        return fn(tx, Number(user.balance));
    });

    return {
        // wheel and choices are what the dialogs show
        state: async userId => ({ open: settings.club().spin, spun: !!await spinOf(db, userId), chipsLeft: await chipsLeft(db, userId), wheel: REWARDS.SPIN, choices: REWARDS.CHIPS }),

        spin: (userId, id) => locked(userId, async (tx, balance) => {
            const earlier = await spinOf(tx, userId);
            // The same request sent again gets the same answer
            if (earlier && earlier.id !== id) throw new ApiError(409, 'Aaj ka spin ho chuka hai. Kal phir aayein.');
            if (!earlier && !settings.club().spin) throw new ApiError(403, 'Daily spin abhi band hai.');
            const slice = earlier ? earlier.slice : drawSlice();
            const prize = REWARDS.SPIN[slice];
            if (!earlier) {
                await tx.query(`INSERT INTO daily_spins (user_id, day, id, slice, prize) VALUES ($1, ${TODAY}, $2, $3, $4)`, [userId, id, slice, prize]);
                if (prize > 0) balance = await bank.move(tx, userId, prize, 'daily_spin', null, 0, id);
            }
            return { slice, prize, balance };
        }),

        chips: (userId, id, amount) => locked(userId, async (tx, balance) => {
            const seen = await tx.query('SELECT 1 FROM ledger WHERE user_id = $1 AND request_id = $2', [userId, id]);
            const left = await chipsLeft(tx, userId);
            if (seen.rows.length) return { balance, chipsLeft: left };
            if (amount > left) {
                throw new ApiError(409, left ? `Aaj sirf ₹${left.toLocaleString('en-IN')} aur le sakte hain.` : 'Aaj ke free chips le chuke hain. Kal phir aayein.');
            }
            return { balance: await bank.move(tx, userId, amount, 'free_chips', null, 0, id), chipsLeft: left - amount };
        })
    };
}

module.exports = { createRewards, drawSlice };
