// 13 Card Indian Rummy (points rummy against one bot)

// Finds the arrangement with the least deadwood. `penalty(pure, seq)` is added to the cost
// depending on whether a pure sequence and two sequences were made.
function solveRummyHand(cards, isWild, penalty, pureOnly = false) {
    const wild = cards.map(isWild);
    const melds = [];
    const seen = new Set();

    const addMeld = (indexes, pure, seq) => {
        if (indexes.every(i => wild[i])) return;
        if (pureOnly && !pure) return;
        const mask = indexes.reduce((m, i) => m | (1 << i), 0);
        const key = `${mask}|${pure}|${seq}`;
        if (seen.has(key)) return;
        seen.add(key);
        melds.push({ mask, pure, seq, indexes });
    };

    // Sequences of 3-5 cards (longer ones split into these), at most 2 jokers each. Ace is low or high.
    const buildRun = (suit, rank, left, used, jokers) => {
        if (left === 0) {
            addMeld(used, jokers === 0 ? 1 : 0, 1);
            return;
        }
        const natural = rank === 14 ? 1 : rank;
        cards.forEach((c, i) => {
            if (used.includes(i)) return;
            if (c.suit === suit && c.val.rank === natural) buildRun(suit, rank + 1, left - 1, [...used, i], jokers);
            else if (wild[i] && jokers < 2 && !pureOnly) buildRun(suit, rank + 1, left - 1, [...used, i], jokers + 1);
        });
    };
    for (const suit of ['♠', '♥', '♣', '♦']) {
        for (let len = 3; len <= 5; len++) {
            for (let start = 1; start + len - 1 <= 14; start++) buildRun(suit, start, len, [], 0);
        }
    }

    // Sets of 3-4 cards: same rank, different suits, jokers may fill up to 3
    const wildIdx = cards.map((_, i) => i).filter(i => wild[i]);
    const buildSet = (rank, from, used, suits) => {
        if (used.length >= 3) addMeld(used, 0, 0);
        if (used.length === 2) wildIdx.forEach(w => addMeld([...used, w], 0, 0));
        if (used.length === 1) wildIdx.forEach((w, a) => wildIdx.slice(a + 1).forEach(v => addMeld([...used, w, v], 0, 0)));
        for (let i = from; i < cards.length && used.length < 4; i++) {
            if (!wild[i] && cards[i].val.rank === rank && !suits.includes(cards[i].suit)) {
                buildSet(rank, i + 1, [...used, i], suits + cards[i].suit);
            }
        }
    };
    if (!pureOnly) for (let rank = 1; rank <= 13; rank++) buildSet(rank, 0, [], '');

    const meldsByCard = cards.map((_, i) => melds.filter(m => (m.mask >> i) & 1));
    const memo = new Map();
    const search = (mask, pure, seq) => {
        let anchor = -1;
        for (let i = 0; i < cards.length; i++) {
            if ((mask >> i) & 1 && !wild[i]) { anchor = i; break; }
        }
        if (anchor < 0) return { cost: penalty(pure, seq), meld: null, next: null };
        const key = mask * 6 + pure * 3 + seq;
        if (memo.has(key)) return memo.get(key);

        const skipped = search(mask & ~(1 << anchor), pure, seq);
        let best = { cost: skipped.cost + cards[anchor].val.points, meld: null, next: skipped };
        for (const m of meldsByCard[anchor]) {
            if ((m.mask & mask) !== m.mask) continue;
            const rest = search(mask & ~m.mask, pure | m.pure, Math.min(2, seq + m.seq));
            if (rest.cost < best.cost) best = { cost: rest.cost, meld: m, next: rest };
        }
        memo.set(key, best);
        return best;
    };

    const result = search((1 << cards.length) - 1, 0, 0);
    const found = [];
    for (let node = result; node; node = node.next) if (node.meld) found.push(node.meld);
    return { cost: result.cost, melds: found };
}

class RummyGame {
    constructor() {
        this.pointValue = 2; // ₹2 per point
        this.deck = [];
        this.discardPile = [];
        this.playerCards = [];
        this.botCards = [];
        this.hasPicked = false;
        this.selectedCardIndex = null;
        this.jokerCard = null;
        this.state = 'IDLE'; // 'IDLE', 'PLAYING', 'FINISHED'
        this.isProcessingTurn = false;
        this.botTimeout = null;
        this.groups = {};
    }

    createDeck() {
        const suits = ['♠', '♥', '♣', '♦'];
        const names = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
        const deck = [];
        for (let d = 0; d < 2; d++) {
            suits.forEach(s => names.forEach((name, i) => deck.push({
                suit: s,
                val: { name, rank: i + 1, points: i === 0 || i >= 9 ? 10 : i + 1 },
                id: `${d}-${s}-${name}`
            })));
        }
        return window.fairnessEngine.shuffle(deck, 'rummy');
    }

    init() {
        this.startNewGame();
    }

    startNewGame() {
        if (this.botTimeout) clearTimeout(this.botTimeout);
        const maxLoss = 80 * this.pointValue;
        if (window.appState.wallet < maxLoss) {
            this.state = 'IDLE';
            this.setStatus(`You need at least ₹${maxLoss} to sit at this table.`);
            window.showToast(`Rummy needs a balance of at least ₹${maxLoss}.`, 'error');
            return;
        }
        this.deck = this.createDeck();
        this.jokerCard = this.deck.pop();
        this.discardPile = [this.deck.pop()];

        this.playerCards = [];
        this.botCards = [];
        for (let i = 0; i < 13; i++) {
            this.playerCards.push(this.deck.pop());
            this.botCards.push(this.deck.pop());
        }

        this.sortBySuit();
        this.hasPicked = false;
        this.selectedCardIndex = null;
        this.isProcessingTurn = false;
        this.state = 'PLAYING';

        this.renderTable();
        this.setStatus('Your turn: pick a card from the open or closed deck.');
        window.soundSystem.cardFlip();
    }

    sortBySuit() {
        const suitOrder = { '♠': 1, '♥': 2, '♣': 3, '♦': 4 };
        this.playerCards.sort((a, b) => suitOrder[a.suit] - suitOrder[b.suit] || a.val.rank - b.val.rank);
        this.groups = {};
    }

    // Puts completed sequences and sets first, then the rest by suit
    sortPlayerCards() {
        if (this.playerCards.length === 0) return;
        this.sortBySuit();
        const melds = this.analyzeHand(this.playerCards).melds;
        const ordered = [];
        melds.forEach((m, g) => m.indexes.forEach(i => {
            this.groups[this.playerCards[i].id] = g + 1;
            ordered.push(this.playerCards[i]);
        }));
        this.playerCards.forEach(c => { if (!this.groups[c.id]) ordered.push(c); });
        this.playerCards = ordered;
        this.selectedCardIndex = null;
    }

    isWildJoker(card) {
        return !!this.jokerCard && card.val.rank === this.jokerCard.val.rank;
    }

    // Official count: without a pure sequence every card counts; with only one sequence,
    // only pure sequences are excused. Capped at 80.
    analyzeHand(cards) {
        const isWild = c => this.isWildJoker(c);
        const full = solveRummyHand(cards, isWild, (pure, seq) => (pure && seq >= 2 ? 0 : Infinity));
        if (full.cost !== Infinity) {
            return { hasPureSeq: true, hasTwoSeqs: true, points: Math.min(80, full.cost), isValid: full.cost === 0, melds: full.melds };
        }
        const single = solveRummyHand(cards, isWild, pure => (pure ? 0 : Infinity), true);
        if (single.cost !== Infinity) {
            return { hasPureSeq: true, hasTwoSeqs: false, points: Math.min(80, single.cost), isValid: false, melds: single.melds };
        }
        const total = cards.reduce((s, c) => s + (isWild(c) ? 0 : c.val.points), 0);
        return { hasPureSeq: false, hasTwoSeqs: false, points: Math.min(80, total), isValid: false, melds: [] };
    }

    refillClosedDeck() {
        if (this.deck.length > 0) return true;
        if (this.discardPile.length <= 1) return false;
        const topCard = this.discardPile.pop();
        this.deck = window.fairnessEngine.shuffle(this.discardPile, 'rummy-reshuffle');
        this.discardPile = [topCard];
        return true;
    }

    canPick() {
        if (this.state !== 'PLAYING') {
            window.showToast('This hand is over. Press New Game.', 'info');
            return false;
        }
        if (this.isProcessingTurn) return false;
        if (this.hasPicked) {
            window.showToast('You already picked a card. Select one to discard.', 'warning');
            return false;
        }
        return true;
    }

    takeCard(card) {
        this.playerCards.push(card);
        this.hasPicked = true;
        window.soundSystem.cardFlip();
        this.renderTable();
        this.setStatus('Select one card, then discard it or declare.');
    }

    pickFromClosed() {
        if (!this.canPick()) return;
        if (!this.refillClosedDeck()) {
            window.showToast('No cards left. Starting a fresh hand.', 'info');
            this.startNewGame();
            return;
        }
        this.takeCard(this.deck.pop());
    }

    pickFromOpen() {
        if (!this.canPick() || this.discardPile.length === 0) return;
        this.takeCard(this.discardPile.pop());
    }

    selectCard(idx) {
        if (this.state !== 'PLAYING') return;
        this.selectedCardIndex = (this.selectedCardIndex === idx) ? null : idx;
        window.soundSystem.click();
        this.renderTable();
    }

    discardCard() {
        if (this.state !== 'PLAYING' || this.isProcessingTurn) return;
        if (!this.hasPicked) {
            window.showToast('Pick a card from the open or closed deck first.', 'warning');
            return;
        }
        if (this.selectedCardIndex === null) {
            window.showToast('Select a card from your hand to discard.', 'warning');
            return;
        }

        this.discardPile.push(this.playerCards.splice(this.selectedCardIndex, 1)[0]);
        this.selectedCardIndex = null;
        this.hasPicked = false;
        this.isProcessingTurn = true;
        window.soundSystem.cardFlip();

        this.renderTable();
        this.setStatus('Arjun (bot) is playing...');
        this.botTimeout = setTimeout(() => this.botPlayTurn(), 900);
    }

    // Best 13 cards the bot can keep out of 14
    botBestDiscard(cards) {
        let best = null;
        cards.forEach((card, idx) => {
            if (this.isWildJoker(card)) return;
            const rest = cards.filter((_, i) => i !== idx);
            const { cost } = solveRummyHand(rest, c => this.isWildJoker(c), (pure, seq) => (pure ? 0 : 25) + (seq >= 2 ? 0 : 15));
            // On equal deadwood, keep cards that have a neighbour to build on
            const links = rest.filter(o => o.val.rank === card.val.rank || (o.suit === card.suit && Math.abs(o.val.rank - card.val.rank) <= 2)).length;
            const score = cost + links * 1.5;
            if (!best || score < best.score) best = { idx, score, cost };
        });
        return best;
    }

    botPlayTurn() {
        if (this.state !== 'PLAYING') return;
        const open = this.discardPile[this.discardPile.length - 1];
        const current = solveRummyHand(this.botCards, c => this.isWildJoker(c), (pure, seq) => (pure ? 0 : 25) + (seq >= 2 ? 0 : 15)).cost;
        const withOpen = this.botBestDiscard([...this.botCards, open]);
        const tookOpen = this.isWildJoker(open) || (withOpen && withOpen.cost < current - 5);

        if (tookOpen) {
            this.botCards.push(this.discardPile.pop());
        } else if (this.refillClosedDeck()) {
            this.botCards.push(this.deck.pop());
        }

        const pick = this.botBestDiscard(this.botCards);
        const discarded = this.botCards.splice(pick ? pick.idx : 0, 1)[0];
        this.discardPile.push(discarded);
        window.soundSystem.cardFlip();
        this.isProcessingTurn = false;

        if (pick && pick.cost === 0) {
            this.finishBotWin();
            return;
        }
        this.renderTable();
        this.setStatus(`Arjun ${tookOpen ? 'took the open card and ' : ''}discarded ${discarded.val.name}${discarded.suit}. Your turn: pick a card.`);
    }

    finishBotWin() {
        const points = this.analyzeHand(this.playerCards).points;
        const loss = points * this.pointValue;
        this.state = 'FINISHED';
        window.appState.deductWallet(loss);
        window.fairnessEngine.recordBet('Rummy', loss, 0, 0);
        window.soundSystem.lose();
        this.renderTable();
        this.setStatus(`Arjun declared a valid hand. You had ${points} points and lost ₹${loss}.`);
        window.showToast(`Arjun declared. You lost ₹${loss}.`, 'error');
    }

    declareShow() {
        if (this.state !== 'PLAYING' || this.isProcessingTurn) return;
        if (!this.hasPicked) {
            window.showToast('Pick a card first, then select one to finish with.', 'warning');
            return;
        }
        if (this.selectedCardIndex === null) {
            window.showToast('Select the card you want to discard before declaring.', 'warning');
            return;
        }

        this.discardPile.push(this.playerCards.splice(this.selectedCardIndex, 1)[0]);
        this.selectedCardIndex = null;
        this.hasPicked = false;
        this.state = 'FINISHED';

        const maxLoss = 80 * this.pointValue;
        if (this.analyzeHand(this.playerCards).isValid) {
            const points = this.analyzeHand(this.botCards).points;
            const winAmount = points * this.pointValue;
            window.appState.addWallet(winAmount);
            window.fairnessEngine.recordBet('Rummy', 0, 0, winAmount);
            window.soundSystem.win();
            this.sortPlayerCards();
            this.setStatus(`Valid declaration! Arjun had ${points} points. You won ₹${winAmount.toLocaleString()}.`);
            window.showToast(`Valid show! You won ₹${winAmount.toLocaleString()}.`, 'success');
        } else {
            window.appState.deductWallet(maxLoss);
            window.fairnessEngine.recordBet('Rummy', maxLoss, 0, 0);
            window.soundSystem.lose();
            this.setStatus(`Wrong show: all 13 cards must be in sequences or sets, with one pure and one more sequence. Penalty ₹${maxLoss}.`);
            window.showToast(`Invalid declaration. Penalty ₹${maxLoss}.`, 'error');
        }
        this.renderTable();
    }

    setStatus(text) {
        const el = document.getElementById('rummy-status-text');
        if (el) el.textContent = text;
    }

    renderCardHTML(card, isSelected = false) {
        const isRed = card.suit === '♥' || card.suit === '♦';
        const isJoker = this.isWildJoker(card);
        return `
            <div class="rummy-card ${isRed ? 'card-red' : 'card-black'} ${isSelected ? 'selected-card' : ''} ${isJoker ? 'joker-highlight' : ''}">
                <div class="rc-corner">${card.val.name}<span>${card.suit}</span></div>
                <div class="rc-center">${isJoker ? '★' : card.suit}</div>
                <div class="rc-corner bottom">${card.val.name}</div>
            </div>
        `;
    }

    renderMiniCard(id, card) {
        const el = document.getElementById(id);
        if (!el) return;
        const isRed = card && (card.suit === '♥' || card.suit === '♦');
        el.className = `mini-card ${isRed ? 'card-red' : 'card-black'}`;
        el.innerHTML = card ? `<span>${card.val.name}</span><span>${card.suit}</span>` : '<span>–</span>';
    }

    renderTable() {
        this.renderMiniCard('rummy-joker-card', this.jokerCard);
        this.renderMiniCard('rummy-open-top', this.discardPile[this.discardPile.length - 1]);

        const closedCount = document.getElementById('rummy-closed-count');
        if (closedCount) closedCount.textContent = `${this.deck.length} cards`;

        const meldsEl = document.getElementById('rummy-melds-info');
        if (meldsEl) {
            const info = this.analyzeHand(this.playerCards);
            const flag = (ok, label) => `<span class="meld-flag ${ok ? 'ok' : ''}">${label}</span>`;
            meldsEl.innerHTML = `${flag(info.hasPureSeq, 'Pure sequence')}${flag(info.hasTwoSeqs, 'Second sequence')}<span>Points left: <strong>${info.points}</strong></span>`;
        }

        const botEl = document.getElementById('rummy-bot-hand');
        if (botEl) {
            const finished = this.state === 'FINISHED';
            botEl.hidden = !finished;
            if (finished) {
                const melds = this.analyzeHand(this.botCards).melds.map(m => m.indexes.map(i => this.botCards[i]));
                const grouped = melds.flat();
                const loose = this.botCards.filter(c => !grouped.includes(c)).sort((a, b) => a.suit.localeCompare(b.suit) || a.val.rank - b.val.rank);
                const html = card => `<div class="mini-card ${card.suit === '♥' || card.suit === '♦' ? 'card-red' : 'card-black'}"><span>${card.val.name}</span><span>${card.suit}</span></div>`;
                botEl.innerHTML = '<p>Arjun\'s cards</p>' + [...melds, loose].filter(g => g.length).map(g => `<div class="bot-meld">${g.map(html).join('')}</div>`).join('');
            }
        }

        const tray = document.getElementById('rummy-player-cards');
        if (tray) {
            tray.innerHTML = this.playerCards.map((card, idx) => {
                const prev = this.playerCards[idx - 1];
                const gap = prev && this.groups[prev.id] !== this.groups[card.id];
                return `
                    <div class="rummy-card-wrapper ${gap ? 'group-start' : ''}" onclick="window.rummyGame.selectCard(${idx})">
                        ${this.renderCardHTML(card, this.selectedCardIndex === idx)}
                    </div>
                `;
            }).join('');
        }
    }

    destroy() {
        if (this.botTimeout) clearTimeout(this.botTimeout);
        this.state = 'FINISHED';
    }
}

window.RummyGame = RummyGame;
