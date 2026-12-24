// Dice screen: roll 0-99 over or under a chosen number. The server rolls (server/app.js, games/stepRules.js)
class DiceGame {
    constructor() {
        this.betAmount = 100;
        this.sliderValue = 50;
        this.isRollOver = false;
        this.isRolling = false;
        this.pendingBalance = null; // shown once the number has stopped
        this.history = [];
    }

    init() {
        this.updateStats();
        this.updateButtons();
        this.renderHistory();
    }

    renderHistory() {
        const el = document.getElementById('dice-history');
        if (!el) return;
        el.innerHTML = this.history.slice(0, 10).map(item =>
            `<span class="aviator-badge ${item.won ? 'badge-high' : 'badge-low'}" style="${item.won ? 'border-color:#45c486;color:#45c486;' : 'border-color:#ef4444;color:#ef6a6a;'}">${item.val}</span>`
        ).join('');
    }

    setBet(amt) {
        if (this.isRolling) return;
        this.betAmount = amt;
        this.updateButtons();
    }

    setSlider(val) {
        if (this.isRolling) return;
        this.sliderValue = Math.min(98, Math.max(2, parseInt(val) || 50));
        this.updateStats();
    }

    toggleMode() {
        if (this.isRolling) return;
        this.isRollOver = !this.isRollOver;
        this.updateStats();
    }

    updateButtons() {
        const rollBtn = document.getElementById('dice-roll-btn');
        if (rollBtn) {
            rollBtn.disabled = this.isRolling;
            rollBtn.textContent = window.authSystem.currentUser ? `ROLL DICE (₹${this.betAmount.toLocaleString()})` : 'LOG IN TO PLAY';
        }
        ['dice-slider', 'dice-mode-btn'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.disabled = this.isRolling;
        });
    }

    updateStats() {
        const winChance = STEP_GAMES.dice.chance(this.sliderValue, this.isRollOver);
        const multiplier = STEP_GAMES.dice.multiplier(this.sliderValue, this.isRollOver) / 100;

        const chanceEl = document.getElementById('dice-win-chance');
        const multEl = document.getElementById('dice-multiplier');
        const modeBtn = document.getElementById('dice-mode-btn');
        const targetLabel = document.getElementById('dice-target-label');

        if (chanceEl) chanceEl.textContent = `${winChance}%`;
        if (multEl) multEl.textContent = `${multiplier}x`;
        if (modeBtn) modeBtn.textContent = this.isRollOver ? `Roll ≥ ${this.sliderValue}` : `Roll < ${this.sliderValue}`;
        if (targetLabel) targetLabel.textContent = this.isRollOver ? `Win on ${this.sliderValue} - 99` : `Win on 0 - ${this.sliderValue - 1}`;
    }

    async roll() {
        if (this.isRolling) return;
        const auth = window.authSystem;
        if (!auth.currentUser) {
            switchAuthTab('login');
            openModal('modal-auth');
            return;
        }
        this.isRolling = true;
        this.updateButtons();
        window.soundSystem.chip();
        const el = document.getElementById('dice-result-value');
        el.className = 'dice-result';
        const res = await auth.placeBet('games/dice', { target: this.sliderValue, over: this.isRollOver, amount: this.betAmount });
        if (!res) return; // logged out or changed account meanwhile
        if (res.ok) {
            window.fairnessEngine.recordBet('Dice', res.amount, res.payout / res.amount, res.payout);
            this.pendingBalance = res.balance;
        }
        if (this.closed) return this.showBalance();
        if (res.ok) {
            for (let i = 0; i < 8 && !this.closed; i++) {
                el.textContent = Math.floor(Math.random() * 100);
                window.soundSystem.tick();
                await new Promise(resolve => setTimeout(resolve, 45));
            }
            if (this.closed) return; // destroy() has shown the balance
        }
        this.isRolling = false;
        this.updateButtons();
        if (!res.ok) {
            window.showToast(res.msg, 'error');
            return;
        }
        this.showBalance();
        const won = res.payout > 0;
        el.textContent = res.result;
        el.className = `dice-result ${won ? 'win-glow' : 'lose-glow'}`;
        this.history.unshift({ val: res.result, won });
        this.history.length = Math.min(this.history.length, 12);
        this.renderHistory();
        window.soundSystem[won ? 'win' : 'lose']();
        window.showToast(won ? `${res.result} aaya. ₹${res.payout.toLocaleString()} mile!` : `${res.result} aaya. Is baar nahi.`, won ? 'success' : 'info');
    }

    showBalance() {
        if (this.pendingBalance !== null) window.authSystem.setServerBalance(this.pendingBalance);
        this.pendingBalance = null;
    }

    openFair() {
        window.seedPanel.open({
            game: 'dice', title: 'Dice', columns: ['Bet', 'Jeet', 'Aaya'],
            cells: r => [`₹${r.amount.toLocaleString()}`, r.over ? `${r.target}-99` : `0-${r.target - 1}`, r.result],
            verify: (seeds, r, sha256) => STEP_GAMES.dice.roll({ ...seeds, nonce: r.nonce }, sha256) === r.result
        });
    }

    destroy() {
        this.closed = true;
        this.showBalance();
    }
}

window.DiceGame = DiceGame;
