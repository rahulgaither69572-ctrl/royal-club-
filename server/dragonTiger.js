// Dragon vs Tiger: a live round for everyone. The cards are sent to browsers only after the bets are closed.
const { GameError } = require('./table');
const { LiveRounds } = require('./liveRounds');
const { DRAGON_TIGER: RULES } = require('../games/dragonTigerRules');

const sum = stakes => stakes.dragon + stakes.tie + stakes.tiger;

class DragonTigerGame extends LiveRounds {
    constructor(options) {
        super({ ...options, rules: RULES, timing: { ...RULES.TIMING, ...options.timing } });
    }

    async act(user, message) {
        if (message.type === 'bet') await this.bet(user, message);
        else if (message.type === 'clear') this.clear(this.checkBetting(), user.id);
        else return false;
    }

    // Every press adds chips to a side
    async bet(user, { side, amount }) {
        const round = this.checkBetting();
        if (!RULES.SIDES.includes(side) || !Number.isInteger(amount) || amount < RULES.MIN_BET || amount > RULES.MAX_BET) throw new GameError('Galat bet.');
        const bet = round.bets.get(user.id) || { name: user.name, stakes: { dragon: 0, tie: 0, tiger: 0 }, pending: 0, payout: 0 };
        const total = sum(bet.stakes) + amount;
        if (total > RULES.MAX_BET) throw new GameError(`Ek round mein kul ₹${RULES.MAX_BET.toLocaleString('en-IN')} tak laga sakte hain.`);
        const refusal = this.refusal(total);
        if (refusal) throw new GameError(refusal);

        round.bets.set(user.id, bet);
        bet.stakes[side] += amount; // before waiting, so quick presses together cannot pass the limit
        bet.pending++;
        let paid = false;
        try {
            paid = await this.take(round, user.id, amount);
        } finally {
            bet.pending--;
            if (!paid) bet.stakes[side] -= amount;
            if (sum(bet.stakes) === 0) round.bets.delete(user.id);
        }
        if (!paid) throw new GameError('Itne chips nahi hain.');
    }

    clear(round, userId) {
        const bet = round.bets.get(userId);
        if (!bet) return;
        if (bet.pending) throw new GameError('Bet lag rahi hai, ek pal rukein.');
        round.bets.delete(userId);
        this.pay(userId, sum(bet.stakes), 'return');
    }

    // Leaving before the cards are drawn gives the bets back; afterwards they are already settled
    async takeBack(user) {
        const { round } = this;
        await this.queues.get(user.id); // a bet may still be on its way
        if (round && round === this.round && ['betting', 'closing'].includes(round.phase)) this.clear(round, user.id);
        return [];
    }

    async play(round) {
        round.phase = 'result';
        round.over = true;
        const winner = RULES.winner(round.result);
        for (const [userId, bet] of round.bets) {
            bet.payout = RULES.payout(bet.stakes, winner);
            if (bet.payout > 0) this.pay(userId, bet.payout, bet.stakes[winner] > 0 ? 'win' : 'return');
        }
    }

    detail(round) {
        return {
            result: round.result, winner: RULES.winner(round.result),
            players: [...round.bets].map(([id, b]) => ({ id, name: b.name, amount: sum(b.stakes), ...b.stakes, payout: b.payout }))
        };
    }

    view(round, userId) {
        const totals = { dragon: 0, tie: 0, tiger: 0 };
        for (const { stakes } of round.bets.values()) RULES.SIDES.forEach(side => { totals[side] += stakes[side]; });
        const mine = round.bets.get(userId);
        return {
            result: round.phase === 'result' ? round.result : null,
            totals,
            players: round.bets.size,
            mine: mine ? { ...mine.stakes, payout: mine.payout } : null
        };
    }
}

module.exports = { DragonTigerGame };
