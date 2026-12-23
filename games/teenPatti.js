// 3 Patti (Teen Patti) Game Logic & Authentic Hand Evaluator
const TP_POT_LIMIT = 60; // in boots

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

        this.players = [
            { id: 0, name: 'You', isBot: false, cards: [deck.pop(), deck.pop(), deck.pop()], seen: false, packed: false, staked: this.boot, raises: 0, action: '' },
            { id: 1, name: 'Rohan', isBot: true, cards: [deck.pop(), deck.pop(), deck.pop()], seen: false, packed: false, staked: this.boot, raises: 0, action: '' },
            { id: 2, name: 'Vikram', isBot: true, cards: [deck.pop(), deck.pop(), deck.pop()], seen: false, packed: false, staked: this.boot, raises: 0, action: '' }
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

    getCost(player, bet = this.currentBet) {
        return player.seen ? bet * 2 : bet;
    }

    getRaise() {
        return Math.min(this.boot * 16, this.currentBet * 2);
    }

    // Moves money from a player into the pot
    putIn(player, amount) {
        if (!player.isBot) window.appState.deductWallet(amount);
        player.staked += amount;
        this.pot += amount;
    }

    isPotFull() {
        return this.pot >= this.boot * TP_POT_LIMIT;
    }

    chaal(isRaise = false) {
        if (this.isProcessingTurn || this.roundState !== 'BETTING') return;
        const player = this.players[0];
        if (!player || player.packed) return;

        const newBet = isRaise ? this.getRaise() : this.currentBet;
        const cost = this.getCost(player, newBet);
        if (window.appState.wallet < cost) {
            if (isRaise) {
                window.showToast("Insufficient Balance to raise!", "error");
                return;
            }
            // All in: put in what is left and settle the hand now
            this.putIn(player, window.appState.wallet);
            window.soundSystem.chip();
            this.settleShow(null, 'All in. ', true);
            return;
        }
        if (isRaise && newBet > this.currentBet) player.raises++;
        this.currentBet = newBet;
        this.isProcessingTurn = true;
        this.putIn(player, cost);
        window.soundSystem.chip();

        this.renderTable();
        if (this.isPotFull()) {
            this.settleShow(null, 'Pot limit reached. ');
            return;
        }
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
        const player = this.players[0];
        if (this.players.filter(p => !p.packed).length !== 2) {
            window.showToast("Show is only allowed when 2 players remain!", "warning");
            return;
        }
        const cost = this.getCost(player);
        if (window.appState.wallet < cost) {
            window.showToast("Insufficient Balance for Show!", "error");
            return;
        }
        this.putIn(player, cost);
        this.settleShow(0);
    }

    // Opens the cards of everyone still in. On equal hands the player who asked for the show loses;
    // when nobody asked (pot limit, all in) the pot is split.
    settleShow(askedBy, reason = '', allIn = false) {
        this.roundState = 'SHOW';
        this.isProcessingTurn = false;
        const active = this.players.filter(p => !p.packed);
        active.forEach(p => {
            p.seen = true;
            p.handResult = this.evaluateHand(p.cards);
        });
        const best = Math.max(...active.map(p => p.handResult.score));
        let winners = active.filter(p => p.handResult.score === best);
        if (winners.length > 1 && askedBy !== null) winners = winners.filter(p => p.id !== askedBy);

        const me = this.players[0];
        const won = winners.includes(me);
        // An all in for less than the full bet can only win twice the player's own stake from each opponent
        const pot = allIn ? this.players.reduce((s, p) => s + Math.min(p.staked, me.staked * 2), 0) : this.pot;
        const payout = won ? Math.floor(pot / winners.length) : 0;
        window.soundSystem.cardFlip();
        this.renderTable();

        const names = winners.map(p => p.name).join(' and ');
        const type = winners[0].handResult.type;
        if (!me.packed) {
            this.recordHand(payout);
            if (won) window.appState.addWallet(payout);
            window.soundSystem[won ? 'win' : 'lose']();
        }
        const text = won && winners.length === 1 ? `You won ₹${payout.toLocaleString()} (${type})`
            : won ? `Equal hands. Your share is ₹${payout.toLocaleString()} (${type})`
            : `${names} won the pot (${type})`;
        this.setHint(reason + text);
        window.showToast(text, won ? 'success' : 'info');
        this.updateButtons();
    }

    setHint(text) {
        const el = document.getElementById('tp-hand-hint');
        if (el) el.textContent = text;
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

        // Player has packed: the bots settle the hand between them
        if (this.players[0].packed) {
            this.botTimeouts.push(setTimeout(() => {
                if (this.roundState === 'BETTING') this.settleShow(null);
            }, 900));
            return;
        }

        const play = (botIndex) => {
            this.botTimeouts.push(setTimeout(() => {
                if (this.roundState !== 'BETTING') return;
                this.botTurn(botIndex);
                if (this.roundState !== 'BETTING' || this.checkOnlyOneLeft()) return;
                if (this.isPotFull()) {
                    this.settleShow(null, 'Pot limit reached. ');
                    return;
                }
                if (botIndex === 1 && !this.players[2].packed) {
                    play(2);
                    return;
                }
                this.roundCount++;
                this.isProcessingTurn = false;
                this.updateButtons();
            }, 800));
        };
        play(this.players[1].packed ? 2 : 1);
    }

    recordHand(payout) {
        const staked = this.players[0].staked;
        window.fairnessEngine.recordBet('3 Patti', staked, payout / staked, payout);
    }


    // Share of all possible hands that this hand beats, from 0 to 1
    getStrength(cards) {
        if (!TeenPattiGame.allScores) {
            const deck = [];
            ['♠', '♥', '♣', '♦'].forEach(suit => {
                for (let rank = 2; rank <= 14; rank++) deck.push({ suit, val: { rank } });
            });
            const scores = [];
            for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) for (let c = b + 1; c < 52; c++) {
                scores.push(this.evaluateHand([deck[a], deck[b], deck[c]]).score);
            }
            TeenPattiGame.allScores = Float64Array.from(scores).sort();
        }
        const all = TeenPattiGame.allScores;
        const score = this.evaluateHand(cards).score;
        let lo = 0;
        let hi = all.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (all[mid] < score) lo = mid + 1;
            else hi = mid;
        }
        return lo / all.length;
    }

    // Bots only use their own cards and what everyone can see: who has seen their cards and who raised
    getWinChance(bot) {
        const strength = bot.seen ? this.getStrength(bot.cards) : 0.5;
        return this.players.filter(p => p !== bot && !p.packed).reduce((chance, p) => {
            // Someone who looked and stayed in, or raised, probably holds better cards
            const floor = p.seen ? Math.min(0.75, 0.3 + p.raises * 0.15) : 0;
            return chance * Math.max(0, (strength - floor) / (1 - floor));
        }, 1);
    }

    botTurn(botIndex) {
        const bot = this.players[botIndex];
        if (!bot || bot.packed) return;
        if (!bot.seen && (this.roundCount >= 4 || Math.random() < 0.35)) bot.seen = true;

        const cost = this.getCost(bot);
        const chance = this.getWinChance(bot);
        const headsUp = this.players.filter(p => !p.packed).length === 2;
        const canRaise = this.getRaise() > this.currentBet;
        const worthIt = chance * (this.pot + cost) >= cost;

        if (bot.seen && !worthIt && Math.random() > 0.06) {
            bot.packed = true;
            bot.action = '';
        } else if (canRaise && Math.random() < (bot.seen ? (chance > 0.6 ? 0.6 : 0.04) : 0.1)) {
            this.currentBet = this.getRaise();
            bot.raises++;
            const amount = this.getCost(bot);
            this.putIn(bot, amount);
            bot.action = `Raised ₹${amount.toLocaleString()}`;
            window.soundSystem.chip();
        } else if (headsUp && bot.seen && (chance < 0.7 || this.roundCount >= 6)) {
            this.putIn(bot, cost);
            bot.action = `Asked for show ₹${cost.toLocaleString()}`;
            window.soundSystem.chip();
            this.settleShow(bot.id, `${bot.name} asked for a show. `);
            return;
        } else {
            this.putIn(bot, cost);
            bot.action = `${bot.seen ? 'Chaal' : 'Blind'} ₹${cost.toLocaleString()}`;
            window.soundSystem.chip();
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
        this.updatePotLimit();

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
                statusEl.textContent = bot.packed ? 'PACKED' : (bot.action || (bot.seen ? 'SEEN' : 'BLIND'));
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

    updatePotLimit() {
        const el = document.getElementById('tp-pot-limit');
        if (el) el.textContent = `Show at ₹${(this.boot * TP_POT_LIMIT).toLocaleString()}`;
    }

    updateButtons() {
        const seeBtn = document.getElementById('tp-see-btn');
        const chaalBtn = document.getElementById('tp-chaal-btn');
        const raiseBtn = document.getElementById('tp-raise-btn');
        const packBtn = document.getElementById('tp-pack-btn');
        const showBtn = document.getElementById('tp-show-btn');
        const restartBtn = document.getElementById('tp-restart-btn');
        const show = (btn, visible) => { if (btn) btn.style.display = visible ? 'inline-block' : 'none'; };

        if (this.roundState !== 'BETTING') {
            [seeBtn, chaalBtn, raiseBtn, packBtn, showBtn].forEach(b => show(b, false));
            show(restartBtn, true);
            if (restartBtn) restartBtn.textContent = `${this.players.length ? 'Next Hand' : 'Deal Hand'} (₹${this.boot})`;
            this.updatePotLimit();
            return;
        }
        show(restartBtn, false);

        const p = this.players[0];
        const playing = !p.packed;
        const cost = this.getCost(p);
        const raiseCost = this.getCost(p, this.getRaise());
        const wallet = window.appState.wallet;
        [chaalBtn, raiseBtn, packBtn, showBtn].forEach(b => { if (b) b.disabled = this.isProcessingTurn; });

        show(seeBtn, playing && !p.seen);
        show(chaalBtn, playing);
        if (chaalBtn) chaalBtn.textContent = wallet < cost ? `All In (₹${wallet.toLocaleString()})` : `${p.seen ? 'Chaal' : 'Blind'} (₹${cost.toLocaleString()})`;
        show(raiseBtn, playing && this.currentBet < this.boot * 16 && wallet >= raiseCost);
        if (raiseBtn) raiseBtn.textContent = `2x Raise (₹${raiseCost.toLocaleString()})`;
        show(packBtn, playing);
        show(showBtn, playing && this.players.filter(pl => !pl.packed).length === 2 && wallet >= cost);
        if (showBtn) showBtn.textContent = `Show (₹${cost.toLocaleString()})`;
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
