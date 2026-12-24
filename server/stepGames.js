// Runs Mines, Chicken Road, Tower Rush and Balloon Mania. As in Sky Builder, a round is kept in `hands` and can be
// continued later. What is hidden is worked out from the seeds at every step and stored only when the round is over.
const { STEP_GAMES: STEP } = require('../games/stepRules');
const fairness = require('./fairness');

function createStepGames(db, bank) {
    const view = ({ id, detail: { seed, player, ...round }, status, balance }) => ({ round: { id, ...round, open: status === 'open' }, balance });

    async function play(tx, game, round, picks, cashOut = false) {
        const { rows } = await tx.query('SELECT server_seed, client_seed FROM fair_seeds WHERE id = $1', [round.seed]);
        const seeds = { serverSeed: rows[0].server_seed, clientSeed: rows[0].client_seed, nonce: round.nonce };
        const { lost, multiplier, finished, layout } = STEP.play(game, seeds, round.option, picks, fairness.sha256);
        const next = { ...round, picks, lost, multiplier };
        if (!finished && !cashOut) return next;
        return { ...next, layout, payout: STEP.payout(round.amount, multiplier), over: true };
    }

    return {
        // choice: the first step, or null to only place the bet. With a round still open, returns that one instead
        async start(userId, game, { id, amount, option, choice }) {
            const played = await bank.startRound(id, game, userId, amount, async tx => {
                const seed = await fairness.playRound(tx, userId, () => ({}));
                return play(tx, game, { ...seed, amount, cost: amount, option }, choice === null ? [] : [choice]);
            });
            return played && view(played);
        },
        // steps is how many steps the player sees; if there are more already, this is a repeated request.
        // Returns undefined for a choice that is not possible
        async step(userId, game, { id, steps, choice }) {
            let allowed = true;
            const played = await bank.continueRound(id, game, userId, (tx, round) => {
                if (round.picks.length !== steps) return round;
                allowed = STEP[game].isChoice(choice, round.picks, round.option);
                return allowed ? play(tx, game, round, [...round.picks, choice]) : round;
            });
            return allowed ? played && view(played) : undefined;
        },
        async cashOut(userId, game, id) {
            const played = await bank.continueRound(id, game, userId, (tx, round) => (round.picks.length ? play(tx, game, round, round.picks, true) : round));
            return played && view(played);
        },
        async open(userId, game) {
            const { rows } = await db.query("SELECT id, status, detail FROM hands WHERE game = $1 AND status = 'open' AND detail->>'player' = $2", [game, String(userId)]);
            return rows[0] ? view(rows[0]).round : null;
        }
    };
}

module.exports = { createStepGames };
