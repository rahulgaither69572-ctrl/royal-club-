// One 3 Patti table for 2 to 5 real players. All rules, cards and money are decided here;
// a browser only ever receives its own cards until a show.
const { Table, GameError, shuffle, chips } = require('./table');

const POT_LIMIT = 60;    // boots: the cards open when the pot reaches this
const MAX_BET = 16;      // boots: highest blind bet
const MIN_BALANCE = 80;  // boots: enough to finish any hand, so nobody is pushed out for lack of chips
const NAMES = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

function shuffledDeck() {
    const deck = [];
    for (const suit of ['♠', '♥', '♣', '♦']) {
        for (let rank = 2; rank <= 14; rank++) deck.push({ suit, rank, name: NAMES[rank] || String(rank) });
    }
    return shuffle(deck);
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

class TeenPattiTable extends Table {
    static GAME = 'teen_patti';
    static SEATS = 5;
    static TIMING = { turn: 25000, side: 12000 };
    static entry(boot) { return boot * MIN_BALANCE; }
    static ante(boot) { return boot; }

    get boot() { return this.stake; }
    deck() { return shuffledDeck(); }

    // ---------- Hand ----------
    startHand(id, players) {
        const deck = this.deck();
        players.forEach(p => Object.assign(p, {
            cards: [deck.pop(), deck.pop(), deck.pop()], seen: false, packed: false, revealed: false, shownTo: null, staked: this.boot
        }));
        this.hand = { id, players, pot: this.boot * players.length, bet: this.boot, turnIndex: 0, turn: 0, side: null, log: [], message: '' };
        this.phase = 'betting';
        this.startTurn(0);
    }

    abandon(player) { return this.fold(player, 'Left'); }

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

            const balance = await this.bank.bet(hand.id, this.game, player.id, amount);
            if (balance === null) throw new GameError('Itne chips nahi hain.');
            player.balance = balance;
            player.staked += amount;
            hand.pot += amount;
            hand.bet = bet;
            this.log(player, action, amount);
            const label = action === 'show' ? 'Show' : action === 'side' ? 'Side show' : raise ? 'Raise' : player.seen ? 'Chaal' : 'Blind';
            player.action = `${label} ${chips(amount)}`;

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
        const detail = {
            players: hand.players.map(p => ({ id: p.id, name: p.name, cards: p.cards.map(c => c.name + c.suit), staked: p.staked, packed: p.packed })),
            moves: hand.log, winners: winners.map(p => p.id), reason
        };
        const names = winners.map(p => p.name).join(' aur ');
        hand.message = `${reason} ${names} ne ${chips(hand.pot)} jeeta${handType ? ` (${handType})` : ''}.`;
        await this.settle(detail, stakes => {
            const pot = [...stakes.values()].reduce((sum, staked) => sum + staked, 0);
            const share = Math.floor(pot / winners.length);
            // Odd chips go to the first winner
            return winners.map((p, i) => ({ id: p.id, won: share + (i === 0 ? pot - share * winners.length : 0) }));
        });
    }

    // ---------- What one player may see ----------
    view(viewer) {
        const { hand } = this;
        const current = this.current;
        const myTurn = current === viewer;
        const side = this.phase === 'betting' ? hand.side : null;
        const canSee = p => p.revealed || (p === viewer && p.seen) || (viewer.inHand && p.shownTo === viewer);
        return {
            ...this.baseView(viewer),
            pot: hand ? hand.pot : 0,
            potLimit: this.boot * POT_LIMIT,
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
}

module.exports = { TeenPattiTable, evaluateHand, MIN_BALANCE };
