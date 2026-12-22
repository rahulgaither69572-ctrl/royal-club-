// Balloon Mania Game (Supports Click & Hold Auto-Pump)
class BalloonManiaGame {
    constructor() {
        this.betAmount = 100;
        this.multiplier = 1.00;
        this.burstPoint = 2.50;
        this.isPumping = false;
        this.hasBurst = false;
        this.hasCashedOut = false;
        this.holdInterval = null;
        this.resetTimeout = null;
    }

    init() {
        this.resetBalloon();
    }

    setBet(amt) {
        if (this.isPumping) {
            window.showToast("Cash out or finish this balloon first!", "warning");
            return;
        }
        this.betAmount = amt;
        this.updatePumpLabel();
    }

    generateBurstPoint() {
        // P(burst > x) = 0.97 / x, so every cashout point returns 97% on average
        return Math.min(50, 0.97 / (1 - window.fairnessEngine.nextFloat('balloon')));
    }

    updatePumpLabel() {
        const pumpBtn = document.getElementById('bm-pump-btn');
        if (pumpBtn && !this.isPumping) {
            pumpBtn.innerHTML = `PUMP BALLOON (₹${this.betAmount})`;
        } else if (pumpBtn && this.isPumping) {
            pumpBtn.innerHTML = `PUMP MORE!`;
        }
    }

    resetBalloon() {
        this.stopHold();
        this.multiplier = 1.00;
        this.isPumping = false;
        this.hasBurst = false;
        this.hasCashedOut = false;

        const b = document.getElementById('balloon-visual');
        if (b) {
            b.style.transform = 'scale(1)';
            b.className = 'balloon-shape';
            b.innerHTML = '<span id="bm-mult-display">1.00x</span>';
        }

        const pumpBtn = document.getElementById('bm-pump-btn');
        const cashBtn = document.getElementById('bm-cash-btn');
        if (pumpBtn) pumpBtn.disabled = false;
        if (cashBtn) {
            cashBtn.disabled = true;
            cashBtn.innerHTML = 'CASH OUT';
        }
        this.updatePumpLabel();
    }

    startHold() {
        this.startPump();
        this.stopHold();
        this.holdInterval = setInterval(() => {
            if (!this.hasBurst && !this.hasCashedOut) {
                this.pumpStep();
            } else {
                this.stopHold();
            }
        }, 280);
    }

    stopHold() {
        if (this.holdInterval) {
            clearInterval(this.holdInterval);
            this.holdInterval = null;
        }
    }

    startPump() {
        if (this.hasBurst || this.hasCashedOut) return;

        if (!this.isPumping) {
            if (window.appState.wallet < this.betAmount) {
                window.showToast("Insufficient Balance! Recharge chips.", "error");
                return;
            }
            window.appState.deductWallet(this.betAmount);
            this.burstPoint = this.generateBurstPoint();
            window.soundSystem.chip();
            this.isPumping = true;
            this.updatePumpLabel();
        }

        const cashBtn = document.getElementById('bm-cash-btn');
        if (cashBtn) cashBtn.disabled = false;

        this.pumpStep(); // may burst and disable the button again
    }

    pumpStep() {
        if (!this.isPumping || this.hasBurst || this.hasCashedOut) return;

        window.soundSystem.tick();
        this.multiplier = +(this.multiplier + 0.14 + Math.random() * 0.08).toFixed(2);

        const b = document.getElementById('balloon-visual');
        const multDisplay = document.getElementById('bm-mult-display');
        const cashBtn = document.getElementById('bm-cash-btn');

        if (b) {
            const scale = Math.min(2.6, 1 + (this.multiplier - 1) * 0.3);
            b.style.transform = `scale(${scale})`;
            if (this.multiplier > 3.5) b.classList.add('balloon-danger');
        }

        if (multDisplay) multDisplay.textContent = `${this.multiplier.toFixed(2)}x`;
        if (cashBtn) cashBtn.innerHTML = `CASH OUT<br>₹${Math.floor(this.betAmount * this.multiplier).toLocaleString()}`;

        if (this.multiplier >= this.burstPoint) {
            this.burstBalloon();
        }
    }

    burstBalloon() {
        this.stopHold();
        this.hasBurst = true;
        this.isPumping = false;
        window.soundSystem.lose();
        window.fairnessEngine.recordBet('Balloon Mania', this.betAmount, 0, 0);

        const b = document.getElementById('balloon-visual');
        if (b) {
            b.className = 'balloon-shape balloon-popped';
            b.innerHTML = '💥 POP!';
            b.style.transform = 'scale(1.4)';
        }

        const pumpBtn = document.getElementById('bm-pump-btn');
        const cashBtn = document.getElementById('bm-cash-btn');
        if (pumpBtn) pumpBtn.disabled = true;
        if (cashBtn) cashBtn.disabled = true;

        window.showToast(`Balloon popped at ${this.multiplier.toFixed(2)}x!`, 'error');

        this.resetTimeout = setTimeout(() => {
            this.resetBalloon();
        }, 2300);
    }

    cashOut() {
        if (!this.isPumping || this.hasBurst || this.hasCashedOut) return;

        this.stopHold();
        this.hasCashedOut = true;
        this.isPumping = false;
        const winAmount = Math.floor(this.betAmount * this.multiplier);
        window.appState.addWallet(winAmount);
        window.fairnessEngine.recordBet('Balloon Mania', this.betAmount, this.multiplier, winAmount);
        window.soundSystem.win();

        window.showToast(`🎉 Cashed out ₹${winAmount.toLocaleString()} at ${this.multiplier.toFixed(2)}x!`, 'success');

        const pumpBtn = document.getElementById('bm-pump-btn');
        const cashBtn = document.getElementById('bm-cash-btn');
        if (pumpBtn) pumpBtn.disabled = true;
        if (cashBtn) cashBtn.disabled = true;

        this.resetTimeout = setTimeout(() => {
            this.resetBalloon();
        }, 2000);
    }

    destroy() {
        this.cashOut(); // leaving mid-round takes the current win
        this.stopHold();
        if (this.resetTimeout) clearTimeout(this.resetTimeout);
    }
}

window.BalloonManiaGame = BalloonManiaGame;
