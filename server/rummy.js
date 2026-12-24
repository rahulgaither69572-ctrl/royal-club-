// One 13-card points Rummy table for 2 to 6 real players, with two decks and a wild joker rank.
// All rules, cards and money are decided here. A browser only receives its own cards until the hand ends.
const { Table, GameError, shuffle, chips } = require('./table');
const { analyzeRummyHand } = require('../games/rummyHand');

const MAX_POINTS = 80;
const FIRST_DROP = 20;   // before the player's first pick
const MIDDLE_DROP = 40;
const MIN_LOSS = 2;      // for a player whose cards were complete but who did not declare first
const MAX_MISSED = 2;    // turns missed in a row before the player is dropped

function shuffledDeck() {
    const names = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const deck = [];
    for (let d = 0; d < 2; d++) {
        for (const suit of ['♠', '♥', '♣', '♦']) {
            names.forEach((name, i) => deck.push({ id: `${d}${suit}${name}`, suit, name, rank: i + 1, points: i === 0 || i >= 9 ? 10 : i + 1 }));
        }
    }
    return shuffle(deck);
}

const label = card => card.name + card.suit;

class RummyTable extends Table {
    static GAME = 'rummy';
    static SEATS = 6;
    static TIMING = { turn: 30000, show: 15000 };
    // The most a hand can cost is held from everyone at the start, so the winner is always paid
    static entry(pointValue) { return pointValue * MAX_POINTS; }
    static ante(pointValue) { return pointValue * MAX_POINTS; }

    deck() { return shuffledDeck(); }

    startHand(id, players) {
        const deck = this.deck();
        players.forEach(p => Object.assign(p, {
            cards: Array.from({ length: 13 }, () => deck.pop()),
            out: false, revealed: false, points: 0, hasPlayed: false, missed: 0
        }));
        this.hand = {
            id, players, joker: deck.pop(), open: [deck.pop()], stock: deck,
            turnIndex: 0, turn: 0, picked: null, fromOpen: false, winner: null, log: [], message: ''
        };
        this.phase = 'playing';
        this.startTurn(0);
    }

    isActive(player) {
        return this.phase === 'playing' && this.hand.players.includes(player) && !player.out;
    }

    get active() { return this.hand.players.filter(p => !p.out); }
    get current() { return this.phase === 'playing' ? this.hand.players[this.hand.turnIndex] : null; }

    log(player, move, card) {
        this.hand.log.push({ player: player.id, move, ...(card && { card: label(card) }) });
    }

    startTurn(index) {
        const { hand } = this;
        while (hand.players[index % hand.players.length].out) index++;
        Object.assign(hand, { turnIndex: index % hand.players.length, picked: null, fromOpen: false });
        hand.turn++;
        this.setTimer(this.timing.turn, async () => {
            await this.missTurn(this.current);
            this.broadcast();
        });
    }

    nextTurn() { this.startTurn(this.hand.turnIndex + 1); }

    // The first missed turn is played for the player: the drawn card goes straight to the open pile
    async missTurn(player) {
        if (++player.missed >= MAX_MISSED) {
            player.idle = true;
            return this.dropOut(player, this.dropPoints(player), 'Time up');
        }
        if (!this.hand.picked) this.pick(player, 'closed');
        this.discard(player, this.hand.picked);
        player.action = 'Time up';
        this.nextTurn();
    }

    // ---------- Moves ----------
    pick(player, from) {
        const { hand } = this;
        if (from === 'closed' && hand.stock.length === 0) {
            // With two decks and at most six players the open pile always has cards to reuse
            const top = hand.open.pop();
            hand.stock = shuffle(hand.open);
            hand.open = [top];
        }
        hand.picked = (from === 'open' ? hand.open : hand.stock).pop();
        hand.fromOpen = from === 'open';
        player.cards.push(hand.picked);
        player.hasPlayed = true;
        player.action = from === 'open' ? `${label(hand.picked)} uthaya` : 'Closed se uthaya';
        this.log(player, `pick ${from}`, hand.picked);
    }

    discard(player, card) {
        player.cards.splice(player.cards.indexOf(card), 1);
        this.hand.open.push(card);
        player.action = `${label(card)} phenka`;
        this.log(player, 'discard', card);
    }

    dropPoints(player) { return player.hasPlayed ? MIDDLE_DROP : FIRST_DROP; }

    abandon(player) { return this.dropOut(player, this.dropPoints(player), 'Left'); }

    // Takes a player out of the hand with a fixed loss, and gives the rest of the held chips back at once
    async dropOut(player, points, action) {
        const { hand } = this;
        const wasTurn = this.current === player;
        player.out = true;
        player.points = points;
        player.action = action;
        this.log(player, action.toLowerCase());
        // A player who leaves in the middle of a turn must not take the open card along
        if (wasTurn && hand.fromOpen && player.cards.includes(hand.picked)) {
            player.cards.splice(player.cards.indexOf(hand.picked), 1);
            hand.open.push(hand.picked);
        }
        const rest = (MAX_POINTS - points) * this.stake;
        if (rest > 0) {
            try {
                player.balance = await this.bank.giveBack(hand.id, this.game, player.id, rest);
            } catch (err) {
                console.error('Could not give chips back yet, the end of the hand will:', err.message);
            }
        }
        if (this.active.length === 1) return this.finish(this.active[0], 'Baaki sab bahar ho gaye.');
        if (wasTurn) this.nextTurn();
    }

    async finish(winner, reason) {
        const { hand } = this;
        const declared = this.active.length > 1;
        if (declared) {
            for (const p of this.active) {
                p.revealed = true;
                if (p !== winner) p.points = Math.max(MIN_LOSS, analyzeRummyHand(p.cards, hand.joker).points);
            }
        }
        hand.winner = winner;
        const loss = p => (p === winner ? 0 : p.points * this.stake);
        const total = hand.players.reduce((sum, p) => sum + loss(p), 0);
        hand.message = `${reason} ${winner.name} ne ${chips(total)} jeete.`;
        const detail = {
            joker: label(hand.joker), winner: winner.id, reason, moves: hand.log,
            players: hand.players.map(p => ({ id: p.id, name: p.name, cards: p.cards.map(label), points: p.points, lost: loss(p) }))
        };
        await this.settle(detail, stakes => hand.players.map(p => ({
            id: p.id,
            returned: stakes.get(p.id) - loss(p),
            won: p === winner ? total : 0
        })));
    }

    // turn is the number the player saw when pressing the button; a mismatch means the table has moved on
    act(userId, { action, turn, from, card: cardId }) {
        return this.run(async () => {
            const player = this.find(userId);
            if (!player || !this.isActive(player)) throw new GameError('Aap is hand mein nahi hain.');
            const { hand } = this;
            if (this.current !== player || turn !== hand.turn) throw new GameError('Abhi aapki baari nahi hai.');

            if (action === 'pick') {
                if (hand.picked) throw new GameError('Aap card utha chuke hain. Ab ek card phenkein.');
                if (from !== 'open' && from !== 'closed') throw new GameError('Galat move.');
                this.pick(player, from);
            } else if (action === 'drop') {
                if (hand.picked) throw new GameError('Drop sirf card uthane se pehle ho sakta hai.');
                player.missed = 0;
                await this.dropOut(player, this.dropPoints(player), 'Dropped');
            } else if (action === 'discard' || action === 'declare') {
                if (!hand.picked) throw new GameError('Pehle ek card uthayein.');
                const card = player.cards.find(c => c.id === cardId);
                if (!card) throw new GameError('Yeh card aapke paas nahi hai.');
                if (hand.fromOpen && card === hand.picked) throw new GameError('Open se uthaya card usi baari mein nahi phenk sakte.');
                player.missed = 0;
                this.discard(player, card);
                if (action === 'discard') {
                    this.nextTurn();
                } else {
                    this.log(player, 'declare');
                    if (analyzeRummyHand(player.cards, hand.joker).isValid) await this.finish(player, `${player.name} ne sahi declare kiya.`);
                    else await this.dropOut(player, MAX_POINTS, 'Galat declare');
                }
            } else {
                throw new GameError('Galat move.');
            }
            this.broadcast();
        });
    }

    // ---------- What one player may see ----------
    view(viewer) {
        const { hand } = this;
        const current = this.current;
        const playing = !!hand && this.isActive(viewer);
        return {
            ...this.baseView(viewer),
            joker: hand && hand.joker,
            open: hand ? hand.open[hand.open.length - 1] || null : null,
            stock: hand ? hand.stock.length : 0,
            cards: viewer.inHand ? viewer.cards : [],
            players: this.players.map(p => ({
                seat: p.seat, name: p.name, you: p === viewer, offline: p.offline, inHand: p.inHand,
                ...(p.inHand && {
                    out: p.out, action: p.action, turn: p === current, won: p.won, points: p.points,
                    lost: hand.winner === p ? 0 : p.points * this.stake,
                    cards: p.revealed ? p.cards : null
                })
            })),
            leaveCost: playing ? this.dropPoints(viewer) * this.stake : 0,
            options: current === viewer ? {
                turn: hand.turn,
                picked: hand.picked && hand.picked.id,
                blocked: hand.fromOpen ? hand.picked.id : null // the open card just taken may not be discarded
            } : null
        };
    }
}

module.exports = { RummyTable };
