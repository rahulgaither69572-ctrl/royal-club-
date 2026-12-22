// Andar Bahar Game Logic (Authentic Red/Black First-Deal Rule)
class AndarBaharGame {
    constructor() {
        this.state = 'BETTING'; // 'BETTING', 'DEALING', 'FINISHED'
        this.jokerCard = null;
        this.andarCards = [];
        this.baharCards = [];
        this.selectedChip = 50;
        this.myBets = { andar: 0, bahar: 0 };
        this.dealInterval = null;
        this.history = Array.from({ length: 8 }, () => Math.random() < 0.5 ? 'ANDAR' : 'BAHAR');
    }

    init() {
        this.renderHistory();
        this.newRound();
    }

    createDeck() {
        const suits = ['♠', '♥', '♣', '♦'];
        const values = [
            { name: 'A', rank: 1 }, { name: '2', rank: 2 }, { name: '3', rank: 3 },
            { name: '4', rank: 4 }, { name: '5', rank: 5 }, { name: '6', rank: 6 },
            { name: '7', rank: 7 }, { name: '8', rank: 8 }, { name: '9', rank: 9 },
            { name: '10', rank: 10 }, { name: 'J', rank: 11 }, { name: 'Q', rank: 12 },
            { name: 'K', rank: 13 }
        ];

        let deck = [];
        suits.forEach(s => {
            values.forEach(v => {
                deck.push({ suit: s, val: v });
            });
        });

        return window.fairnessEngine.shuffle(deck, 'andar-bahar');
    }

    getFirstDealSide() {
        if (!this.jokerCard) return 'andar';
        // Traditional rule: Black suit starts on Andar, Red suit starts on Bahar
        const isBlack = this.jokerCard.suit === '♠' || this.jokerCard.suit === '♣';
        return isBlack ? 'andar' : 'bahar';
    }

    newRound() {
        if (this.dealInterval) clearInterval(this.dealInterval);
        this.deck = this.createDeck();
        this.jokerCard = this.deck.pop();
        this.andarCards = [];
        this.baharCards = [];
        this.myBets = { andar: 0, bahar: 0 };
        this.state = 'BETTING';

        this.renderJoker();
        this.renderPiles();
        this.updateBetLabels();
        const firstSide = this.getFirstDealSide().toUpperCase();
        this.setStatus(`Joker ${this.jokerCard.val.name}${this.jokerCard.suit} (First deal: ${firstSide}) — Place your bets!`);

        const dealBtn = document.getElementById('ab-deal-btn');
        if (dealBtn) {
            dealBtn.disabled = false;
            dealBtn.textContent = 'Deal Cards';
            dealBtn.onclick = () => this.startDealing();
        }
    }

    clearBets() {
        if (this.state !== 'BETTING') return;
        const totalRefund = this.myBets.andar + this.myBets.bahar;
        if (totalRefund > 0) {
            window.appState.creditWallet(totalRefund);
            this.myBets = { andar: 0, bahar: 0 };
            this.updateBetLabels();
            window.showToast("Bets cleared and refunded!", "info");
        }
    }

    placeBet(side) {
        if (this.state !== 'BETTING') {
            window.showToast(this.state === 'FINISHED' ? 'Press "Play Next Round" to see the new joker first.' : 'Cards are being dealt.', "warning");
            return;
        }
        if (window.appState.wallet < this.selectedChip) {
            window.showToast("Insufficient Balance! Recharge chips.", "error");
            return;
        }

        window.appState.deductWallet(this.selectedChip);
        this.myBets[side] += this.selectedChip;
        window.soundSystem.chip();
        this.updateBetLabels();
        window.showToast(`Placed ₹${this.selectedChip} on ${side.toUpperCase()}!`, 'success');
    }

    startDealing() {
        if (this.state !== 'BETTING') return;
        if (this.myBets.andar === 0 && this.myBets.bahar === 0) {
            window.showToast("Please place a bet on Andar or Bahar first!", "warning");
            return;
        }

        this.state = 'DEALING';
        const dealBtn = document.getElementById('ab-deal-btn');
        if (dealBtn) {
            dealBtn.disabled = true;
            dealBtn.textContent = 'Dealing...';
        }

        const nextSide = this.getFirstDealSide();
        this.setStatus(`Dealing started on ${nextSide.toUpperCase()}...`);

        this.nextSide = nextSide;
        this.dealInterval = setInterval(() => {
            window.soundSystem.cardFlip();
            this.dealCard();
        }, 320);
    }

    dealCard() {
        const card = this.deck.pop();
        this.lastCard = card;

        if (this.nextSide === 'andar') {
            this.andarCards.push(card);
            this.renderPiles();
            if (card.val.rank === this.jokerCard.val.rank) {
                this.endRound('ANDAR');
                return;
            }
            this.nextSide = 'bahar';
        } else {
            this.baharCards.push(card);
            this.renderPiles();
            if (card.val.rank === this.jokerCard.val.rank) {
                this.endRound('BAHAR');
                return;
            }
            this.nextSide = 'andar';
        }
    }

    endRound(winner) {
        clearInterval(this.dealInterval);
        this.state = 'FINISHED';
        this.history.push(winner);
        if (this.history.length > 15) this.history.shift();
        this.renderHistory();

        let winAmount = 0;
        const isFirstSideWinner = (winner.toLowerCase() === this.getFirstDealSide());
        // Standard payout: 1.90x if won on first-dealt side, 2.00x on second side
        if (winner === 'ANDAR' && this.myBets.andar > 0) {
            winAmount = Math.floor(this.myBets.andar * (isFirstSideWinner ? 1.90 : 2.00));
        } else if (winner === 'BAHAR' && this.myBets.bahar > 0) {
            winAmount = Math.floor(this.myBets.bahar * (isFirstSideWinner ? 1.90 : 2.00));
        }

        const totalBet = this.myBets.andar + this.myBets.bahar;
        window.fairnessEngine.recordBet('Andar Bahar', totalBet, winAmount / totalBet, winAmount);
        if (winAmount > 0) {
            window.appState.addWallet(winAmount);
            window.soundSystem.win();
            this.setStatus(`MATCH FOUND! ${winner} WINS! You won ₹${winAmount.toLocaleString()}`);
            window.showToast(`🎉 You Won ₹${winAmount.toLocaleString()} on ${winner}!`, 'success');
        } else {
            window.soundSystem.lose();
            this.setStatus(`MATCH FOUND! ${winner} WINS.`);
            window.showToast(`${winner} won this round.`, 'info');
        }

        const dealBtn = document.getElementById('ab-deal-btn');
        if (dealBtn) {
            dealBtn.disabled = false;
            dealBtn.textContent = 'Play Next Round';
            dealBtn.onclick = () => this.newRound();
        }
    }

    renderCardHTML(card, isHighlight = false) {
        const isRed = card.suit === '♥' || card.suit === '♦';
        return `
            <div class="mini-card ${isRed ? 'card-red' : 'card-black'} ${isHighlight ? 'match-glow' : ''} ${card === this.lastCard ? 'dealing-anim' : ''}">
                <span class="mini-val">${card.val.name}</span>
                <span class="mini-suit">${card.suit}</span>
            </div>
        `;
    }

    renderJoker() {
        const jokerEl = document.getElementById('ab-joker-card');
        if (!jokerEl || !this.jokerCard) return;
        const isRed = this.jokerCard.suit === '♥' || this.jokerCard.suit === '♦';
        jokerEl.className = `game-card-view card-front ${isRed ? 'card-red' : 'card-black'}`;
        jokerEl.innerHTML = `
            <div class="card-corner top-left"><span>${this.jokerCard.val.name}</span><span>${this.jokerCard.suit}</span></div>
            <div class="card-center">${this.jokerCard.suit}</div>
            <div class="card-corner bottom-right"><span>${this.jokerCard.val.name}</span><span>${this.jokerCard.suit}</span></div>
        `;
    }

    renderPiles() {
        const andarPile = document.getElementById('ab-andar-cards');
        const baharPile = document.getElementById('ab-bahar-cards');
        if (andarPile) {
            andarPile.innerHTML = this.andarCards.map(c => 
                this.renderCardHTML(c, c.val.rank === this.jokerCard.val.rank)
            ).join('');
            andarPile.scrollLeft = andarPile.scrollWidth;
        }
        if (baharPile) {
            baharPile.innerHTML = this.baharCards.map(c => 
                this.renderCardHTML(c, c.val.rank === this.jokerCard.val.rank)
            ).join('');
            baharPile.scrollLeft = baharPile.scrollWidth;
        }
    }

    updateBetLabels() {
        ['andar', 'bahar'].forEach(side => {
            const el = document.getElementById(`ab-title-${side}`);
            if (el) el.textContent = `${side.toUpperCase()} (${side === this.getFirstDealSide() ? '1.90' : '2.00'}x)`;
        });
        const aBet = document.getElementById('ab-mybet-andar');
        const bBet = document.getElementById('ab-mybet-bahar');
        if (aBet) aBet.textContent = '₹' + this.myBets.andar;
        if (bBet) bBet.textContent = '₹' + this.myBets.bahar;
    }

    setStatus(msg) {
        const el = document.getElementById('ab-status-text');
        if (el) el.textContent = msg;
    }

    renderHistory() {
        const el = document.getElementById('ab-history');
        if (!el) return;
        el.innerHTML = this.history.map(item => {
            const cls = item === 'ANDAR' ? 'badge-andar' : 'badge-bahar';
            return `<span class="hist-badge ${cls}">${item[0]}</span>`;
        }).join('');
        el.scrollLeft = el.scrollWidth;
    }

    destroy() {
        if (this.dealInterval) clearInterval(this.dealInterval);
        const stake = this.myBets.andar + this.myBets.bahar;
        if (this.state === 'BETTING' && stake > 0) {
            this.myBets = { andar: 0, bahar: 0 };
            window.appState.refundWallet(stake);
        }
        while (this.state === 'DEALING') this.dealCard(); // finish the deal at once
    }
}

window.AndarBaharGame = AndarBaharGame;
