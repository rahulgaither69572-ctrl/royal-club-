// Aviator Crash Game Engine
class AviatorGame {
    constructor() {
        this.betAmount = 100;
        this.state = 'WAITING'; // WAITING, FLYING, CRASHED
        this.multiplier = 1.00;
        this.crashPoint = 2.00;
        this.hasBet = false;
        this.hasCashedOut = false;
        this.animFrame = null;
        this.startTime = null;
        this.canvas = null;
        this.ctx = null;
        this.history = [1.45, 2.80, 1.15, 8.42, 1.95, 14.20, 1.05, 3.12];
        this.waitTimer = 5;
        this.waitInterval = null;
    }

    init() {
        this.canvas = document.getElementById('aviator-canvas');
        if (this.canvas) {
            this.ctx = this.canvas.getContext('2d');
            this.resizeCanvas();
        }
        this.renderHistory();
        this.startWaitingRound();
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const rect = this.canvas.parentElement.getBoundingClientRect();
        this.canvas.width = rect.width || 600;
        this.canvas.height = 300;
    }

    renderHistory() {
        const wrap = document.getElementById('aviator-history');
        if (!wrap) return;
        wrap.innerHTML = this.history.slice(-10).map(m => {
            const cls = m >= 10 ? 'badge-super' : (m >= 2 ? 'badge-high' : 'badge-low');
            return `<span class="aviator-badge ${cls}">${m.toFixed(2)}x</span>`;
        }).join('');
    }

    generateCrashPoint() {
        const rand = Math.random();
        if (rand < 0.05) return 1.00; // instant crash
        if (rand < 0.5) return +(1.01 + Math.random() * 1.5).toFixed(2);
        if (rand < 0.8) return +(2.0 + Math.random() * 3.0).toFixed(2);
        if (rand < 0.95) return +(5.0 + Math.random() * 10.0).toFixed(2);
        return +(15.0 + Math.random() * 35.0).toFixed(2);
    }

    startWaitingRound() {
        this.state = 'WAITING';
        this.multiplier = 1.00;
        this.hasCashedOut = false;
        this.waitTimer = 5;

        this.updateButtons();
        this.drawScene(0, 0, false);

        const statusEl = document.getElementById('aviator-status-text');
        if (statusEl) statusEl.innerHTML = `<span style="color:#00e676;">NEXT ROUND IN <strong id="av-timer">${this.waitTimer}</strong>s</span>`;

        if (this.waitInterval) clearInterval(this.waitInterval);
        this.waitInterval = setInterval(() => {
            this.waitTimer--;
            const timerEl = document.getElementById('av-timer');
            if (timerEl) timerEl.textContent = this.waitTimer;

            if (this.waitTimer <= 0) {
                clearInterval(this.waitInterval);
                this.launchFlight();
            }
        }, 1000);
    }

    placeBet() {
        if (this.state !== 'WAITING') {
            window.showToast("Wait for next round to bet!", "warning");
            return;
        }
        if (this.hasBet) {
            window.showToast("Bet already placed for this round!", "info");
            return;
        }
        if (window.appState.wallet < this.betAmount) {
            window.showToast("Insufficient Balance! Recharge chips.", "error");
            return;
        }

        window.appState.deductWallet(this.betAmount);
        this.hasBet = true;
        window.soundSystem.chip();
        this.updateButtons();
        window.showToast(`Bet ₹${this.betAmount} placed on Aviator!`, 'success');
    }

    cashOut() {
        if (this.state !== 'FLYING' || !this.hasBet || this.hasCashedOut) return;

        this.hasCashedOut = true;
        const winAmount = Math.floor(this.betAmount * this.multiplier);
        window.appState.addWallet(winAmount);
        window.soundSystem.win();

        window.showToast(`🎉 Cashed out ₹${winAmount.toLocaleString()} at ${this.multiplier.toFixed(2)}x!`, 'success');
        this.updateButtons();
    }

    launchFlight() {
        this.state = 'FLYING';
        this.crashPoint = this.generateCrashPoint();
        this.startTime = performance.now();
        this.updateButtons();
        window.soundSystem.cardFlip();

        const animate = (time) => {
            if (this.state !== 'FLYING') return;

            const elapsedSec = (time - this.startTime) / 1000;
            // Exponential multiplier curve: 1.00 + (elapsedSec ^ 1.6) * 0.4
            this.multiplier = +(1.00 + Math.pow(elapsedSec, 1.45) * 0.45).toFixed(2);

            const multEl = document.getElementById('aviator-multiplier-text');
            if (multEl) multEl.textContent = `${this.multiplier.toFixed(2)}x`;

            const cashBtn = document.getElementById('aviator-cashout-btn');
            if (cashBtn && this.hasBet && !this.hasCashedOut) {
                cashBtn.innerHTML = `CASH OUT<br>₹${Math.floor(this.betAmount * this.multiplier)}`;
            }

            // Plane coordinates (start bottom-left, arc to top-right)
            const progress = Math.min(1, elapsedSec / 10);
            const w = this.canvas.width;
            const h = this.canvas.height;
            const px = 40 + (w - 100) * Math.min(1, progress * 1.2);
            const py = (h - 40) - (h - 100) * Math.pow(progress, 1.6);

            this.drawScene(px, py, true);

            if (this.multiplier >= this.crashPoint) {
                this.crashFlight();
                return;
            }

            this.animFrame = requestAnimationFrame(animate);
        };

        this.animFrame = requestAnimationFrame(animate);
    }

    crashFlight() {
        this.state = 'CRASHED';
        cancelAnimationFrame(this.animFrame);
        window.soundSystem.lose();

        this.history.push(this.crashPoint);
        if (this.history.length > 20) this.history.shift();
        this.renderHistory();

        const statusEl = document.getElementById('aviator-status-text');
        if (statusEl) statusEl.innerHTML = `<span style="color:#ff3366; font-weight:800;">FLEW AWAY AT ${this.crashPoint.toFixed(2)}x</span>`;

        if (this.hasBet && !this.hasCashedOut) {
            window.showToast(`Plane flew away at ${this.crashPoint.toFixed(2)}x!`, 'error');
        }

        this.hasBet = false;
        this.hasCashedOut = false;
        this.updateButtons();

        setTimeout(() => {
            this.startWaitingRound();
        }, 3000);
    }

    drawScene(planeX, planeY, isFlying) {
        if (!this.ctx || !this.canvas) return;
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;

        ctx.clearRect(0, 0, w, h);

        // Runway grid
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
        ctx.lineWidth = 1;
        for (let x = 0; x < w; x += 40) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
        }
        for (let y = 0; y < h; y += 40) {
            ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        }

        if (isFlying) {
            // Glowing flight curve
            ctx.beginPath();
            ctx.moveTo(40, h - 40);
            ctx.quadraticCurveTo(w * 0.4, h - 40, planeX, planeY);
            ctx.strokeStyle = '#e11d48';
            ctx.lineWidth = 4;
            ctx.stroke();

            // Gradient fill under curve
            ctx.lineTo(planeX, h - 40);
            ctx.lineTo(40, h - 40);
            const grad = ctx.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, 'rgba(225, 29, 72, 0.35)');
            grad.addColorStop(1, 'rgba(225, 29, 72, 0.0)');
            ctx.fillStyle = grad;
            ctx.fill();

            // Draw Red Jet Plane
            ctx.save();
            ctx.translate(planeX, planeY);
            ctx.rotate(-0.25);
            ctx.fillStyle = '#ff1744';
            ctx.beginPath();
            ctx.moveTo(20, 0);
            ctx.lineTo(-15, -8);
            ctx.lineTo(-8, 0);
            ctx.lineTo(-15, 8);
            ctx.closePath();
            ctx.fill();
            // Wing
            ctx.fillStyle = '#b71c1c';
            ctx.fillRect(-6, -14, 8, 28);
            // Jet exhaust glow
            ctx.fillStyle = 'rgba(255, 215, 0, 0.8)';
            ctx.beginPath();
            ctx.arc(-16, 0, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    updateButtons() {
        const betBtn = document.getElementById('aviator-bet-btn');
        const cashBtn = document.getElementById('aviator-cashout-btn');
        if (!betBtn || !cashBtn) return;

        if (this.state === 'WAITING') {
            betBtn.style.display = this.hasBet ? 'none' : 'inline-block';
            cashBtn.style.display = 'none';
        } else if (this.state === 'FLYING') {
            betBtn.style.display = 'none';
            cashBtn.style.display = (this.hasBet && !this.hasCashedOut) ? 'inline-block' : 'none';
        } else {
            betBtn.style.display = 'none';
            cashBtn.style.display = 'none';
        }
    }

    destroy() {
        cancelAnimationFrame(this.animFrame);
        if (this.waitInterval) clearInterval(this.waitInterval);
    }
}

window.AviatorGame = AviatorGame;
