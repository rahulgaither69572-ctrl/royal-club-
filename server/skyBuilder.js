// Sky Builder rounds. A round takes several requests, so it is kept in `hands` and survives a lost connection or a
// server restart. The player can come back to it at any time.
const { SKY_BUILDER: SKY } = require('../games/skyBuilderRules');
const fairness = require('./fairness');

const GAME = 'sky_builder';

function createSkyBuilder(db, bank) {
    // What the player may see of a round
    const view = ({ id, detail: { seed, player, ...round }, status, balance }) => ({ round: { id, ...round, open: status === 'open' }, balance });
    const settle = round => (round.total === 0 ? { ...round, payout: 0, over: true }
        : round.total >= SKY.MAX ? { ...round, payout: SKY.payout(round.amount, round.total), over: true } : round);

    async function buildFloor(tx, round) {
        const { rows } = await tx.query('SELECT server_seed, client_seed FROM fair_seeds WHERE id = $1', [round.seed]);
        return settle(SKY.build(round, rows[0].server_seed, rows[0].client_seed, fairness.sha256));
    }

    return {
        // Takes the bet and builds the first floor. With a round still open, returns that one instead.
        async start(userId, { id, amount, boost, bonus }) {
            const played = await bank.startRound(id, GAME, userId, SKY.cost(amount, bonus), async tx => {
                const seed = await fairness.playRound(tx, userId, () => ({}));
                return buildFloor(tx, { ...seed, amount, boost, bonus, cost: SKY.cost(amount, bonus), floors: [], total: SKY.UNIT });
            });
            return played && view(played);
        },
        // floor is how many floors the player sees; if there are more already, this is a repeated request
        async build(userId, id, floors) {
            const played = await bank.continueRound(id, GAME, userId, (tx, round) => (round.floors.length === floors ? buildFloor(tx, round) : round));
            return played && view(played);
        },
        async cashOut(userId, id) {
            const played = await bank.continueRound(id, GAME, userId, (tx, round) => ({ ...round, payout: SKY.payout(round.amount, round.total), over: true }));
            return played && view(played);
        },
        // The player's open round, and finished rounds of real players
        async overview(userId) {
            const open = (await db.query(`SELECT id, status, detail FROM hands WHERE game = '${GAME}' AND status = 'open' AND detail->>'player' = $1`, [String(userId)])).rows[0];
            const finished = (where, order, params = []) => db.query(
                `SELECT h.ended_at, h.detail, u.username FROM hands h JOIN users u ON u.id = (h.detail->>'player')::bigint
                 WHERE h.game = '${GAME}' AND h.status = 'done' AND ${where} ORDER BY ${order} LIMIT 12`, params);
            const lists = await Promise.all([
                finished('true', 'h.ended_at DESC'),
                finished("h.detail->>'player' = $1", 'h.ended_at DESC', [String(userId)]),
                finished("h.ended_at > now() - interval '1 day' AND (h.detail->>'payout')::bigint > 0", "(h.detail->>'payout')::bigint DESC")
            ]);
            const [players, mine, top] = lists.map(({ rows }) => rows.map(r => ({
                name: `${[...r.username].slice(0, 2).join('')}***${[...r.username].at(-1)}`, cost: r.detail.cost, payout: r.detail.payout, at: r.ended_at
            })));
            return { round: open ? view(open).round : null, players, mine, top };
        }
    };
}

module.exports = { createSkyBuilder };
