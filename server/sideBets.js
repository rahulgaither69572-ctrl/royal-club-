// Live rounds in which players put chips on sides: Dragon vs Tiger, Win Go, K3, 5D and TRX Win Go.
// The result is sent to browsers only after the bets are closed.
const { GameError } = require('./table');
const { LiveRounds } = require('./liveRounds');

const sum = stakes => Object.values(stakes).reduce((a, b) => a + b, 0);

class SideBets extends LiveRounds {
    // rules: { GAME, ROOM, TIMING, MIN_BET, MAX_BET, isSide(side), multiplier(side, result), resultFromSeed(seed, sha256) }
    constructor(options) {
        super({ ...options, timing: { ...options.rules.TIMING, ...options.timing } });
    }

    async act(user, message) {
        if (message.type === 'bet') await this.bet(user, message);
        else if (message.type === 'clear') this.clear(this.checkBetting(), user.id);
        else return false;
    }

    // Every press adds chips to a side
    async bet(user, { side, amount }) {
        const { rules } = this;
        const round = this.checkBetting();
        if (typeof side !== 'string' || !rules.isSide(side) || !Number.isInteger(amount) || amount < rules.MIN_BET || amount > rules.MAX_BET) throw new GameError('Galat bet.');
        const bet = round.bets.get(user.id) || { name: user.name, stakes: {}, pending: 0, payout: 0 };
        const total = sum(bet.stakes) + amount;
        if (total > rules.MAX_BET) throw new GameError(`Ek round mein kul ₹${rules.MAX_BET.toLocaleString('en-IN')} tak laga sakte hain.`);
        const refusal = this.refusal(total);
        if (refusal) throw new GameError(refusal);

        round.bets.set(user.id, bet);
        bet.stakes[side] = (bet.stakes[side] || 0) + amount; // before waiting, so quick presses together cannot pass the limit
        bet.pending++;
        let paid = false;
        try {
            paid = await this.take(round, user.id, amount);
        } finally {
            bet.pending--;
            if (!paid) {
                bet.stakes[side] -= amount;
                if (bet.stakes[side] === 0) delete bet.stakes[side];
            }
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

    // Leaving before the result gives the bets back; afterwards they are already settled
    async takeBack(user) {
        const { round } = this;
        await this.queues.get(user.id); // a bet may still be on its way
        if (round && round === this.round && ['betting', 'closing'].includes(round.phase)) this.clear(round, user.id);
        return [];
    }

    async play(round) {
        round.phase = 'result';
        round.over = true;
        for (const [userId, bet] of round.bets) {
            let won = false;
            for (const [side, amount] of Object.entries(bet.stakes)) {
                const multiplier = this.rules.multiplier(side, round.result); // hundredths
                bet.payout += Math.floor(amount * multiplier / 100);
                if (multiplier > 100) won = true;
            }
            if (bet.payout > 0) this.pay(userId, bet.payout, won ? 'win' : 'return');
        }
    }

    detail(round) {
        return {
            result: round.result,
            players: [...round.bets].map(([id, b]) => ({ id, name: b.name, amount: sum(b.stakes), stakes: b.stakes, payout: b.payout }))
        };
    }

    view(round, userId) {
        const totals = {};
        for (const { stakes } of round.bets.values()) {
            for (const [side, amount] of Object.entries(stakes)) totals[side] = (totals[side] || 0) + amount;
        }
        const mine = round.bets.get(userId);
        return {
            result: round.phase === 'result' ? round.result : null,
            totals, // only sides with chips on them, as in mine.stakes
            players: round.bets.size,
            mine: mine ? { stakes: mine.stakes, amount: sum(mine.stakes), payout: mine.payout } : null
        };
    }
}

module.exports = { SideBets };
