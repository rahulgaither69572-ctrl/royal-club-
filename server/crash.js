// Crash: one live round at a time, shared by everyone on the page. The server decides the crash point, keeps the
// clock and moves the chips. The crash point is sent to browsers only when the round is over.
const crypto = require('crypto');
const { GameError } = require('./table');
const { CRASH } = require('../games/crashRules');

const GAME = 'crash';
const TIMING = { bet: 7000, end: 4000, tick: 50, spread: 150, retry: 1000 };
const CHAIN_LENGTH = 20000;
const HISTORY = 15;
const SHOWN_BETS = 30;

const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');

// seeds[k] is the seed of round k; seeds[0] is the public hash that fixes the whole chain
function buildChain(terminalSeed, length) {
    const seeds = Array(length + 1);
    seeds[length] = terminalSeed;
    for (let k = length; k > 0; k--) seeds[k - 1] = sha256(seeds[k]);
    return seeds;
}

class CrashGame {
    // send(userId, message) delivers to a player. result(seed) can replace the crash point in tests
    constructor({ db, bank, send, timing = {}, result, refusal = () => null, chainLength = CHAIN_LENGTH }) {
        Object.assign(this, { db, bank, send, refusal, chainLength });
        this.timing = { ...TIMING, ...timing };
        this.result = seed => (result && result(seed)) || CRASH.resultFromSeed(seed, sha256);
        this.watchers = new Map(); // user id -> { name, balance }
        this.queues = new Map();   // user id -> last wallet step, so one player's steps never overlap
        this.chain = null;
        this.round = null;
        this.looping = null;
        this.closed = false;
    }

    // ---------- Players ----------
    async connect(user) {
        const balance = await this.bank.getBalance(user.id);
        const watcher = { name: user.name, balance };
        this.watchers.set(user.id, watcher);
        if (this.round) this.sendState(user.id);
        if (!this.looping && !this.closed) this.looping = this.loop().finally(() => { this.looping = null; });
    }

    // Bets stay in the round: an automatic cash out still works for a player who lost the connection
    disconnect(userId) {
        this.watchers.delete(userId);
    }

    async handle(user, message) {
        if (message.type === 'bet') await this.bet(user, message);
        else if (message.type === 'cancel') this.cancel(this.ownBet(user.id, message.slot));
        else if (message.type === 'cashout') this.cashOutNow(this.ownBet(user.id, message.slot));
        else if (message.type === 'leave') return this.leave(user);
        else return;
        this.sendState(user.id);
        this.broadcastSoon();
    }

    ownBet(userId, slot) {
        const bet = this.round && this.round.bets.get(`${userId}:${slot}`);
        if (!bet) throw new GameError('Yeh bet nahi mili.');
        return bet;
    }

    // Runs wallet steps of one player in order and keeps the balance shown to that player current
    wallet(userId, step) {
        const result = (this.queues.get(userId) || Promise.resolve()).then(step).then(balance => {
            const watcher = this.watchers.get(userId);
            if (watcher && balance !== null) watcher.balance = balance;
            return balance;
        });
        this.queues.set(userId, result.catch(() => {}));
        return result;
    }

    async bet(user, { slot, amount, auto = null }) {
        const { round } = this;
        if (!round || round.phase !== 'betting' || this.closed) throw new GameError('Is round ki bets band ho chuki hain.');
        if (slot !== 0 && slot !== 1) throw new GameError('Galat bet.');
        if (!Number.isInteger(amount) || amount < CRASH.MIN_BET || amount > CRASH.MAX_BET) {
            throw new GameError(`Bet ₹${CRASH.MIN_BET} se ₹${CRASH.MAX_BET.toLocaleString('en-IN')} ke beech rakhein.`);
        }
        if (auto !== null && (!Number.isInteger(auto) || auto < CRASH.MIN_AUTO || auto > CRASH.MAX)) throw new GameError('Auto cash out 1.01x se 1000x ke beech rakhein.');
        const refusal = this.refusal(amount);
        if (refusal) throw new GameError(refusal);
        const key = `${user.id}:${slot}`;
        if (round.bets.has(key)) throw new GameError('Is panel par bet lag chuki hai.');

        const bet = { key, id: crypto.randomUUID(), userId: user.id, name: user.name, slot, amount, auto, paid: false, cashed: null, payout: 0 };
        round.bets.set(key, bet); // before waiting, so a second press cannot bet again
        let balance = null;
        try {
            balance = await this.wallet(user.id, () => this.bank.bet(round.id, GAME, user.id, amount));
        } finally {
            if (balance === null) round.bets.delete(key);
        }
        if (balance === null) throw new GameError('Itne chips nahi hain.');
        bet.paid = true;
    }

    cancel(bet) {
        if (!['betting', 'closing'].includes(this.round.phase) || !bet.paid) throw new GameError('Ab bet cancel nahi ho sakti.');
        this.round.bets.delete(bet.key);
        this.pay(bet, bet.amount, 'return');
    }

    cashOutNow(bet) {
        const { round } = this;
        const elapsed = Date.now() - round.startedAt;
        // The clock decides, not the timer that ends the round: that one may be a little late
        if (round.phase !== 'running' || elapsed >= round.crashMs) throw new GameError('Der ho gayi, round khatam ho chuka hai.');
        if (bet.cashed) return;
        this.cashOut(bet, Math.min(round.crash, CRASH.multiplierAt(elapsed)));
    }

    cashOut(bet, multiplier) {
        bet.cashed = multiplier;
        bet.payout = CRASH.payout(bet.amount, multiplier);
        this.pay(bet, bet.payout, 'win');
    }

    // Pays in the background; the round is closed only after every payment is through
    pay(bet, amount, kind) {
        const { round } = this;
        const requestId = crypto.randomUUID(); // makes a retry safe
        this.wallet(bet.userId, async () => {
            for (let attempt = 1; ; attempt++) {
                try {
                    return await this.bank.pay(round.id, GAME, bet.userId, amount, kind, requestId);
                } catch (err) {
                    console.error(`Crash payment of ${amount} to player ${bet.userId} failed (attempt ${attempt}):`, err.message);
                    if (attempt === 5) throw err;
                    await new Promise(resolve => setTimeout(resolve, this.timing.retry));
                }
            }
        }).then(() => this.sendState(bet.userId), () => { round.unpaid = true; });
    }

    // Leaving the page takes back open bets: cancelled before the start, cashed out at the current multiplier after it
    async leave(user) {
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
        await this.queues.get(user.id);
        this.send(user.id, { type: 'left', message: '', balance: await this.bank.getBalance(user.id), settled });
        this.disconnect(user.id);
        this.broadcastSoon();
    }

    // ---------- Rounds ----------
    sleep(ms) {
        if (this.closed) return Promise.resolve();
        return new Promise(resolve => {
            const timer = setTimeout(resolve, ms);
            this.wake = () => { clearTimeout(timer); resolve(); };
        });
    }

    async loop() {
        while (!this.closed && this.watchers.size > 0) {
            try {
                await this.playRound();
            } catch (err) {
                console.error('Crash round failed:', err);
                await this.sleep(3000);
            }
        }
        if (!this.closed) this.round = null;
    }

    // Takes the next seed of the chain and opens the round in the database
    async openRound() {
        const id = crypto.randomUUID();
        const row = await this.db.tx(async tx => {
            let chain = (await tx.query('SELECT * FROM crash_chains ORDER BY id DESC LIMIT 1 FOR UPDATE')).rows[0];
            if (!chain || chain.used >= chain.length) {
                chain = (await tx.query('INSERT INTO crash_chains (terminal_seed, length) VALUES ($1, $2) RETURNING *',
                    [crypto.randomBytes(32).toString('hex'), this.chainLength])).rows[0];
            }
            await tx.query('UPDATE crash_chains SET used = used + 1 WHERE id = $1', [chain.id]);
            await tx.query('INSERT INTO hands (id, game, boot) VALUES ($1, $2, 0)', [id, GAME]);
            return { ...chain, used: chain.used + 1 };
        });
        if (!this.chain || this.chain.id !== String(row.id)) this.chain = { id: String(row.id), seeds: buildChain(row.terminal_seed, row.length) };
        const crash = this.result(this.chain.seeds[row.used]);
        return { id, number: row.used, seed: this.chain.seeds[row.used], crash, crashMs: CRASH.msUntil(crash), bets: new Map(), phase: 'betting', startedAt: 0, unpaid: false };
    }

    async playRound() {
        const round = await this.openRound();
        this.round = round;
        this.history = this.pastRounds(round.number);
        round.nextAt = Date.now() + this.timing.bet;
        this.broadcast();
        await this.sleep(this.timing.bet);

        round.phase = 'closing'; // no new bets; wait for those still being paid
        await Promise.all(this.queues.values());
        if (this.closed) return; // the open hand is refunded

        round.phase = 'running';
        round.startedAt = Date.now();
        this.broadcast();
        const ticker = setInterval(() => this.autoCashOuts(Math.min(round.crash, CRASH.multiplierAt(Date.now() - round.startedAt))), this.timing.tick);
        await this.sleep(round.crashMs);
        clearInterval(ticker);
        if (this.closed) return;

        this.autoCashOuts(round.crash);
        round.phase = 'crashed';
        round.nextAt = Date.now() + this.timing.end;
        this.history = this.pastRounds(round.number + 1);
        this.broadcast();
        await Promise.all(this.queues.values());
        this.queues.clear();
        await this.closeRound(round);
        await this.sleep(round.nextAt - Date.now());
    }

    autoCashOuts(reached) {
        for (const bet of this.round.bets.values()) {
            if (bet.cashed) continue;
            // Nobody has to press at the highest multiplier there is
            const target = bet.auto || CRASH.MAX;
            if (target <= reached) this.cashOut(bet, target);
        }
    }

    async closeRound(round) {
        if (round.unpaid) {
            console.error(`Crash round ${round.id} has a payment that did not go through. It stays open for a check.`);
            return;
        }
        const detail = {
            chain: this.chain.id, round: round.number, crash: round.crash,
            players: [...round.bets.values()].map(b => ({ id: b.userId, name: b.name, amount: b.amount, auto: b.auto, cashed: b.cashed, payout: b.payout }))
        };
        await this.db.query("UPDATE hands SET status = 'done', ended_at = now(), detail = $2 WHERE id = $1 AND status = 'open'", [round.id, JSON.stringify(detail)]);
    }

    // The latest finished rounds before the given one, newest first
    pastRounds(before) {
        const rounds = [];
        for (let k = before - 1; k > 0 && rounds.length < HISTORY; k--) {
            rounds.push({ round: k, seed: this.chain.seeds[k], result: this.result(this.chain.seeds[k]) });
        }
        return { rounds, base: this.chain.seeds[before - 1 - rounds.length] };
    }

    // ---------- What players may see ----------
    sendState(userId) {
        const watcher = this.watchers.get(userId);
        const { round } = this;
        if (!watcher || !round) return;
        const bets = [...round.bets.values()].filter(b => b.paid);
        const crashed = round.phase === 'crashed';
        this.send(userId, {
            type: 'state',
            game: GAME,
            phase: round.phase,
            chain: this.chain.id,
            round: round.number,
            commit: this.chain.seeds[round.number - 1],
            crash: crashed ? round.crash : null,
            msLeft: Math.max(0, (round.nextAt || 0) - Date.now()),
            elapsed: round.phase === 'running' ? Date.now() - round.startedAt : 0,
            history: this.history.rounds,
            historyBase: this.history.base,
            betCount: bets.length,
            bets: bets.sort((a, b) => b.amount - a.amount).slice(0, SHOWN_BETS)
                .map(b => ({ name: b.name, you: b.userId === userId, amount: b.amount, cashed: b.cashed, payout: b.payout })),
            mine: [0, 1].map(slot => {
                const b = round.bets.get(`${userId}:${slot}`);
                return b ? { amount: b.amount, auto: b.auto, cashed: b.cashed, payout: b.payout } : null;
            }),
            balance: watcher.balance
        });
    }

    broadcast() {
        for (const userId of this.watchers.keys()) this.sendState(userId);
    }

    // Collects the bets and cash outs of many players into a few messages
    broadcastSoon() {
        if (this.spreadTimer) return;
        this.spreadTimer = setTimeout(() => {
            this.spreadTimer = null;
            this.broadcast();
        }, this.timing.spread);
    }

    // Stops at once. Bets of an unfinished round are refunded by the caller
    async close() {
        this.closed = true;
        clearTimeout(this.spreadTimer);
        if (this.wake) this.wake();
        await this.looping;
        await Promise.all(this.queues.values());
    }
}

module.exports = { CrashGame, buildChain, sha256 };
