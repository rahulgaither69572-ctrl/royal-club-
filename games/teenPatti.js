// 3 Patti (Teen Patti) Game Logic & Authentic Hand Evaluator
class TeenPattiGame {
    constructor() {
        this.pot = 0;
        this.boot = 50;
        this.currentBet = 50;
        this.players = [];
        this.roundCount = 0;
        this.roundState = 'IDLE'; // 'BETTING', 'SHOW'
        this.isProcessingTurn = false;
        this.botTimeouts = [];
    }

    setBoot(val) {
        if (this.roundState === 'BETTING') {
            window.showToast("New Boot ₹" + val + " will apply on next hand!", "info");
        }
        this.boot = val;
        if (this.roundState !== 'BETTING') this.updateButtons();
    }

    clearBotTimeouts() {
        this.botTimeouts.forEach(t => clearTimeout(t));
        this.botTimeouts = [];
    }

    createDeck() {
        const suits = ['♠', '♥', '♣', '♦'];
        const values = [
            { name: '2', rank: 2 }, { name: '3', rank: 3 }, { name: '4', rank: 4 },
            { name: '5', rank: 5 }, { name: '6', rank: 6 }, { name: '7', rank: 7 },
            { name: '8', rank: 8 }, { name: '9', rank: 9 }, { name: '10', rank: 10 },
            { name: 'J', rank: 11 }, { name: 'Q', rank: 12 }, { name: 'K', rank: 13 },
            { name: 'A', rank: 14 }
        ];
        let deck = [];
        suits.forEach(s => values.forEach(v => deck.push({ suit: s, val: v })));
        return window.fairnessEngine.shuffle(deck, 'teen-patti');
    }

    evaluateHand(cards) {
        let c = [...cards].sort((a, b) => a.val.rank - b.val.rank);
        const r1 = c[0].val.rank, r2 = c[1].val.rank, r3 = c[2].val.rank;
        const s1 = c[0].suit, s2 = c[1].suit, s3 = c[2].suit;

        const isFlush = (s1 === s2 && s2 === s3);
        const isTrio = (r1 === r2 && r2 === r3);
        
        let isSeq = false;
        let seqRank = r3;
        if (r1 + 1 === r2 && r2 + 1 === r3) {
            isSeq = true;
            seqRank = r3;
        }
        // A-2-3 is 2nd highest sequence in Indian Teen Patti (just below A-K-Q)
        if (r1 === 2 && r2 === 3 && r3 === 14) {
            isSeq = true;
            seqRank = 13.5;
        }

        const isPureSeq = isSeq && isFlush;
        const isPair = (r1 === r2 || r2 === r3 || r1 === r3);

        if (isTrio) return { type: 'Trail (Trio)', score: 6000000 + r3 * 1000 };
        if (isPureSeq) return { type: 'Pure Sequence', score: 5000000 + seqRank * 1000 };
        if (isSeq) return { type: 'Sequence', score: 4000000 + seqRank * 1000 };
        if (isFlush) return { type: 'Color (Flush)', score: 3000000 + r3 * 1000 + r2 * 50 + r1 };
        if (isPair) {
            let pairRank = (r1 === r2) ? r1 : ((r2 === r3) ? r2 : r1);
            let kicker = (r1 === r2) ? r3 : ((r2 === r3) ? r1 : r2);
            return { type: 'Pair', score: 2000000 + pairRank * 1000 + kicker };
        }
        return { type: 'High Card', score: 1000000 + r3 * 1000 + r2 * 50 + r1 };
    }

    init() {
        // The boot is only taken once the player asks for a hand
        const backs = this.renderCardHTML(null, false).repeat(3);
        ['tp-bot1', 'tp-bot2', 'tp-player'].forEach(seat => {
            const cards = document.getElementById(`${seat}-cards`);
            const status = document.getElementById(`${seat}-status`);
            if (cards) {
                cards.innerHTML = backs;
                cards.classList.remove('folded');
            }
            if (status) {
                status.textContent = 'WAITING';
                status.className = 'player-tag';
            }
        });
        const potEl = document.getElementById('tp-pot-amount');
        if (potEl) potEl.textContent = '₹0';
        const hintEl = document.getElementById('tp-hand-hint');
        if (hintEl) hintEl.textContent = 'Choose a boot amount, then deal.';
        this.updateButtons();
    }

    startNewTable() {
        this.clearBotTimeouts();
        if (window.appState.wallet < this.boot) {
            window.showToast("Insufficient Balance for Boot! Recharge chips.", "error");
            this.roundState = 'IDLE';
            this.updateButtons();
            return;
        }

        const deck = this.createDeck();
        this.pot = this.boot * 3;
        window.appState.deductWallet(this.boot);
        this.staked = this.boot;

        this.players = [
            { id: 0, name: 'You', isBot: false, cards: [deck.pop(), deck.pop(), deck.pop()], seen: false, packed: false },
            { id: 1, name: 'Rohan', isBot: true, cards: [deck.pop(), deck.pop(), deck.pop()], seen: false, packed: false },
            { id: 2, name: 'Vikram', isBot: true, cards: [deck.pop(), deck.pop(), deck.pop()], seen: false, packed: false }
        ];

        this.currentBet = this.boot;
        this.roundCount = 1;
        this.roundState = 'BETTING';
        this.isProcessingTurn = false;

        const hintEl = document.getElementById('tp-hand-hint');
        if (hintEl) hintEl.textContent = 'Playing BLIND (Click "See Cards" anytime)';

        window.soundSystem.cardFlip();
        this.renderTable();
        this.updateButtons();
    }

    seeCards() {
        const player = this.players[0];
        if (!player || player.seen || this.roundState !== 'BETTING') return;
        player.seen = true;
        window.soundSystem.cardFlip();
        this.renderTable();
        this.updateButtons();
        const hand = this.evaluateHand(player.cards);
        const hintEl = document.getElementById('tp-hand-hint');
        if (hintEl) hintEl.textContent = `Your Hand: ${hand.type}`;
        window.showToast(`Your hand: ${hand.type}`, 'info');
    }

    chaal(isRaise = false) {
        if (this.isProcessingTurn || this.roundState !== 'BETTING') return;
        const player = this.players[0];
        if (!player || player.packed) return;

        const newBet = isRaise ? Math.min(this.boot * 16, this.currentBet * 2) : this.currentBet;
        const cost = player.seen ? newBet * 2 : newBet;
        if (window.appState.wallet < cost) {
            window.showToast("Insufficient Balance for Chaal!", "error");
            return;
        }

        this.currentBet = newBet;
        this.isProcessingTurn = true;
        window.appState.deductWallet(cost);
        this.staked += cost;
        this.pot += cost;
        window.soundSystem.chip();
        this.renderTable();
        this.updateButtons();

        this.nextTurn();
    }

    pack() {
        if (this.isProcessingTurn || this.roundState !== 'BETTING') return;
        const player = this.players[0];
        if (!player || player.packed) return;

        player.packed = true;
        this.recordHand(0);
        window.soundSystem.lose();
        window.showToast("You packed (folded)!", "warning");
        this.renderTable();
        
        if (!this.checkOnlyOneLeft()) {
            this.isProcessingTurn = true;
            this.nextTurn();
        }
    }

    showdown() {
        if (this.isProcessingTurn || this.roundState !== 'BETTING') return;
        const activeCount = this.players.filter(p => !p.packed).length;
        if (activeCount !== 2) {
            window.showToast("Show is only allowed when 2 players remain!", "warning");
            return;
        }

        const player = this.players[0];
        const showCost = player.seen ? this.currentBet * 2 : this.currentBet;
        if (window.appState.wallet < showCost) {
            window.showToast("Insufficient Balance for Show!", "error");
            return;
        }

        window.appState.deductWallet(showCost);
        this.staked += showCost;
        this.pot += showCost;
        this.roundState = 'SHOW';
        this.isProcessingTurn = false;
        window.soundSystem.cardFlip();

        this.players.forEach(p => p.seen = true);
        this.renderTable();

        const activePlayers = this.players.filter(p => !p.packed);
        let bestScore = -1;
        let winner = null;

        activePlayers.forEach(p => {
            const res = this.evaluateHand(p.cards);
            p.handResult = res;
            if (res.score > bestScore) {
                bestScore = res.score;
                winner = p;
            }
        });

        const hintEl = document.getElementById('tp-hand-hint');
        this.recordHand(winner && winner.id === 0 ? this.pot : 0);
        if (winner && winner.id === 0) {
            window.appState.addWallet(this.pot);
            window.soundSystem.win();
            if (hintEl) hintEl.textContent = `YOU WON ₹${this.pot.toLocaleString()} (${winner.handResult.type})`;
            window.showToast(`🎉 You Won ₹${this.pot.toLocaleString()} with ${winner.handResult.type}!`, 'success');
        } else if (winner) {
            window.soundSystem.lose();
            if (hintEl) hintEl.textContent = `${winner.name} Won (${winner.handResult.type})`;
            window.showToast(`${winner.name} Won with ${winner.handResult.type}!`, 'info');
        }

        this.updateButtons();
    }

    checkOnlyOneLeft() {
        const active = this.players.filter(p => !p.packed);
        if (active.length === 1) {
            const winner = active[0];
            const hintEl = document.getElementById('tp-hand-hint');
            if (winner.id === 0) {
                this.recordHand(this.pot);
                window.appState.addWallet(this.pot);
                window.soundSystem.win();
                if (hintEl) hintEl.textContent = `Opponents Packed! Won ₹${this.pot.toLocaleString()}`;
                window.showToast(`🎉 All opponents packed! You won ₹${this.pot.toLocaleString()}!`, 'success');
            } else {
                window.soundSystem.lose();
                if (hintEl) hintEl.textContent = `${winner.name} Won the Pot`;
                window.showToast(`${winner.name} won as everyone else packed.`, 'info');
            }
            this.roundState = 'SHOW';
            this.isProcessingTurn = false;
            this.updateButtons();
            return true;
        }
        return false;
    }

    nextTurn() {
        if (this.checkOnlyOneLeft()) return;

        const t1 = setTimeout(() => {
            if (this.roundState !== 'BETTING') return;
            this.botTurn(1);
            if (this.checkOnlyOneLeft()) return;

            const t2 = setTimeout(() => {
                if (this.roundState !== 'BETTING') return;
                this.botTurn(2);
                if (this.checkOnlyOneLeft()) return;
                // Player has packed and both bots are still in: settle the hand between them
                if (this.players[0].packed) {
                    this.resolveBotShow();
                    return;
                }
                this.roundCount++;
                this.isProcessingTurn = false;
                this.updateButtons();
            }, 750);
            this.botTimeouts.push(t2);
        }, 750);
        this.botTimeouts.push(t1);
    }

    recordHand(payout) {
        window.fairnessEngine.recordBet('3 Patti', this.staked, payout / this.staked, payout);
    }

    resolveBotShow() {
        const active = this.players.filter(p => !p.packed);
        active.forEach(p => {
            p.seen = true;
            p.handResult = this.evaluateHand(p.cards);
        });
        const winner = active.reduce((best, p) => p.handResult.score > best.handResult.score ? p : best);

        this.roundState = 'SHOW';
        this.isProcessingTurn = false;
        window.soundSystem.cardFlip();
        this.renderTable();

        const hintEl = document.getElementById('tp-hand-hint');
        if (hintEl) hintEl.textContent = `${winner.name} Won the Pot (${winner.handResult.type})`;
        window.showToast(`${winner.name} won with ${winner.handResult.type}!`, 'info');
        this.updateButtons();
    }

    botTurn(botIndex) {
        const bot = this.players[botIndex];
        if (!bot || bot.packed) return;

        // Bots play Blind on round 1 sometimes, then see cards
        if (this.roundCount >= 2 || Math.random() > 0.4) {
            bot.seen = true;
        }

        const evalHand = this.evaluateHand(bot.cards);
        const foldChance = evalHand.score < 1011000 ? 0.55 : (evalHand.score < 2000000 ? 0.25 : 0.05);

        if (bot.seen && Math.random() < foldChance) {
            bot.packed = true;
            window.showToast(`${bot.name} packed.`, 'info');
        } else {
            const cost = bot.seen ? this.currentBet * 2 : this.currentBet;
            this.pot += cost;
            window.soundSystem.chip();
            window.showToast(`${bot.name} played ${bot.seen ? 'Chaal' : 'Blind'} ₹${cost}.`, 'info');
        }
        this.renderTable();
    }

    renderCardHTML(card, isRevealed, flip = false) {
        if (!isRevealed) {
            return `<div class="tp-card-view card-back"><div class="card-pattern">♠</div></div>`;
        }
        const isRed = card.suit === '♥' || card.suit === '♦';
        return `
            <div class="tp-card-view card-front ${isRed ? 'card-red' : 'card-black'} ${flip ? 'card-flipped' : ''}">
                <div class="card-corner top-left"><span>${card.val.name}</span><span>${card.suit}</span></div>
                <div class="card-center">${card.suit}</div>
                <div class="card-corner bottom-right"><span>${card.val.name}</span><span>${card.suit}</span></div>
            </div>
        `;
    }

    renderTable() {
        const potEl = document.getElementById('tp-pot-amount');
        if (potEl) potEl.textContent = '₹' + this.pot.toLocaleString();

        [1, 2].forEach(idx => {
            const bot = this.players[idx];
            const cardsEl = document.getElementById(`tp-bot${idx}-cards`);
            const statusEl = document.getElementById(`tp-bot${idx}-status`);
            if (cardsEl && bot) {
                const revealed = this.roundState === 'SHOW';
                cardsEl.innerHTML = bot.cards.map(c => this.renderCardHTML(c, revealed, !bot.shown)).join('');
                cardsEl.classList.toggle('folded', bot.packed);
                bot.shown = revealed;
            }
            if (statusEl && bot) {
                statusEl.textContent = bot.packed ? 'PACKED' : (bot.seen ? 'SEEN' : 'BLIND');
                statusEl.className = bot.packed ? 'player-tag packed' : 'player-tag';
            }
        });

        const p = this.players[0];
        const pCards = document.getElementById('tp-player-cards');
        const pStatus = document.getElementById('tp-player-status');
        if (pCards && p) {
            pCards.innerHTML = p.cards.map(c => this.renderCardHTML(c, p.seen, !p.shown)).join('');
            pCards.classList.toggle('folded', p.packed);
            p.shown = p.seen;
        }
        if (pStatus && p) {
            pStatus.textContent = p.packed ? 'PACKED' : (p.seen ? 'SEEN' : 'BLIND');
            pStatus.className = p.packed ? 'player-tag packed' : 'player-tag';
        }
    }

    updateButtons() {
        const seeBtn = document.getElementById('tp-see-btn');
        const chaalBtn = document.getElementById('tp-chaal-btn');
        const raiseBtn = document.getElementById('tp-raise-btn');
        const packBtn = document.getElementById('tp-pack-btn');
        const showBtn = document.getElementById('tp-show-btn');
        const restartBtn = document.getElementById('tp-restart-btn');

        const p = this.players[0];
        const activeCount = this.players.filter(pl => !pl.packed).length;

        if (this.roundState !== 'BETTING') {
            [seeBtn, chaalBtn, raiseBtn, packBtn, showBtn].forEach(b => { if (b) b.style.display = 'none'; });
            if (restartBtn) {
                restartBtn.style.display = 'inline-block';
                restartBtn.textContent = `${this.players.length ? 'Next Hand' : 'Deal Hand'} (₹${this.boot})`;
            }
            return;
        }

        if (restartBtn) restartBtn.style.display = 'none';

        const disableActions = this.isProcessingTurn;
        [chaalBtn, raiseBtn, packBtn, showBtn].forEach(b => {
            if (b) {
                b.disabled = disableActions;
                b.style.opacity = disableActions ? '0.5' : '1';
            }
        });

        if (seeBtn) {
            seeBtn.style.display = p && !p.seen && !p.packed ? 'inline-block' : 'none';
        }
        const cost = p && p.seen ? this.currentBet * 2 : this.currentBet;
        if (chaalBtn) {
            chaalBtn.style.display = p && !p.packed ? 'inline-block' : 'none';
            chaalBtn.textContent = `${p && p.seen ? 'Chaal' : 'Blind'} (₹${cost})`;
        }
        if (raiseBtn) {
            raiseBtn.style.display = p && !p.packed && this.currentBet < this.boot * 16 ? 'inline-block' : 'none';
            raiseBtn.textContent = `2x Raise (₹${cost * 2})`;
        }
        if (packBtn) {
            packBtn.style.display = p && !p.packed ? 'inline-block' : 'none';
        }
        if (showBtn) {
            showBtn.style.display = (p && !p.packed && activeCount === 2) ? 'inline-block' : 'none';
            showBtn.textContent = `Show (₹${cost})`;
        }
    }

    destroy() {
        this.clearBotTimeouts();
        this.isProcessingTurn = false;
        const player = this.players[0];
        if (this.roundState === 'BETTING' && player && !player.packed) {
            this.recordHand(0);
            window.showToast('You left the table, so your hand was folded.', 'info');
        }
        this.roundState = 'IDLE';
    }
}

window.TeenPattiGame = TeenPattiGame;
