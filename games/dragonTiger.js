// Dragon vs Tiger screen. Everyone plays the same round, run by the server (server/dragonTiger.js).
class DragonTigerGame extends LiveClient {
    constructor() {
        super(DRAGON_TIGER, 'Dragon vs Tiger');
        this.hintId = 'dt-timer';
        this.betAmount = 50; // the chip added by one press
        this.open = 0;       // cards turned over: 0, 1 or 2
        this.timers = [];
    }

    setBet(amount) { this.betAmount = amount; }

    // ---------- Bets ----------
    async placeBet(side) {
        if (!this.loggedIn) {
            switchAuthTab('login');
            openModal('modal-auth');
            return;
        }
        if (!this.table) return;
        if (this.table.phase !== 'betting') {
            window.showToast('Agle round ka intezaar karein.', 'warning');
            return;
        }
        window.soundSystem.chip();
        await window.authSystem.flush(); // results of other games first, so the server knows the balance
        if (!this.closed) this.send({ type: 'bet', side, amount: this.betAmount });
    }

    clearBets() {
        if (this.table && this.table.mine && this.table.phase === 'betting') this.send({ type: 'clear' });
    }

    // ---------- Rounds ----------
    receive(message) {
        // The balance already contains the prize, so it waits until the cards are open
        if (message.type === 'state' && message.phase === 'result' && this.table && this.table.phase !== 'result') this.holding = true;
        super.receive(message);
    }

    showBalance(balance) {
        if (this.holding) this.heldBalance = balance;
        else super.showBalance(balance);
    }

    showState(before, state) {
        if (state.phase !== 'result') {
            if (this.open || this.holding) this.stopReveal();
            this.open = 0;
        } else if (!before) this.open = 2; // came in after the cards were opened
        else if (before.phase !== 'result') this.reveal(state);
        // Shows the chip that was just added
        if (before && before.round === state.round && state.mine) {
            DRAGON_TIGER.SIDES.forEach(side => {
                const added = state.mine[side] - (before.mine ? before.mine[side] : 0);
                if (added > 0) this.dropChip(side, added);
            });
        }
    }

    reveal(state) {
        const { mine } = state;
        const total = mine ? mine.dragon + mine.tie + mine.tiger : 0;
        if (mine) window.fairnessEngine.recordBet(this.title, total, mine.payout / total, mine.payout);
        const turn = (count, ms) => this.timers.push(setTimeout(() => {
            this.open = count;
            window.soundSystem.cardFlip();
            if (count === 2) {
                this.stopReveal();
                if (mine) this.announce(mine, DRAGON_TIGER.winner(state.result));
            }
            this.render();
        }, ms));
        turn(1, 550);
        turn(2, 1300);
    }

    // Ends the animation and shows the balance that was held back
    stopReveal() {
        this.timers.forEach(clearTimeout);
        this.timers = [];
        this.holding = false;
        if (this.heldBalance !== undefined) super.showBalance(this.heldBalance);
        this.heldBalance = undefined;
    }

    announce(mine, winner) {
        const won = mine[winner] > 0;
        window.soundSystem[won ? 'win' : 'lose']();
        const text = won ? `Aapko ₹${mine.payout.toLocaleString()} mile!`
            : mine.payout > 0 ? `Tie. Aadhi bet wapas: ₹${mine.payout.toLocaleString()}` : 'Is baar nahi.';
        window.showToast(text, won ? 'success' : 'info');
    }

    dropChip(side, amount) {
        const chip = document.createElement('div');
        chip.className = 'floating-chip';
        chip.textContent = `₹${amount.toLocaleString()}`;
        document.getElementById(`dt-area-${side}`).appendChild(chip);
        setTimeout(() => chip.remove(), 1200);
    }

    // ---------- Screen ----------
    cardName(card) { return `${'A 2 3 4 5 6 7 8 9 10 J Q K'.split(' ')[card % 13]}${'♠♥♣♦'[Math.floor(card / 13)]}`; }
    resultText({ dragon, tiger }) { return `${this.cardName(dragon)} – ${this.cardName(tiger)}`; }

    hintText(secs) {
        const t = this.table;
        if (!t) return 'Jud rahe hain...';
        if (t.phase === 'betting') return `Bet: ${secs}s`;
        if (t.phase === 'closing' || this.open < 2) return 'Cards khul rahe hain';
        return { dragon: 'Dragon jeeta', tiger: 'Tiger jeeta', tie: 'Tie' }[DRAGON_TIGER.winner(t.result)];
    }

    renderCard(side, card, visible) {
        const el = document.getElementById(`dt-card-${side}`);
        const key = visible ? this.cardName(card) : 'back';
        if (el.dataset.card === key) return; // do not play the flip again
        el.dataset.card = key;
        if (!visible) {
            el.className = 'game-card-view card-back';
            el.innerHTML = `<div class="card-pattern">${side === 'dragon' ? '🐉' : '🐅'}</div>`;
            return;
        }
        const corner = `<span>${key.slice(0, -1)}</span><span>${key.slice(-1)}</span>`;
        el.className = `game-card-view card-front ${Math.floor(card / 13) % 2 ? 'card-red' : 'card-black'} card-flipped`;
        el.innerHTML = `<div class="card-corner top-left">${corner}</div><div class="card-center">${key.slice(-1)}</div><div class="card-corner bottom-right">${corner}</div>`;
    }

    render(notice = '') {
        const t = this.table;
        const result = t && t.result;
        this.renderCard('dragon', result && result.dragon, !!result && this.open >= 1);
        this.renderCard('tiger', result && result.tiger, !!result && this.open >= 2);
        const winner = result && this.open >= 2 ? DRAGON_TIGER.winner(result) : null;
        DRAGON_TIGER.SIDES.forEach(side => {
            document.getElementById(`dt-area-${side}`).classList.toggle('winner-glow', side === winner);
            document.getElementById(`dt-mybet-${side}`).textContent = `My: ₹${(t && t.mine ? t.mine[side] : 0).toLocaleString()}`;
            document.getElementById(`dt-totalbet-${side}`).textContent = `Total: ₹${(t ? t.totals[side] : 0).toLocaleString()}`;
        });
        // The newest result stays off the road until its cards are open
        const past = t ? t.history.slice(result && this.open < 2 ? 1 : 0).slice(0, 12).reverse() : [];
        document.getElementById('dt-history').innerHTML = past.map(r => {
            const [cls, text] = { dragon: ['badge-dragon', 'D'], tiger: ['badge-tiger', 'T'], tie: ['badge-tie', 'TIE'] }[DRAGON_TIGER.winner(r.result)];
            return `<span class="hist-badge ${cls}">${text}</span>`;
        }).join('');
        super.render(notice);
    }

    renderButtons() {
        const t = this.table;
        document.getElementById('dt-clear-btn').disabled = this.waiting || !t || !t.mine || t.phase !== 'betting';
    }

    destroy() {
        if (this.table && this.table.mine && this.table.phase === 'betting') window.showToast('Aap bahar aaye, isliye bet wapas ho rahi hai.', 'info');
        this.stopReveal();
        super.destroy();
    }
}

window.DragonTigerGame = DragonTigerGame;
