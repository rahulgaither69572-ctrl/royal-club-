// 13 Card Indian Rummy Game Logic (Pure Sequence + 2nd Sequence + Wild Joker + Deadwood Analyzer)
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
        this.state = 'IDLE'; // 'PLAYING', 'FINISHED'
        this.isProcessingTurn = false;
        this.botTimeout = null;
    }

    createDeck() {
        const suits = ['♠', '♥', '♣', '♦'];
        const values = [
            { name: 'A', rank: 1, points: 10 },
            { name: '2', rank: 2, points: 2 },
            { name: '3', rank: 3, points: 3 },
            { name: '4', rank: 4, points: 4 },
            { name: '5', rank: 5, points: 5 },
            { name: '6', rank: 6, points: 6 },
            { name: '7', rank: 7, points: 7 },
            { name: '8', rank: 8, points: 8 },
            { name: '9', rank: 9, points: 9 },
            { name: '10', rank: 10, points: 10 },
            { name: 'J', rank: 11, points: 10 },
            { name: 'Q', rank: 12, points: 10 },
            { name: 'K', rank: 13, points: 10 }
        ];

        let deck = [];
        for (let d = 0; d < 2; d++) {
            suits.forEach(s => values.forEach(v => deck.push({ suit: s, val: v, id: `${d}-${s}-${v.name}` })));
        }
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }
        return deck;
    }

    init() {
        this.startNewGame();
    }

    startNewGame() {
        if (this.botTimeout) clearTimeout(this.botTimeout);
        this.deck = this.createDeck();
        this.jokerCard = this.deck.pop();
        this.discardPile = [this.deck.pop()];

        this.playerCards = [];
        this.botCards = [];
        for (let i = 0; i < 13; i++) {
            this.playerCards.push(this.deck.pop());
            this.botCards.push(this.deck.pop());
        }

        this.sortPlayerCards();
        this.hasPicked = false;
        this.selectedCardIndex = null;
        this.isProcessingTurn = false;
        this.state = 'PLAYING';

        this.renderTable();
        this.setStatus("Your Turn: Pick 1 card from Open Deck or Closed Deck.");
        window.soundSystem.cardFlip();
        window.showToast("New Rummy Hand! Form at least 1 Pure Seq + 1 2nd Seq to Declare.", "info");
    }

    sortPlayerCards() {
        const suitOrder = { '♠': 1, '♥': 2, '♣': 3, '♦': 4 };
        this.playerCards.sort((a, b) => {
            if (suitOrder[a.suit] !== suitOrder[b.suit]) {
                return suitOrder[a.suit] - suitOrder[b.suit];
            }
            return a.val.rank - b.val.rank;
        });
    }

    isWildJoker(card) {
        return this.jokerCard && card.val.rank === this.jokerCard.val.rank;
    }

    pickFromClosed() {
        if (this.state !== 'PLAYING' || this.isProcessingTurn) return;
        if (this.hasPicked) {
            window.showToast("You already picked a card! Select a card and tap 'Discard'.", "warning");
            return;
        }
        if (this.deck.length === 0) {
            if (this.discardPile.length <= 1) {
                window.showToast("No cards left in decks! Starting fresh hand.", "info");
                this.startNewGame();
                return;
            }
            window.showToast("Reshuffling Open Deck into Closed Deck...", "info");
            const topCard = this.discardPile.pop();
            this.deck = this.discardPile.splice(0);
            for (let i = this.deck.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
            }
            this.discardPile = [topCard];
        }

        const card = this.deck.pop();
        this.playerCards.push(card);
        this.hasPicked = true;
        window.soundSystem.cardFlip();
        this.renderTable();
        this.setStatus("Card picked! Select 1 card and tap 'Discard Selected Card'.");
    }

    pickFromOpen() {
        if (this.state !== 'PLAYING' || this.isProcessingTurn) return;
        if (this.hasPicked) {
            window.showToast("You already picked a card! Select a card to discard.", "warning");
            return;
        }
        if (this.discardPile.length === 0) return;

        const card = this.discardPile.pop();
        this.playerCards.push(card);
        this.hasPicked = true;
        window.soundSystem.cardFlip();
        this.renderTable();
        this.setStatus("Card picked from Open deck! Select 1 card to discard.");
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
            window.showToast("Pick 1 card from Open or Closed Deck first!", "warning");
            return;
        }
        if (this.selectedCardIndex === null || this.selectedCardIndex >= this.playerCards.length) {
            window.showToast("Click a card from your hand first to select it for discard!", "warning");
            return;
        }

        const discarded = this.playerCards.splice(this.selectedCardIndex, 1)[0];
        this.discardPile.push(discarded);
        this.selectedCardIndex = null;
        this.hasPicked = false;
        this.isProcessingTurn = true;
        window.soundSystem.cardFlip();

        this.renderTable();
        this.setStatus("Opponent 'Arjun' is playing his turn...");

        this.botTimeout = setTimeout(() => {
            if (this.state !== 'PLAYING') return;
            this.botPlayTurn();
        }, 1000);
    }

    botPlayTurn() {
        let pickedFromOpen = false;
        // Smart Bot AI: Check if top open card helps form a pair or sequence
        if (this.discardPile.length > 0) {
            const topOpen = this.discardPile[this.discardPile.length - 1];
            const helpsSeq = this.botCards.some(c => c.suit === topOpen.suit && Math.abs(c.val.rank - topOpen.val.rank) <= 2);
            const helpsSet = this.botCards.filter(c => c.val.rank === topOpen.val.rank).length >= 2;
            if (helpsSeq || helpsSet || this.isWildJoker(topOpen)) {
                this.botCards.push(this.discardPile.pop());
                pickedFromOpen = true;
            }
        }
        if (!pickedFromOpen && this.deck.length > 0) {
            this.botCards.push(this.deck.pop());
        }

        // Discard highest-point card that isn't a Wild Joker or part of a near-sequence
        let worstIdx = 0;
        let worstScore = -1;
        this.botCards.forEach((c, idx) => {
            if (this.isWildJoker(c)) return;
            const hasNeighbor = this.botCards.some((o, j) => j !== idx && ((o.suit === c.suit && Math.abs(o.val.rank - c.val.rank) <= 1) || o.val.rank === c.val.rank));
            const score = c.val.points + (hasNeighbor ? 0 : 20);
            if (score > worstScore) {
                worstScore = score;
                worstIdx = idx;
            }
        });

        const botDisc = this.botCards.splice(worstIdx, 1)[0];
        this.discardPile.push(botDisc);
        window.soundSystem.cardFlip();

        this.isProcessingTurn = false;
        this.renderTable();
        this.setStatus("Your Turn: Pick 1 card from Open Deck or Closed Deck.");
        window.showToast(`Arjun ${pickedFromOpen ? 'picked Open & ' : ''}discarded ${botDisc.val.name}${botDisc.suit}`, "info");
    }

    // Authentic Indian Rummy Hand Analyzer (Pure Sequence + Impure Sequence + Sets)
    analyzeHand(cards) {
        const remaining = cards.map((c, idx) => ({ ...c, _idx: idx }));
        const used = new Set();
        let pureSequences = 0;
        let impureSequences = 0;
        let sets = 0;

        // 1. Find Pure Sequences first (3+ consecutive same suit, no wild joker substitution needed)
        const suits = ['♠', '♥', '♣', '♦'];
        for (const s of suits) {
            let suitCards = remaining
                .filter(c => c.suit === s && !used.has(c._idx))
                .sort((a, b) => a.val.rank - b.val.rank);

            // Deduplicate ranks for sequence scan
            const byRank = {};
            suitCards.forEach(c => { if (!byRank[c.val.rank]) byRank[c.val.rank] = c; });
            // Check A-2-3..Q-K-A
            const ranks = Object.keys(byRank).map(Number).sort((a, b) => a - b);
            if (ranks.includes(1) && ranks.includes(12) && ranks.includes(13)) {
                [12, 13, 1].forEach(r => used.add(byRank[r]._idx));
                pureSequences++;
            } else {
                for (let i = 0; i <= ranks.length - 3; i++) {
                    if (ranks[i] + 1 === ranks[i + 1] && ranks[i + 1] + 1 === ranks[i + 2]) {
                        [ranks[i], ranks[i + 1], ranks[i + 2]].forEach(r => used.add(byRank[r]._idx));
                        pureSequences++;
                        break;
                    }
                }
            }
        }

        // Count unused Wild Jokers
        let wilds = remaining.filter(c => !used.has(c._idx) && this.isWildJoker(c));

        // 2. Find Impure Sequences (same suit with 1 gap filled by Wild Joker)
        for (const s of suits) {
            const avail = remaining
                .filter(c => c.suit === s && !used.has(c._idx) && !this.isWildJoker(c))
                .sort((a, b) => a.val.rank - b.val.rank);
            if (avail.length >= 2 && wilds.length >= 1) {
                for (let i = 0; i < avail.length - 1; i++) {
                    const diff = avail[i + 1].val.rank - avail[i].val.rank;
                    if (diff === 1 || diff === 2) {
                        used.add(avail[i]._idx);
                        used.add(avail[i + 1]._idx);
                        const w = wilds.pop();
                        used.add(w._idx);
                        impureSequences++;
                        break;
                    }
                }
            }
        }

        // 3. Find Sets (3+ same rank, different suits, optionally completed with wild joker)
        const rankGroups = {};
        remaining.filter(c => !used.has(c._idx) && !this.isWildJoker(c)).forEach(c => {
            if (!rankGroups[c.val.rank]) rankGroups[c.val.rank] = [];
            if (!rankGroups[c.val.rank].some(x => x.suit === c.suit)) {
                rankGroups[c.val.rank].push(c);
            }
        });
        for (const r in rankGroups) {
            const grp = rankGroups[r];
            if (grp.length >= 3) {
                grp.slice(0, 3).forEach(c => used.add(c._idx));
                sets++;
            } else if (grp.length === 2 && wilds.length >= 1) {
                grp.forEach(c => used.add(c._idx));
                used.add(wilds.pop()._idx);
                sets++;
            }
        }

        // Calculate remaining ungrouped deadwood points (capped at 80)
        let points = 0;
        remaining.forEach(c => {
            if (!used.has(c._idx) && !this.isWildJoker(c)) {
                points += c.val.points;
            }
        });

        const hasPureSeq = pureSequences >= 1;
        const hasTwoSeqs = (pureSequences + impureSequences) >= 2;
        const isValid = hasPureSeq && hasTwoSeqs;

        return {
            pureSequences,
            impureSequences,
            sets,
            points: Math.min(80, points),
            hasPureSeq,
            hasTwoSeqs,
            isValid
        };
    }

    declareShow() {
        if (this.state !== 'PLAYING' || this.isProcessingTurn) return;

        if (this.playerCards.length === 14) {
            if (this.selectedCardIndex !== null && this.selectedCardIndex < this.playerCards.length) {
                const finishedCard = this.playerCards.splice(this.selectedCardIndex, 1)[0];
                this.discardPile.push(finishedCard);
                this.selectedCardIndex = null;
                this.hasPicked = false;
            } else {
                window.showToast("Select 1 card to discard to Finish slot before declaring!", "warning");
                return;
            }
        }

        if (this.playerCards.length !== 13) {
            window.showToast("You need 13 cards in hand to declare!", "warning");
            return;
        }

        const analysis = this.analyzeHand(this.playerCards);
        if (analysis.isValid) {
            const winPoints = Math.max(20, 80 - analysis.points);
            const winAmount = winPoints * this.pointValue;
            this.state = 'FINISHED';
            window.appState.addWallet(winAmount);
            window.soundSystem.win();
            this.setStatus(`🎉 VALID DECLARATION! Pure Seq: ${analysis.pureSequences} | Total Seq: ${analysis.pureSequences + analysis.impureSequences}. Won ₹${winAmount.toLocaleString()}!`);
            window.showToast(`🎉 Valid Rummy Show! You Won ₹${winAmount.toLocaleString()}!`, "success");
        } else {
            const penalty = 80 * this.pointValue;
            window.appState.deductWallet(penalty);
            window.soundSystem.lose();
            this.setStatus(`WRONG SHOW! Need 1 Pure Seq + 1 2nd Seq. Penalty (-₹${penalty}).`);
            window.showToast(`Invalid Declaration! Need at least 2 Sequences (1 Pure). Penalty ₹${penalty}.`, "error");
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
                <div class="rc-center">${isJoker ? '🃏' : card.suit}</div>
                <div class="rc-corner bottom">${card.val.name}</div>
            </div>
        `;
    }

    renderTable() {
        const jokerEl = document.getElementById('rummy-joker-card');
        if (jokerEl && this.jokerCard) {
            const isRed = this.jokerCard.suit === '♥' || this.jokerCard.suit === '♦';
            jokerEl.className = `mini-card ${isRed ? 'card-red' : 'card-black'}`;
            jokerEl.innerHTML = `<span>${this.jokerCard.val.name}</span><span>${this.jokerCard.suit}</span>`;
        }

        const closedCount = document.getElementById('rummy-closed-count');
        if (closedCount) closedCount.textContent = `${this.deck.length} cards`;

        const openEl = document.getElementById('rummy-open-top');
        if (openEl) {
            if (this.discardPile.length > 0) {
                const top = this.discardPile[this.discardPile.length - 1];
                const isRed = top.suit === '♥' || top.suit === '♦';
                openEl.className = `mini-card ${isRed ? 'card-red' : 'card-black'}`;
                openEl.innerHTML = `<span>${top.val.name}</span><span>${top.suit}</span>`;
            } else {
                openEl.className = `mini-card`;
                openEl.innerHTML = `<span>Empty</span>`;
            }
        }

        const meldsEl = document.getElementById('rummy-melds-info');
        if (meldsEl && this.playerCards.length >= 13) {
            const info = this.analyzeHand(this.playerCards.slice(0, 13));
            meldsEl.innerHTML = `Pure Seq: ${info.hasPureSeq ? '✅' : '❌'} | 2nd Seq: ${info.hasTwoSeqs ? '✅' : '❌'} | Sets: ${info.sets} | Deadwood: <strong style="color:#ffd700;">${info.points} pts</strong>`;
        }

        const pCardsContainer = document.getElementById('rummy-player-cards');
        if (pCardsContainer) {
            pCardsContainer.innerHTML = this.playerCards.map((card, idx) => `
                <div class="rummy-card-wrapper" onclick="window.rummyGame.selectCard(${idx})">
                    ${this.renderCardHTML(card, this.selectedCardIndex === idx)}
                </div>
            `).join('');
        }
    }

    destroy() {
        if (this.botTimeout) clearTimeout(this.botTimeout);
        this.isProcessingTurn = false;
    }
}

window.RummyGame = RummyGame;
