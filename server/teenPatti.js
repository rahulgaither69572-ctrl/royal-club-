// One 3 Patti table for 2 to 5 real players. All rules, cards and money are decided here;
// a browser only ever receives its own cards until a show.
const crypto = require('crypto');

const SEATS = 5;
const POT_LIMIT = 60;    // boots: the cards open when the pot reaches this
const MAX_BET = 16;      // boots: highest blind bet
const MIN_BALANCE = 80;  // boots: enough to finish any hand, so nobody is pushed out for lack of chips
const GAME = 'teen_patti';
const TIMING = { start: 5000, turn: 25000, side: 12000, show: 8000, retry: 1000 };
const NAMES = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

class GameError extends Error {}

function shuffledDeck() {
    const deck = [];
    for (const suit of ['♠', '♥', '♣', '♦']) {
        for (let rank = 2; rank <= 14; rank++) deck.push({ suit, rank, name: NAMES[rank] || String(rank) });
    }
    for (let i = deck.length - 1; i > 0; i--) {
        const j = crypto.randomInt(i + 1);
        [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
}

function evaluateHand(cards) {
    const [r1, r2, r3] = cards.map(c => c.rank).sort((a, b) => a - b);
    const flush = cards.every(c => c.suit === cards[0].suit);
    // A-2-3 is the second highest sequence, just below A-K-Q
    const low = r1 === 2 && r2 === 3 && r3 === 14;
    const sequence = low || (r1 + 1 === r2 && r2 + 1 === r3);
    const seqRank = low ? 13.5 : r3;

    if (r1 === r3) return { type: 'Trail (Trio)', score: 6e6 + r3 };
    if (sequence && flush) return { type: 'Pure Sequence', score: 5e6 + seqRank };
    if (sequence) return { type: 'Sequence', score: 4e6 + seqRank };
    if (flush) return { type: 'Color (Flush)', score: 3e6 + r3 * 400 + r2 * 20 + r1 };
    if (r1 === r2 || r2 === r3) return { type: 'Pair', score: 2e6 + r2 * 20 + (r1 === r2 ? r3 : r1) };
    return { type: 'High Card', score: 1e6 + r3 * 400 + r2 * 20 + r1 };
}

class TeenPattiTable {
    // send(userId, message) delivers to a player; onLeave(userId) is called when a seat is freed
    constructor({ boot, bank, send, onLeave = () => {}, timing = {}, deck = shuffledDeck }) {
        Object.assign(this, { boot, bank, send, onLeave, deck });
        this.timing = { ...TIMING, ...timing };
        this.seats = Array(SEATS).fill(null);
        this.phase = 'waiting'; // 'waiting', 'starting', 'betting', 'show'
        this.hand = null;
        this.dealer = -1;
        this.queue = Promise.resolve();
        this.timer = null;
        this.deadline = 0;
        this.closed = false;
    }

    get players() { return this.seats.filter(Boolean); }
    get minBalance() { return this.boot * MIN_BALANCE; }
    find(userId) { return this.players.find(p => p.id === userId); }

    // Runs one step at a time: a step may wait for the database, and nothing may change meanwhile
    run(step) {
        const result = this.queue.then(() => (this.closed ? undefined : step()));
        this.queue = result.catch(err => { if (!(err instanceof GameError)) console.error('3 Patti table error:', err); });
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
            this.removeSeat(player, '');
            if (this.isActive(player)) await this.fold(player, 'Left');
            else if (this.phase === 'starting') this.waitForPlayers();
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
        let opened;
        try {
            opened = await this.bank.openHand(id, GAME, this.boot, this.minBalance, entrants.map(p => p.id));
        } catch (err) {
            this.waitForPlayers(); // try again after the usual pause
            this.broadcast();
            throw err;
        }
        for (const p of entrants) {
            if (opened.rejected.includes(p.id)) this.removeSeat(p, `Is table ke liye kam se kam ₹${this.minBalance.toLocaleString('en-IN')} chips chahiye.`);
        }
        if (!opened.started) {
            this.waitForPlayers();
            return this.broadcast();
        }

        const deck = this.deck();
        const dealt = entrants.filter(p => opened.balances.has(p.id));
        // The deal moves round the table, and the player after the dealer starts
        const after = seat => (seat - this.dealer - 1 + SEATS * 2) % SEATS;
        dealt.sort((a, b) => after(a.seat) - after(b.seat));
        this.dealer = dealt[0].seat;
        dealt.push(dealt.shift());
        dealt.forEach(p => Object.assign(p, {
            balance: opened.balances.get(p.id), inHand: true, cards: [deck.pop(), deck.pop(), deck.pop()],
            seen: false, packed: false, revealed: false, shownTo: null, staked: this.boot, won: 0, action: ''
        }));
        this.hand = { id, players: dealt, pot: this.boot * dealt.length, bet: this.boot, turnIndex: 0, turn: 0, side: null, log: [], message: '' };
        this.phase = 'betting';
        this.startTurn(0);
        this.broadcast();
    }

    isActive(player) {
        return this.phase === 'betting' && this.hand.players.includes(player) && !player.packed;
    }

    get active() { return this.hand.players.filter(p => !p.packed); }
    // Nobody can bet while a side show waits for its answer
    get current() { return this.phase === 'betting' && !this.hand.side ? this.hand.players[this.hand.turnIndex] : null; }

    startTurn(index) {
        const { players } = this.hand;
        while (players[index % players.length].packed) index++;
        this.hand.turnIndex = index % players.length;
        this.hand.turn++;
        this.setTimer(this.timing.turn, async () => {
            const player = this.current;
            player.idle = true;
            await this.fold(player, 'Time up');
            this.broadcast();
        });
    }

    log(player, move, amount = 0) {
        this.hand.log.push({ player: player.id, move, amount, seen: player.seen });
    }

    cost(player, bet = this.hand.bet) { return player.seen ? bet * 2 : bet; }
    get raisedBet() { return Math.min(this.hand.bet * 2, this.boot * MAX_BET); }

    async fold(player, action) {
        const { side } = this.hand;
        const inSide = side && (side.from === player || side.to === player);
        if (inSide) this.hand.side = null; // one of the two left, so there is nothing to compare
        const wasTurn = inSide || this.current === player;
        player.packed = true;
        player.action = action;
        this.log(player, action.toLowerCase());
        if (this.active.length === 1) return this.finish(this.active, 'Baaki sab ne pack kiya.');
        if (wasTurn) this.startTurn(this.hand.turnIndex + 1);
    }

    // ---------- Side show ----------
    // The player who can be asked: the previous one still in, when both have seen their cards and a third is playing
    sideTarget(player) {
        if (!player.seen || this.active.length < 3) return null;
        const { active } = this;
        const target = active[(active.indexOf(player) - 1 + active.length) % active.length];
        return target.seen ? target : null;
    }

    askSide(from, to) {
        this.hand.side = { from, to };
        this.setTimer(this.timing.side, async () => {
            await this.answerSide(false);
            this.broadcast();
        });
    }

    async answerSide(accepted) {
        const { from, to } = this.hand.side;
        this.hand.side = null;
        this.log(to, accepted ? 'side accepted' : 'side declined');
        if (!accepted) {
            to.action = 'Side show mana kiya';
            return this.startTurn(this.hand.turnIndex + 1);
        }
        from.shownTo = to;
        to.shownTo = from;
        // On equal hands the one who asked packs
        const loser = evaluateHand(from.cards).score > evaluateHand(to.cards).score ? to : from;
        await this.fold(loser, 'Side show haara');
        if (loser === to) this.startTurn(this.hand.turnIndex + 1);
    }

    // turn and cost are what the player saw when pressing the button; a mismatch means the table has moved on
    act(userId, { action, turn, cost }) {
        return this.run(async () => {
            const player = this.find(userId);
            if (!player || !this.isActive(player)) throw new GameError('Aap is hand mein nahi hain.');

            if (action === 'see') {
                if (!player.seen) {
                    player.seen = true;
                    this.log(player, 'see');
                }
                return this.broadcast();
            }
            if (action === 'accept' || action === 'decline') {
                const { side } = this.hand;
                if (!side || side.to !== player || turn !== this.hand.turn) throw new GameError('Yeh side show khatam ho gaya hai.');
                await this.answerSide(action === 'accept');
                return this.broadcast();
            }
            if (this.current !== player || turn !== this.hand.turn) throw new GameError('Abhi aapki baari nahi hai.');
            if (action === 'pack') {
                await this.fold(player, 'Packed');
                return this.broadcast();
            }

            const { hand } = this;
            const raise = action === 'raise';
            if (!raise && !['chaal', 'show', 'side'].includes(action)) throw new GameError('Galat move.');
            if (raise && this.raisedBet <= hand.bet) throw new GameError('Isse zyada raise nahi ho sakta.');
            if (action === 'show' && this.active.length !== 2) throw new GameError('Show sirf 2 players bachne par hota hai.');
            const target = action === 'side' ? this.sideTarget(player) : null;
            if (action === 'side' && !target) throw new GameError('Abhi side show nahi maang sakte.');
            const bet = raise ? this.raisedBet : hand.bet;
            const amount = this.cost(player, bet);
            if (cost !== amount) throw new GameError('Table badal gaya hai. Dobara chunein.');

            const balance = await this.bank.bet(hand.id, GAME, player.id, amount);
            if (balance === null) throw new GameError('Itne chips nahi hain.');
            player.balance = balance;
            player.staked += amount;
            hand.pot += amount;
            hand.bet = bet;
            this.log(player, action, amount);
            const label = action === 'show' ? 'Show' : action === 'side' ? 'Side show' : raise ? 'Raise' : player.seen ? 'Chaal' : 'Blind';
            player.action = `${label} ₹${amount.toLocaleString('en-IN')}`;

            if (action === 'show') await this.showdown(player, `${player.name} ne show maanga.`);
            else if (hand.pot >= this.boot * POT_LIMIT) await this.showdown(null, 'Pot limit poori ho gayi.');
            else if (target) this.askSide(player, target);
            else this.startTurn(hand.turnIndex + 1);
            this.broadcast();
        });
    }

    // On equal hands the player who asked for the show loses; at the pot limit equal hands split
    async showdown(askedBy, reason) {
        const { active } = this;
        active.forEach(p => {
            p.seen = p.revealed = true;
            p.result = evaluateHand(p.cards);
        });
        const best = Math.max(...active.map(p => p.result.score));
        let winners = active.filter(p => p.result.score === best);
        if (winners.length > 1) winners = winners.filter(p => p !== askedBy);
        await this.finish(winners, reason, winners[0].result.type);
    }

    async finish(winners, reason, handType) {
        const { hand } = this;
        this.phase = 'show';
        this.clearTimer();
        const detail = {
            players: hand.players.map(p => ({ id: p.id, name: p.name, cards: p.cards.map(c => c.name + c.suit), staked: p.staked, packed: p.packed })),
            moves: hand.log, winners: winners.map(p => p.id), reason
        };
        const names = winners.map(p => p.name).join(' aur ');
        for (let attempt = 1; ; attempt++) {
            try {
                const paid = await this.bank.settle(hand.id, GAME, winners.map(p => p.id), detail);
                winners.forEach(p => Object.assign(p, paid.get(String(p.id))));
                hand.message = `${reason} ${names} ne ₹${hand.pot.toLocaleString('en-IN')} jeeta${handType ? ` (${handType})` : ''}.`;
                break;
            } catch (err) {
                console.error(`Could not settle hand ${hand.id} (attempt ${attempt}):`, err.message);
                if (attempt === 5) {
                    // The hand stays open in the database and is refunded at the next start
                    hand.message = 'Server mein dikkat hai. Is hand ke chips wapas kiye jayenge.';
                    break;
                }
                await new Promise(resolve => setTimeout(resolve, this.timing.retry));
            }
        }
        this.setTimer(this.timing.show, () => this.deal());
    }

    close() {
        this.closed = true;
        this.clearTimer();
        return this.queue; // the step already running, if any
    }

    // ---------- What one player may see ----------
    view(viewer) {
        const { hand } = this;
        const current = this.current;
        const myTurn = current === viewer;
        const side = this.phase === 'betting' ? hand.side : null;
        const canSee = p => p.revealed || (p === viewer && p.seen) || (viewer.inHand && p.shownTo === viewer);
        return {
            type: 'state',
            boot: this.boot,
            phase: this.phase,
            handId: hand && hand.id,
            pot: hand ? hand.pot : 0,
            potLimit: this.boot * POT_LIMIT,
            message: hand ? hand.message : '',
            msLeft: Math.max(0, this.deadline - Date.now()),
            balance: viewer.balance,
            players: this.players.map(p => ({
                seat: p.seat, name: p.name, you: p === viewer, offline: p.offline, inHand: p.inHand,
                ...(p.inHand && {
                    seen: p.seen, packed: p.packed, staked: p.staked, won: p.won, action: p.action, turn: p === current,
                    cards: canSee(p) ? p.cards : null,
                    handType: canSee(p) ? evaluateHand(p.cards).type : null
                })
            })),
            canSee: this.isActive(viewer) && !viewer.seen,
            side: side && { from: side.from.name, to: side.to.name, turn: hand.turn, forYou: side.to === viewer },
            options: myTurn ? {
                turn: hand.turn,
                chaal: this.cost(viewer),
                raise: this.raisedBet > hand.bet ? this.cost(viewer, this.raisedBet) : null,
                show: this.active.length === 2 ? this.cost(viewer) : null,
                side: this.sideTarget(viewer) ? this.cost(viewer) : null
            } : null
        };
    }

    broadcast() {
        this.players.forEach(p => this.send(p.id, this.view(p)));
    }
}

module.exports = { TeenPattiTable, GameError, evaluateHand, SEATS, MIN_BALANCE };
