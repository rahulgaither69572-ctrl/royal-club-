// What every multiplayer table shares: seats, one step at a time, timers, starting hands and paying out.
// A game extends Table and adds its own rules (see teenPatti.js and rummy.js).
const crypto = require('crypto');

const TIMING = { start: 5000, show: 8000, retry: 1000 };

// An error whose message is meant for the player
class GameError extends Error {}

function shuffle(cards) {
    for (let i = cards.length - 1; i > 0; i--) {
        const j = crypto.randomInt(i + 1);
        [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
}

const chips = amount => `₹${amount.toLocaleString('en-IN')}`;

class Table {
    // A game must define these, and the methods startHand, isActive, abandon and view:
    //   static GAME, SEATS           name in the database, number of seats
    //   static entry(stake)          chips a player needs to be dealt in
    //   static ante(stake)           chips taken from each player when a hand starts
    // send(userId, message) delivers to a player; onLeave(userId) is called when a seat is freed;
    // refusal() says why no new hand may start, or null
    constructor({ stake, bank, send, onLeave = () => {}, refusal = () => null, timing = {}, deck }) {
        Object.assign(this, { stake, bank, send, onLeave, refusal });
        if (deck) this.deck = deck;
        this.timing = { ...TIMING, ...this.constructor.TIMING, ...timing };
        this.game = this.constructor.GAME;
        this.seats = Array(this.constructor.SEATS).fill(null);
        this.phase = 'waiting'; // 'waiting', 'starting', the game's own phase, 'show'
        this.hand = null;
        this.dealer = -1;
        this.queue = Promise.resolve();
        this.timer = null;
        this.deadline = 0;
        this.closed = false;
    }

    get players() { return this.seats.filter(Boolean); }
    get minBalance() { return this.constructor.entry(this.stake); }
    find(userId) { return this.players.find(p => p.id === userId); }

    // Runs one step at a time: a step may wait for the database, and nothing may change meanwhile
    run(step) {
        const result = this.queue.then(() => (this.closed ? undefined : step()));
        this.queue = result.catch(err => { if (!(err instanceof GameError)) console.error(`${this.game} table error:`, err); });
        return result;
    }

    setTimer(ms, step) {
        clearTimeout(this.timer);
        this.deadline = Date.now() + ms;
        const timer = this.timer = setTimeout(() => {
            // Skip it if something replaced this timer while it was waiting in the queue
            this.run(() => (this.timer === timer ? step() : undefined)).catch(() => {});
        }, ms);
    }

    clearTimer() {
        clearTimeout(this.timer);
        this.timer = null;
        this.deadline = 0;
    }

    // ---------- Seats ----------
    sit(user, balance) {
        const seat = this.seats.indexOf(null);
        if (seat < 0) return false;
        this.seats[seat] = { id: user.id, name: user.name, seat, balance, offline: false, inHand: false };
        this.run(() => {
            if (this.phase === 'waiting') this.waitForPlayers();
            this.broadcast();
        }).catch(() => {});
        return true;
    }

    removeSeat(player, message) {
        if (this.seats[player.seat] !== player) return;
        this.seats[player.seat] = null;
        this.onLeave(player.id);
        this.send(player.id, { type: 'left', message, balance: player.balance });
    }

    leave(userId) {
        return this.run(async () => {
            const player = this.find(userId);
            if (!player) return;
            try {
                if (this.isActive(player)) await this.abandon(player);
            } finally {
                this.removeSeat(player, '');
            }
            if (this.phase === 'starting') this.waitForPlayers();
            this.broadcast();
        });
    }

    // A lost connection keeps the seat until the turn runs out, so the player can come back
    setOnline(userId, online) {
        return this.run(() => {
            const player = this.find(userId);
            if (!player) return;
            player.offline = !online;
            if (!online && !player.inHand) {
                this.removeSeat(player, '');
                if (this.phase === 'starting') this.waitForPlayers();
            }
            this.broadcast();
        });
    }

    // ---------- Hand ----------
    waitForPlayers() {
        this.hand = null;
        this.players.forEach(p => { p.inHand = false; });
        if (this.players.length >= 2) {
            this.phase = 'starting';
            this.setTimer(this.timing.start, () => this.deal());
        } else {
            this.phase = 'waiting';
            this.clearTimer();
        }
    }

    async deal() {
        const refusal = this.refusal();
        if (refusal) this.players.forEach(p => this.removeSeat(p, refusal));
        for (const p of this.players) {
            if (p.offline) this.removeSeat(p, '');
            else if (p.idle) this.removeSeat(p, 'Aapne apni baari nahi kheli, isliye table se hata diya gaya. Dobara join kar sakte hain.');
        }
        const entrants = this.players;
        if (entrants.length < 2) {
            this.waitForPlayers();
            return this.broadcast();
        }
        const id = crypto.randomUUID();
        const ante = this.constructor.ante(this.stake);
        let opened;
        try {
            opened = await this.bank.openHand(id, this.game, ante, this.minBalance, entrants.map(p => p.id));
        } catch (err) {
            this.waitForPlayers(); // try again after the usual pause
            this.broadcast();
            throw err;
        }
        for (const p of entrants) {
            if (opened.rejected.includes(p.id)) this.removeSeat(p, `Is table ke liye kam se kam ${chips(this.minBalance)} chips chahiye.`);
        }
        if (!opened.started) {
            this.waitForPlayers();
            return this.broadcast();
        }

        const dealt = entrants.filter(p => opened.balances.has(p.id));
        // The deal moves round the table, and the player after the dealer starts
        const after = seat => (seat - this.dealer - 1 + this.seats.length * 2) % this.seats.length;
        dealt.sort((a, b) => after(a.seat) - after(b.seat));
        this.dealer = dealt[0].seat;
        dealt.push(dealt.shift());
        dealt.forEach(p => Object.assign(p, { balance: opened.balances.get(p.id), inHand: true, won: 0, action: '' }));
        this.startHand(id, dealt);
        this.broadcast();
    }

    // Closes the hand in the database and pays out; split is explained in bank.js.
    // Returns false if the database stays unreachable: the hand is then refunded at the next start.
    async settle(detail, split) {
        const { hand } = this;
        this.phase = 'show';
        this.clearTimer();
        let paid = null;
        for (let attempt = 1; !paid && attempt <= 5; attempt++) {
            try {
                paid = await this.bank.settle(hand.id, this.game, detail, split);
            } catch (err) {
                console.error(`Could not settle hand ${hand.id} (attempt ${attempt}):`, err.message);
                await new Promise(resolve => setTimeout(resolve, this.timing.retry));
            }
        }
        if (paid) hand.players.forEach(p => Object.assign(p, paid.get(p.id)));
        else hand.message = 'Server mein dikkat hai. Is hand ke chips wapas kiye jayenge.';
        this.setTimer(this.timing.show, () => this.deal());
        return !!paid;
    }

    close() {
        this.closed = true;
        this.clearTimer();
        return this.queue; // the step already running, if any
    }

    // The part of a player's view that is the same in every game
    baseView(viewer) {
        return {
            type: 'state',
            game: this.game,
            boot: this.stake,
            phase: this.phase,
            handId: this.hand && this.hand.id,
            message: this.hand ? this.hand.message : '',
            msLeft: Math.max(0, this.deadline - Date.now()),
            balance: viewer.balance
        };
    }

    broadcast() {
        this.players.forEach(p => this.send(p.id, this.view(p)));
    }
}

module.exports = { Table, GameError, shuffle, chips };
