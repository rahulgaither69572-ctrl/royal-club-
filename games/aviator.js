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
        this.restartTimeout = null;
        this.autoCashout = 0; // 0 = disabled, >= 1.10 = auto cashout target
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

    setAutoCashout(val) {
        const parsed = parseFloat(val);
        this.autoCashout = (!isNaN(parsed) && parsed >= 1.10) ? Math.min(100, parsed) : 0;
    }

    setBet(amt) {
        if (this.hasBet && this.state !== 'CRASHED') {
            window.showToast("Bet changes will apply on next round!", "info");
            return;
        }
        this.betAmount = amt;
        this.updateButtons();
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const rect = this.canvas.parentElement.getBoundingClientRect();
        this.canvas.width = rect.width || 600;
        this.canvas.height = 280;
    }

    renderHistory() {
        const wrap = document.getElementById('aviator-history');
        if (!wrap) return;
        wrap.innerHTML = this.history.slice(-12).map(m => {
            const cls = m >= 10 ? 'badge-super' : (m >= 2 ? 'badge-high' : 'badge-low');
            return `<span class="aviator-badge ${cls}">${m.toFixed(2)}x</span>`;
        }).join('');
    }

    generateCrashPoint() {
        // Dynamic Aviator crash curve: mix of early crashes near 1x and frequent long flights (10x - 80x+)
        const r = window.fairnessEngine ? window.fairnessEngine.nextFloat('aviator') : Math.random();
        const hashEl = document.getElementById('aviator-fair-hash');
        if (hashEl && window.fairnessEngine && window.fairnessEngine.lastRoundHash) {
            hashEl.textContent = `🛡️ Hash: ${window.fairnessEngine.lastRoundHash.slice(0, 10)}...`;
        }
        if (r < 0.06) return 1.00; // Instant crash
        if (r < 0.28) return +(1.02 + Math.random() * 0.45).toFixed(2); // Early crash near 1x (1.02x - 1.47x)
        if (r < 0.62) return +(1.50 + Math.random() * 3.00).toFixed(2); // Medium flight (1.50x - 4.50x)
        if (r < 0.85) return +(4.50 + Math.random() * 10.50).toFixed(2); // Long flight (4.50x - 15.00x)
        if (r < 0.96) return +(15.00 + Math.random() * 35.00).toFixed(2); // Big flight (15x - 50x)
        return +(50.00 + Math.random() * 50.00).toFixed(2); // Mega flight (50x - 100x)
    }

    startWaitingRound() {
        this.state = 'WAITING';
        this.multiplier = 1.00;
        this.hasCashedOut = false;
        this.waitTimer = 5;

        const multEl = document.getElementById('aviator-multiplier-text');
        if (multEl) {
            multEl.textContent = '1.00x';
            multEl.style.color = '#fff';
        }

        this.updateButtons();
        this.drawScene(0, 0, false);

        const statusEl = document.getElementById('aviator-status-text');
        if (statusEl) statusEl.innerHTML = `<span style="color:#00e676;">NEXT FLIGHT IN <strong id="av-timer">${this.waitTimer}</strong>s</span>`;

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
            window.showToast("Wait for current flight to finish!", "warning");
            return;
        }
        if (this.hasBet) {
            // Allow cancelling bet during waiting phase
            window.appState.addWallet(this.betAmount);
            this.hasBet = false;
            window.soundSystem.click();
            this.updateButtons();
            window.showToast("Bet cancelled & refunded!", "info");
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
        window.showToast(`Bet ₹${this.betAmount} placed! Takeoff soon...`, 'success');
    }

    cashOut() {
        if (this.state !== 'FLYING' || !this.hasBet || this.hasCashedOut) return;

        this.hasCashedOut = true;
        const winAmount = Math.floor(this.betAmount * this.multiplier);
        window.appState.addWallet(winAmount);
        window.soundSystem.win();
        if (window.fairnessEngine) {
            window.fairnessEngine.recordBet('Aviator', this.betAmount, this.multiplier, winAmount);
        }

        const multEl = document.getElementById('aviator-multiplier-text');
        if (multEl) multEl.style.color = '#00e676';

        window.showToast(`🎉 Cashed out ₹${winAmount.toLocaleString()} at ${this.multiplier.toFixed(2)}x!`, 'success');
        this.updateButtons();
    }

    launchFlight() {
        this.state = 'FLYING';
        this.crashPoint = this.generateCrashPoint();
        this.startTime = performance.now();
        this.resizeCanvas();
        this.updateButtons();
        window.soundSystem.cardFlip();

        const statusEl = document.getElementById('aviator-status-text');
        if (statusEl) statusEl.innerHTML = `<span style="color:#ffd700; font-weight:700;">✈️ IN FLIGHT</span>`;

        const animate = (time) => {
            if (this.state !== 'FLYING') return;

            const elapsedSec = (time - this.startTime) / 1000;
            // Smooth Spribe-style exponential takeoff curve (starts steady, accelerates at higher multipliers)
            this.multiplier = +Math.exp(0.165 * elapsedSec).toFixed(2);

            const multEl = document.getElementById('aviator-multiplier-text');
            if (multEl) multEl.textContent = `${this.multiplier.toFixed(2)}x`;

            // Auto Cashout trigger if enabled and not crashed
            if (this.hasBet && !this.hasCashedOut && this.autoCashout >= 1.10 && this.multiplier >= this.autoCashout && this.multiplier < this.crashPoint) {
                this.multiplier = this.autoCashout;
                this.cashOut();
            }

            const cashBtn = document.getElementById('aviator-cashout-btn');
            if (cashBtn && this.hasBet && !this.hasCashedOut) {
                cashBtn.innerHTML = `CASH OUT<br>₹${Math.floor(this.betAmount * this.multiplier).toLocaleString()}`;
            }

            const progress = Math.min(1, elapsedSec / 9);
            const w = this.canvas.width;
            const h = this.canvas.height;
            const px = 40 + (w - 90) * Math.min(1, progress * 1.15);
            const py = (h - 35) - (h - 90) * Math.pow(progress, 1.4);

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

        const multEl = document.getElementById('aviator-multiplier-text');
        if (multEl) {
            multEl.textContent = `${this.crashPoint.toFixed(2)}x`;
            multEl.style.color = '#ff3366';
        }

        this.history.push(this.crashPoint);
        if (this.history.length > 20) this.history.shift();
        this.renderHistory();

        const statusEl = document.getElementById('aviator-status-text');
        if (statusEl) statusEl.innerHTML = `<span style="color:#ff3366; font-weight:800;">FLEW AWAY AT ${this.crashPoint.toFixed(2)}x</span>`;

        if (this.hasBet && !this.hasCashedOut) {
            if (window.fairnessEngine) {
                window.fairnessEngine.recordBet('Aviator', this.betAmount, 0, 0);
            }
            window.showToast(`Plane flew away at ${this.crashPoint.toFixed(2)}x!`, 'error');
        }

        this.hasBet = false;
        this.hasCashedOut = false;
        this.updateButtons();

        this.restartTimeout = setTimeout(() => {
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
            ctx.beginPath();
            ctx.moveTo(40, h - 35);
            ctx.quadraticCurveTo(w * 0.4, h - 35, planeX, planeY);
            ctx.strokeStyle = '#e11d48';
            ctx.lineWidth = 4;
            ctx.stroke();

            ctx.lineTo(planeX, h - 35);
            ctx.lineTo(40, h - 35);
            const grad = ctx.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, 'rgba(225, 29, 72, 0.35)');
            grad.addColorStop(1, 'rgba(225, 29, 72, 0.0)');
            ctx.fillStyle = grad;
            ctx.fill();

            // Draw Jet Plane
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
            ctx.fillStyle = '#b71c1c';
            ctx.fillRect(-6, -14, 8, 28);
            ctx.fillStyle = 'rgba(255, 215, 0, 0.85)';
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
            betBtn.style.display = 'inline-block';
            if (this.hasBet) {
                betBtn.textContent = `CANCEL BET (₹${this.betAmount})`;
                betBtn.style.background = 'linear-gradient(135deg, #ef4444, #b91c1c)';
                betBtn.style.color = '#fff';
            } else {
                betBtn.textContent = `BET ₹${this.betAmount}`;
                betBtn.style.background = 'linear-gradient(135deg, #ffd700, #ff9900)';
                betBtn.style.color = '#000';
            }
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
        if (this.restartTimeout) clearTimeout(this.restartTimeout);
    }
}

window.AviatorGame = AviatorGame;
