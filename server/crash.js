// Crash and Aviator: the multiplier rises until it crashes. The crash point is sent to browsers only when the round is over.
const crypto = require('crypto');
const { GameError } = require('./table');
const { LiveRounds, buildChain, sha256 } = require('./liveRounds');
const { CRASH } = require('../games/crashRules');

const SHOWN_BETS = 30;

class CrashGame extends LiveRounds {
    constructor(options) {
        super({ rules: CRASH, ...options, timing: { tick: 50, ...(options.rules || CRASH).TIMING, ...options.timing } });
    }

    async act(user, message) {
        if (message.type === 'bet') await this.bet(user, message);
        else if (message.type === 'cancel') this.cancel(this.ownBet(user.id, message.slot));
        else if (message.type === 'cashout') this.cashOutNow(this.ownBet(user.id, message.slot));
        else return false;
    }

    ownBet(userId, slot) {
        const bet = this.round && this.round.bets.get(`${userId}:${slot}`);
        if (!bet) throw new GameError('Yeh bet nahi mili.');
        return bet;
    }

    async bet(user, { slot, amount, auto = null }) {
        const { rules } = this;
        const round = this.checkBetting();
        if (slot !== 0 && slot !== 1) throw new GameError('Galat bet.');
        if (!Number.isInteger(amount) || amount < rules.MIN_BET || amount > rules.MAX_BET) {
            throw new GameError(`Bet ₹${rules.MIN_BET} se ₹${rules.MAX_BET.toLocaleString('en-IN')} ke beech rakhein.`);
        }
        if (auto !== null && (!Number.isInteger(auto) || auto < rules.MIN_AUTO || auto > rules.MAX)) {
            throw new GameError(`Auto cash out 1.01x se ${rules.MAX / 100}x ke beech rakhein.`);
        }
        const refusal = this.refusal(amount);
        if (refusal) throw new GameError(refusal);
        const key = `${user.id}:${slot}`;
        if (round.bets.has(key)) throw new GameError('Is panel par bet lag chuki hai.');

        const bet = { key, id: crypto.randomUUID(), userId: user.id, name: user.name, slot, amount, auto, paid: false, cashed: null, payout: 0 };
        round.bets.set(key, bet); // before waiting, so a second press cannot bet again
        try {
            bet.paid = await this.take(round, user.id, amount);
        } finally {
            if (!bet.paid) round.bets.delete(key);
        }
        if (!bet.paid) throw new GameError('Itne chips nahi hain.');
    }

    cancel(bet) {
        if (!['betting', 'closing'].includes(this.round.phase) || !bet.paid) throw new GameError('Ab bet cancel nahi ho sakti.');
        this.round.bets.delete(bet.key);
        this.pay(bet.userId, bet.amount, 'return');
    }

    cashOutNow(bet) {
        const { round } = this;
        const elapsed = Date.now() - round.startedAt;
        // The clock decides, not the timer that ends the round: that one may be a little late
        if (round.phase !== 'running' || elapsed >= round.crashMs) throw new GameError('Der ho gayi, round khatam ho chuka hai.');
        if (bet.cashed) return;
        this.cashOut(bet, Math.min(round.result, this.rules.multiplierAt(elapsed)));
    }

    cashOut(bet, multiplier) {
        bet.cashed = multiplier;
        bet.payout = this.rules.payout(bet.amount, multiplier);
        this.pay(bet.userId, bet.payout, 'win');
    }

    // Open bets are cancelled before the start and cashed out at the current multiplier after it
    async takeBack(user) {
        const { round } = this;
        const mine = round ? [0, 1].map(slot => round.bets.get(`${user.id}:${slot}`)).filter(Boolean) : [];
        const settled = [];
        for (const bet of mine) {
            if (['betting', 'closing'].includes(round.phase)) {
                if (bet.paid) this.cancel(bet);
                continue;
            }
            try { this.cashOutNow(bet); } catch (err) { /* too late: the bet is lost */ }
            settled.push({ round: round.number, slot: bet.slot, amount: bet.amount, payout: bet.payout });
        }
        return settled;
    }

    async play(round) {
        round.phase = 'running';
        round.crashMs = this.rules.msUntil(round.result);
        round.startedAt = Date.now();
        this.broadcast();
        const ticker = setInterval(() => this.autoCashOuts(Math.min(round.result, this.rules.multiplierAt(Date.now() - round.startedAt))), this.timing.tick);
        await this.sleep(round.crashMs);
        clearInterval(ticker);
        if (this.closed) return;
        this.autoCashOuts(round.result);
        round.phase = 'crashed';
        round.over = true;
    }

    autoCashOuts(reached) {
        for (const bet of this.round.bets.values()) {
            if (bet.cashed) continue;
            // Nobody has to press at the highest multiplier there is
            const target = bet.auto || this.rules.MAX;
            if (target <= reached) this.cashOut(bet, target);
        }
    }

    detail(round) {
        return {
            crash: round.result,
            players: [...round.bets.values()].map(b => ({ id: b.userId, name: b.name, amount: b.amount, auto: b.auto, cashed: b.cashed, payout: b.payout }))
        };
    }

    view(round, userId) {
        const bets = [...round.bets.values()].filter(b => b.paid);
        return {
            crash: round.phase === 'crashed' ? round.result : null,
            elapsed: round.phase === 'running' ? Date.now() - round.startedAt : 0,
            betCount: bets.length,
            bets: bets.sort((a, b) => b.amount - a.amount).slice(0, SHOWN_BETS)
                .map(b => ({ name: b.name, you: b.userId === userId, amount: b.amount, cashed: b.cashed, payout: b.payout })),
            mine: [0, 1].map(slot => {
                const b = round.bets.get(`${userId}:${slot}`);
                return b ? { amount: b.amount, auto: b.auto, cashed: b.cashed, payout: b.payout } : null;
            })
        };
    }
}

module.exports = { CrashGame, buildChain, sha256 };
