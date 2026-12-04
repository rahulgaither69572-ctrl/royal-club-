// Balloon Mania Game
class BalloonManiaGame {
    constructor() {
        this.betAmount = 100;
        this.multiplier = 1.00;
        this.burstPoint = 2.50;
        this.isPumping = false;
        this.hasBurst = false;
        this.hasCashedOut = false;
        this.pumpInterval = null;
    }

    init() {
        this.resetBalloon();
    }

    generateBurstPoint() {
        const rand = Math.random();
        if (rand < 0.1) return 1.10;
        if (rand < 0.5) return +(1.15 + Math.random() * 1.5).toFixed(2);
        if (rand < 0.8) return +(2.5 + Math.random() * 4.0).toFixed(2);
        return +(6.0 + Math.random() * 15.0).toFixed(2);
    }

    resetBalloon() {
        this.multiplier = 1.00;
        this.isPumping = false;
        this.hasBurst = false;
        this.hasCashedOut = false;
        this.burstPoint = this.generateBurstPoint();

        const b = document.getElementById('balloon-visual');
        if (b) {
            b.style.transform = 'scale(1)';
            b.className = 'balloon-shape';
            b.innerHTML = '<span id="bm-mult-display">1.00x</span>';
        }

        const pumpBtn = document.getElementById('bm-pump-btn');
        const cashBtn = document.getElementById('bm-cash-btn');
        if (pumpBtn) pumpBtn.disabled = false;
        if (cashBtn) cashBtn.disabled = true;
    }

    startPump() {
        if (this.hasBurst || this.hasCashedOut) return;

        if (!this.isPumping) {
            if (window.appState.wallet < this.betAmount) {
                window.showToast("Insufficient Balance! Recharge chips.", "error");
                return;
            }
            window.appState.deductWallet(this.betAmount);
            window.soundSystem.chip();
            this.isPumping = true;
        }

        const cashBtn = document.getElementById('bm-cash-btn');
        if (cashBtn) cashBtn.disabled = false;

        this.pumpStep();
    }

    pumpStep() {
        if (this.hasBurst || this.hasCashedOut) return;

        window.soundSystem.tick();
        this.multiplier = +(this.multiplier + 0.15 + Math.random() * 0.1).toFixed(2);

        const b = document.getElementById('balloon-visual');
        const multDisplay = document.getElementById('bm-mult-display');
        const cashBtn = document.getElementById('bm-cash-btn');

        if (b) {
            const scale = Math.min(2.8, 1 + (this.multiplier - 1) * 0.35);
            b.style.transform = `scale(${scale})`;
            if (this.multiplier > 4.0) b.classList.add('balloon-danger');
        }

        if (multDisplay) multDisplay.textContent = `${this.multiplier.toFixed(2)}x`;
        if (cashBtn) cashBtn.innerHTML = `CASH OUT<br>₹${Math.floor(this.betAmount * this.multiplier)}`;

        // Check if burst point reached
        if (this.multiplier >= this.burstPoint) {
            this.burstBalloon();
        }
    }

    burstBalloon() {
        this.hasBurst = true;
        this.isPumping = false;
        window.soundSystem.lose();

        const b = document.getElementById('balloon-visual');
        if (b) {
            b.className = 'balloon-shape balloon-popped';
            b.innerHTML = '💥 POP!';
        }

        const pumpBtn = document.getElementById('bm-pump-btn');
        const cashBtn = document.getElementById('bm-cash-btn');
        if (pumpBtn) pumpBtn.disabled = true;
        if (cashBtn) cashBtn.disabled = true;

        window.showToast(`Balloon popped at ${this.multiplier.toFixed(2)}x!`, 'error');

        setTimeout(() => {
            this.resetBalloon();
        }, 2500);
    }

    cashOut() {
        if (!this.isPumping || this.hasBurst || this.hasCashedOut) return;

        this.hasCashedOut = true;
        this.isPumping = false;
        const winAmount = Math.floor(this.betAmount * this.multiplier);
        window.appState.addWallet(winAmount);
        window.soundSystem.win();

        window.showToast(`🎉 Cashed out ₹${winAmount.toLocaleString()} at ${this.multiplier.toFixed(2)}x!`, 'success');

        const pumpBtn = document.getElementById('bm-pump-btn');
        const cashBtn = document.getElementById('bm-cash-btn');
        if (pumpBtn) pumpBtn.disabled = true;
        if (cashBtn) cashBtn.disabled = true;

        setTimeout(() => {
            this.resetBalloon();
        }, 2200);
    }

    destroy() {
        if (this.pumpInterval) clearInterval(this.pumpInterval);
    }
}

window.BalloonManiaGame = BalloonManiaGame;
