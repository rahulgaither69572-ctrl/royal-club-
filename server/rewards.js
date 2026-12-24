// Chips that are given away: one daily spin, and free chips up to a daily limit. A day starts at 00:00 UTC.
const crypto = require('crypto');
const { REWARDS } = require('../games/rewardRules');
const { ApiError, isUuid } = require('./http');

const TODAY = "(now() AT TIME ZONE 'UTC')::date";

const drawSlice = () => crypto.randomInt(REWARDS.SPIN.length);

function addRewards(api, db, bank, requireUser) {
    const spinOf = async (tx, userId) => (await tx.query(`SELECT id, slice FROM daily_spins WHERE user_id = $1 AND day = ${TODAY}`, [userId])).rows[0];
    const chipsLeft = async (tx, userId) => {
        const { rows } = await tx.query(
            `SELECT coalesce(sum(amount), 0) AS taken FROM ledger WHERE user_id = $1 AND reason = 'free_chips' AND (created_at AT TIME ZONE 'UTC')::date = ${TODAY}`, [userId]);
        return Math.max(0, REWARDS.CHIPS_PER_DAY - Number(rows[0].taken));
    };
    // The row lock makes requests of one player happen one at a time
    const locked = (userId, fn) => db.tx(async tx => {
        const user = (await tx.query("SELECT balance FROM users WHERE id = $1 AND status = 'active' FOR UPDATE", [userId])).rows[0];
        if (!user) throw new ApiError(401, 'Pehle login karein.');
        return fn(tx, Number(user.balance));
    });

    api.get('/rewards', requireUser, async (req, res) => {
        res.json({ spun: !!await spinOf(db, req.user.id), chipsLeft: await chipsLeft(db, req.user.id) });
    });

    api.post('/rewards/spin', requireUser, async (req, res) => {
        const { id } = req.body || {};
        if (!isUuid(id)) throw new ApiError(400, 'Galat request.');
        res.json(await locked(req.user.id, async (tx, balance) => {
            const earlier = await spinOf(tx, req.user.id);
            // The same request sent again gets the same answer
            if (earlier && earlier.id !== id) throw new ApiError(409, 'Aaj ka spin ho chuka hai. Kal phir aayein.');
            const slice = earlier ? earlier.slice : drawSlice();
            const prize = REWARDS.SPIN[slice];
            if (!earlier) {
                await tx.query(`INSERT INTO daily_spins (user_id, day, id, slice, prize) VALUES ($1, ${TODAY}, $2, $3, $4)`, [req.user.id, id, slice, prize]);
                if (prize > 0) balance = await bank.move(tx, req.user.id, prize, 'daily_spin', null, 0, id);
            }
            return { slice, prize, balance };
        }));
    });

    api.post('/rewards/chips', requireUser, async (req, res) => {
        const { id, amount } = req.body || {};
        if (!isUuid(id) || !REWARDS.CHIPS.includes(amount)) throw new ApiError(400, 'Galat request.');
        res.json(await locked(req.user.id, async (tx, balance) => {
            const seen = await tx.query('SELECT 1 FROM ledger WHERE user_id = $1 AND request_id = $2', [req.user.id, id]);
            const left = await chipsLeft(tx, req.user.id);
            if (seen.rows.length) return { balance, chipsLeft: left };
            if (amount > left) {
                throw new ApiError(409, left ? `Aaj sirf ₹${left.toLocaleString('en-IN')} aur le sakte hain.` : 'Aaj ke free chips le chuke hain. Kal phir aayein.');
            }
            return { balance: await bank.move(tx, req.user.id, amount, 'free_chips', null, 0, id), chipsLeft: left - amount };
        }));
    });
}

module.exports = { addRewards, drawSlice };
