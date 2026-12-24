// Live rounds that everyone on the page shares: one after another, as long as somebody is watching. The server decides
// each result with a seed from a chain made in advance, keeps the clock and moves the chips.
// Used by Crash and Aviator (crash.js) and Dragon vs Tiger and the lotteries (sideBets.js).
const crypto = require('crypto');
const { GameError } = require('./table');

const CHAIN_LENGTH = 20000;
const HISTORY = 15;

const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');

// seeds[k] is the seed of round k; seeds[0] is the public hash that fixes the whole chain
function buildChain(terminalSeed, length) {
    const seeds = Array(length + 1);
    seeds[length] = terminalSeed;
    for (let k = length; k > 0; k--) seeds[k - 1] = sha256(seeds[k]);
    return seeds;
}

class LiveRounds {
    // A game defines:
    // act(user, message)   a choice of a player, returns false for an unknown one
    // play(round)          from closed bets to the result; sets round.phase at once and is not run after close()
    // takeBack(user)       settles the open bets of a player who leaves, returns what was settled
    // detail(round)        what is stored with the finished round
    // view(round, userId)  what a player may see of the bets
    // rules: { GAME, ROOM, resultFromSeed(seed, sha256) }. ROOM is for a game with several rounds side by side. result(seed) can replace the result in tests
    constructor({ db, bank, send, rules, timing, result, refusal = () => null, chainLength = CHAIN_LENGTH }) {
        Object.assign(this, { db, bank, send, rules, refusal, chainLength });
        this.game = rules.GAME;
        this.room = rules.ROOM || rules.GAME; // has its own chain of seeds
        this.timing = { spread: 150, retry: 1000, ...timing };
        this.result = seed => (result && result(seed)) || rules.resultFromSeed(seed, sha256);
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
        this.watchers.set(user.id, { name: user.name, balance });
        if (this.round) this.sendState(user.id);
        if (!this.looping && !this.closed) this.looping = this.loop().finally(() => { this.looping = null; });
    }

    // Bets stay in the round of a player who lost the connection
    disconnect(userId) {
        this.watchers.delete(userId);
    }

    async handle(user, message) {
        if (message.type === 'leave') return this.leave(user);
        if (await this.act(user, message) === false) return;
        this.sendState(user.id);
        this.broadcastSoon();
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

    checkBetting() {
        if (!this.round || this.round.phase !== 'betting' || this.closed) throw new GameError('Is round ki bets band ho chuki hain.');
        return this.round;
    }

    // Takes a bet. Returns false if the player cannot pay
    async take(round, userId, amount) {
        return await this.wallet(userId, () => this.bank.bet(round.id, this.game, userId, amount)) !== null;
    }

    // Pays in the background; the round is closed only after every payment is through
    pay(userId, amount, kind) {
        const { round } = this;
        const requestId = crypto.randomUUID(); // makes a retry safe
        this.wallet(userId, async () => {
            for (let attempt = 1; ; attempt++) {
                try {
                    return await this.bank.pay(round.id, this.game, userId, amount, kind, requestId);
                } catch (err) {
                    console.error(`${this.game} payment of ${amount} to player ${userId} failed (attempt ${attempt}):`, err.message);
                    if (attempt === 5) throw err;
                    await new Promise(resolve => setTimeout(resolve, this.timing.retry));
                }
            }
        }).then(() => this.sendState(userId), () => { round.unpaid = true; });
    }

    async leave(user) {
        const settled = await this.takeBack(user);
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
                console.error(`${this.game} round failed:`, err);
                await this.sleep(3000);
            }
        }
        if (!this.closed) this.round = null;
    }

    // Takes the next seed of the chain and opens the round in the database
    async openRound() {
        const id = crypto.randomUUID();
        const row = await this.db.tx(async tx => {
            let chain = (await tx.query('SELECT * FROM crash_chains WHERE game = $1 ORDER BY id DESC LIMIT 1 FOR UPDATE', [this.room])).rows[0];
            if (!chain || chain.used >= chain.length) {
                chain = (await tx.query('INSERT INTO crash_chains (terminal_seed, length, game) VALUES ($1, $2, $3) RETURNING *',
                    [crypto.randomBytes(32).toString('hex'), this.chainLength, this.room])).rows[0];
            }
            await tx.query('UPDATE crash_chains SET used = used + 1 WHERE id = $1', [chain.id]);
            await tx.query('INSERT INTO hands (id, game, boot) VALUES ($1, $2, 0)', [id, this.game]);
            return { ...chain, used: chain.used + 1 };
        });
        if (!this.chain || this.chain.id !== String(row.id)) this.chain = { id: String(row.id), seeds: buildChain(row.terminal_seed, row.length) };
        return { id, number: row.used, result: this.result(this.chain.seeds[row.used]), bets: new Map(), phase: 'betting', over: false, unpaid: false };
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

        await this.play(round);
        if (this.closed && !round.over) return;
        round.nextAt = Date.now() + this.timing.end;
        this.history = this.pastRounds(round.number + 1);
        this.broadcast();
        await Promise.all(this.queues.values());
        this.queues.clear();
        await this.closeRound(round);
        await this.sleep(round.nextAt - Date.now());
    }

    async closeRound(round) {
        if (round.unpaid) {
            console.error(`${this.game} round ${round.id} has a payment that did not go through. It stays open for a check.`);
            return;
        }
        const detail = { room: this.room, chain: this.chain.id, round: round.number, ...this.detail(round) };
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
        this.send(userId, {
            type: 'state',
            game: this.game,
            phase: round.phase,
            chain: this.chain.id,
            round: round.number,
            commit: this.chain.seeds[round.number - 1],
            msLeft: Math.max(0, (round.nextAt || 0) - Date.now()),
            history: this.history.rounds,
            historyBase: this.history.base,
            ...this.view(round, userId),
            balance: watcher.balance
        });
    }

    broadcast() {
        for (const userId of this.watchers.keys()) this.sendState(userId);
    }

    // Collects the choices of many players into a few messages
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

module.exports = { LiveRounds, buildChain, sha256 };
