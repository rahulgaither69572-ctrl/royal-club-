// Dice: roll 0-99 over or under a chosen number
class DiceGame {
    constructor() {
        this.betAmount = 100;
        this.sliderValue = 50;
        this.isRollOver = false;
        this.isRolling = false;
        this.animInterval = null;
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
            rollBtn.textContent = `ROLL DICE (₹${this.betAmount})`;
        }
        ['dice-slider', 'dice-mode-btn'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.disabled = this.isRolling;
        });
    }

    updateStats() {
        const winChance = this.isRollOver ? (100 - this.sliderValue) : this.sliderValue;
        const multiplier = +(98.5 / winChance).toFixed(2);

        const chanceEl = document.getElementById('dice-win-chance');
        const multEl = document.getElementById('dice-multiplier');
        const modeBtn = document.getElementById('dice-mode-btn');
        const targetLabel = document.getElementById('dice-target-label');

        if (chanceEl) chanceEl.textContent = `${winChance}%`;
        if (multEl) multEl.textContent = `${multiplier}x`;
        if (modeBtn) modeBtn.textContent = this.isRollOver ? `Roll ≥ ${this.sliderValue}` : `Roll < ${this.sliderValue}`;
        if (targetLabel) targetLabel.textContent = this.isRollOver ? `Win on ${this.sliderValue} - 99` : `Win on 0 - ${this.sliderValue - 1}`;
    }

    roll() {
        if (this.isRolling) return;
        if (window.appState.wallet < this.betAmount) {
            window.showToast("Insufficient Balance! Recharge chips.", "error");
            return;
        }

        window.appState.deductWallet(this.betAmount);
        window.soundSystem.chip();
        this.isRolling = true;
        this.updateButtons();

        const diceValEl = document.getElementById('dice-result-value');
        if (diceValEl) diceValEl.className = 'dice-result';

        let spins = 0;
        this.animInterval = setInterval(() => {
            spins++;
            const randVal = Math.floor(Math.random() * 100);
            if (diceValEl) diceValEl.textContent = randVal;
            window.soundSystem.tick();

            if (spins > 10) {
                clearInterval(this.animInterval);
                this.animInterval = null;
                this.finalizeDiceRoll();
            }
        }, 45);
    }

    finalizeDiceRoll() {
        this.isRolling = false;
        this.updateButtons();

        // 0..99 (100 outcomes): Under => 0..(slider-1) [slider outcomes], Over => slider..99 [100-slider outcomes]
        const raw = window.fairnessEngine.nextFloat('dice');
        const resultVal = Math.floor(raw * 100);
        const diceValEl = document.getElementById('dice-result-value');
        if (diceValEl) diceValEl.textContent = resultVal;

        const won = this.isRollOver ? (resultVal >= this.sliderValue) : (resultVal < this.sliderValue);
        const winChance = this.isRollOver ? (100 - this.sliderValue) : this.sliderValue;
        const multiplier = +(98.5 / winChance).toFixed(2);

        this.history.unshift({ val: resultVal, won });
        if (this.history.length > 12) this.history.pop();
        this.renderHistory();

        if (won) {
            const winAmount = Math.floor(this.betAmount * multiplier);
            window.appState.addWallet(winAmount);
            window.soundSystem.win();
            if (window.fairnessEngine) window.fairnessEngine.recordBet('Dice', this.betAmount, multiplier, winAmount);
            if (diceValEl) diceValEl.className = 'dice-result win-glow';
            window.showToast(`🎲 WIN! Rolled ${resultVal}. Won ₹${winAmount.toLocaleString()}!`, 'success');
        } else {
            window.soundSystem.lose();
            if (window.fairnessEngine) window.fairnessEngine.recordBet('Dice', this.betAmount, 0, 0);
            if (diceValEl) diceValEl.className = 'dice-result lose-glow';
            window.showToast(`Rolled ${resultVal}. Try next roll!`, 'info');
        }
    }

    destroy() {
        if (this.animInterval) clearInterval(this.animInterval);
        if (this.isRolling) this.finalizeDiceRoll();
    }
}

window.DiceGame = DiceGame;
