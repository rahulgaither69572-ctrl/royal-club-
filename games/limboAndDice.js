// Limbo & Dice Casino Games
class LimboGame {
    constructor() {
        this.betAmount = 100;
        this.targetMultiplier = 2.00;
        this.isRolling = false;
    }

    init() {
        this.updateWinChance();
    }

    setTarget(mult) {
        this.targetMultiplier = Math.max(1.01, parseFloat(mult) || 1.01);
        this.updateWinChance();
    }

    updateWinChance() {
        const chance = (99 / this.targetMultiplier).toFixed(2);
        const chanceEl = document.getElementById('limbo-win-chance');
        if (chanceEl) chanceEl.textContent = `${chance}%`;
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

        const rollBtn = document.getElementById('limbo-roll-btn');
        const numEl = document.getElementById('limbo-result-number');
        if (rollBtn) rollBtn.disabled = true;

        // Animate counting numbers
        let count = 0;
        const interval = setInterval(() => {
            count++;
            const fakeNum = (Math.random() * this.targetMultiplier * 1.5).toFixed(2);
            if (numEl) numEl.textContent = `${fakeNum}x`;
            window.soundSystem.tick();

            if (count > 8) {
                clearInterval(interval);
                this.finalizeRoll();
            }
        }, 60);
    }

    finalizeRoll() {
        this.isRolling = false;
        const rollBtn = document.getElementById('limbo-roll-btn');
        if (rollBtn) rollBtn.disabled = false;

        // True outcome generator with 1% house edge
        const rand = Math.random();
        const outcome = +(99 / (rand * 100)).toFixed(2);

        const numEl = document.getElementById('limbo-result-number');
        if (numEl) numEl.textContent = `${outcome.toFixed(2)}x`;

        if (outcome >= this.targetMultiplier) {
            const winAmount = Math.floor(this.betAmount * this.targetMultiplier);
            window.appState.addWallet(winAmount);
            window.soundSystem.win();
            if (numEl) numEl.className = 'limbo-result win-glow';
            window.showToast(`🚀 Target HIT! Won ₹${winAmount.toLocaleString()} at ${this.targetMultiplier}x!`, 'success');
        } else {
            window.soundSystem.lose();
            if (numEl) numEl.className = 'limbo-result lose-glow';
            window.showToast(`Missed! Generated ${outcome.toFixed(2)}x`, 'info');
        }
    }

    destroy() {}
}

class DiceGame {
    constructor() {
        this.betAmount = 100;
        this.sliderValue = 50;
        this.isRollOver = false;
        this.isRolling = false;
    }

    init() {
        this.updateStats();
    }

    setSlider(val) {
        this.sliderValue = parseInt(val);
        this.updateStats();
    }

    toggleMode() {
        this.isRollOver = !this.isRollOver;
        this.updateStats();
    }

    updateStats() {
        const winChance = this.isRollOver ? (100 - this.sliderValue) : this.sliderValue;
        const multiplier = +(98.5 / winChance).toFixed(2);

        const chanceEl = document.getElementById('dice-win-chance');
        const multEl = document.getElementById('dice-multiplier');
        const modeBtn = document.getElementById('dice-mode-btn');

        if (chanceEl) chanceEl.textContent = `${winChance}%`;
        if (multEl) multEl.textContent = `${multiplier}x`;
        if (modeBtn) modeBtn.textContent = this.isRollOver ? 'Roll Over' : 'Roll Under';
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

        const rollBtn = document.getElementById('dice-roll-btn');
        const diceValEl = document.getElementById('dice-result-value');
        if (rollBtn) rollBtn.disabled = true;

        let spins = 0;
        const interval = setInterval(() => {
            spins++;
            const randVal = Math.floor(Math.random() * 100);
            if (diceValEl) diceValEl.textContent = randVal;
            window.soundSystem.tick();

            if (spins > 10) {
                clearInterval(interval);
                this.finalizeDiceRoll();
            }
        }, 50);
    }

    finalizeDiceRoll() {
        this.isRolling = false;
        const rollBtn = document.getElementById('dice-roll-btn');
        if (rollBtn) rollBtn.disabled = false;

        const resultVal = Math.floor(Math.random() * 100);
        const diceValEl = document.getElementById('dice-result-value');
        if (diceValEl) diceValEl.textContent = resultVal;

        const won = this.isRollOver ? (resultVal > this.sliderValue) : (resultVal < this.sliderValue);
        const winChance = this.isRollOver ? (100 - this.sliderValue) : this.sliderValue;
        const multiplier = +(98.5 / winChance).toFixed(2);

        if (won) {
            const winAmount = Math.floor(this.betAmount * multiplier);
            window.appState.addWallet(winAmount);
            window.soundSystem.win();
            if (diceValEl) diceValEl.className = 'dice-result win-glow';
            window.showToast(`🎲 WIN! Rolled ${resultVal}. Won ₹${winAmount.toLocaleString()}!`, 'success');
        } else {
            window.soundSystem.lose();
            if (diceValEl) diceValEl.className = 'dice-result lose-glow';
            window.showToast(`Rolled ${resultVal}. Better luck next roll!`, 'info');
        }
    }

    destroy() {}
}

window.LimboGame = LimboGame;
window.DiceGame = DiceGame;
