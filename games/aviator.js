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
        this.history = Array.from({ length: 8 }, () => Math.min(100, Math.max(1, Math.floor(97 / (1 - Math.random())) / 100)));
        this.waitTimer = 5;
        this.waitInterval = null;
        this.restartTimeout = null;
        this.autoCashout = 0; // 0 = disabled, >= 1.01 = auto cashout target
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
        this.autoCashout = (!isNaN(parsed) && parsed >= 1.01) ? Math.min(100, parsed) : 0;
    }

    setBet(amt) {
        if (this.hasBet && this.state !== 'CRASHED') {
            window.showToast("Your bet is already placed. Change it after this round.", "info");
            return;
        }
        this.betAmount = amt;
        this.updateButtons();
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const dpr = window.devicePixelRatio || 1;
        this.width = this.canvas.clientWidth || 600;
        this.height = this.canvas.clientHeight || 280;
        this.canvas.width = Math.round(this.width * dpr);
        this.canvas.height = Math.round(this.height * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    renderHistory() {
        const wrap = document.getElementById('aviator-history');
        if (!wrap) return;
        wrap.innerHTML = this.history.slice(-12).reverse().map(m => {
            const cls = m >= 10 ? 'badge-super' : (m >= 2 ? 'badge-high' : 'badge-low');
            return `<span class="aviator-badge ${cls}">${m.toFixed(2)}x</span>`;
        }).join('');
    }

    generateCrashPoint() {
        const r = window.fairnessEngine.nextFloat('aviator');
        const hashEl = document.getElementById('aviator-fair-hash');
        if (hashEl && window.fairnessEngine && window.fairnessEngine.lastRoundHash) {
            hashEl.textContent = `Hash: ${window.fairnessEngine.lastRoundHash.slice(0, 10)}...`;
        }
        // P(crash >= x) = 0.97 / x, so every cashout target returns 97% on average
        const point = Math.floor(97 / (1 - r)) / 100;
        return Math.min(100, Math.max(1.00, point));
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
        this.drawScene(0);

        const statusEl = document.getElementById('aviator-status-text');
        if (statusEl) statusEl.innerHTML = `<span style="color:#45c486;">NEXT FLIGHT IN <strong id="av-timer">${this.waitTimer}</strong>s</span>`;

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
            this.hasBet = false;
            window.appState.creditWallet(this.betAmount);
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

    multiplierAt(seconds) {
        return Math.floor(Math.exp(0.165 * Math.max(0, seconds)) * 100) / 100;
    }

    cashOut(atMultiplier = null) {
        if (this.state !== 'FLYING' || !this.hasBet || this.hasCashedOut) return;
        // A paused tab can be behind the real flight, so check the clock before paying
        if (atMultiplier === null) {
            this.multiplier = this.multiplierAt((performance.now() - this.startTime) / 1000);
            if (this.multiplier >= this.crashPoint) {
                if (this.autoCashout < 1.01 || this.autoCashout > this.crashPoint) {
                    this.crashFlight();
                    return;
                }
                atMultiplier = this.autoCashout;
            }
        }
        if (atMultiplier !== null) this.multiplier = atMultiplier;

        this.hasCashedOut = true;
        const winAmount = Math.floor(this.betAmount * this.multiplier);
        window.appState.addWallet(winAmount);
        window.soundSystem.win();
        if (window.fairnessEngine) {
            window.fairnessEngine.recordBet('Aviator', this.betAmount, this.multiplier, winAmount);
        }

        const multEl = document.getElementById('aviator-multiplier-text');
        if (multEl) multEl.style.color = '#45c486';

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
        if (statusEl) statusEl.innerHTML = `<span style="color:#dcb15c; font-weight:700;">IN FLIGHT</span>`;

        const animate = (time) => {
            if (this.state !== 'FLYING') return;

            const elapsed = Math.max(0, (time - this.startTime) / 1000);
            this.multiplier = this.multiplierAt(elapsed);

            // Compare the target (not the frame's multiplier) with the crash point, so a frame skipping past both still pays
            if (this.hasBet && !this.hasCashedOut && this.autoCashout >= 1.01 && this.multiplier >= this.autoCashout && this.autoCashout <= this.crashPoint) {
                const current = this.multiplier;
                this.cashOut(this.autoCashout);
                this.multiplier = current;
            }

            if (this.multiplier >= this.crashPoint) {
                this.crashFlight();
                return;
            }

            const multEl = document.getElementById('aviator-multiplier-text');
            if (multEl) multEl.textContent = `${this.multiplier.toFixed(2)}x`;

            const cashBtn = document.getElementById('aviator-cashout-btn');
            if (cashBtn && this.hasBet && !this.hasCashedOut) {
                cashBtn.innerHTML = `CASH OUT<br>₹${Math.floor(this.betAmount * this.multiplier).toLocaleString()}`;
            }

            this.drawScene(elapsed);
            this.animFrame = requestAnimationFrame(animate);
        };

        this.animFrame = requestAnimationFrame(animate);
    }

    // The curve stays put while the plane leaves the screen
    animateFlyAway() {
        const flightTime = Math.log(this.crashPoint) / 0.165;
        const start = performance.now();
        const step = (time) => {
            if (this.state !== 'CRASHED') return;
            const progress = Math.max(0, (time - start) / 700);
            this.drawScene(flightTime, Math.min(1, progress));
            if (progress < 1) this.animFrame = requestAnimationFrame(step);
        };
        this.animFrame = requestAnimationFrame(step);
    }

    crashFlight() {
        this.state = 'CRASHED';
        cancelAnimationFrame(this.animFrame);
        window.soundSystem.lose();

        const multEl = document.getElementById('aviator-multiplier-text');
        if (multEl) {
            multEl.textContent = `${this.crashPoint.toFixed(2)}x`;
            multEl.style.color = '#ef6a6a';
        }

        this.history.push(this.crashPoint);
        if (this.history.length > 20) this.history.shift();
        this.renderHistory();

        const statusEl = document.getElementById('aviator-status-text');
        if (statusEl) statusEl.innerHTML = `<span style="color:#ef6a6a; font-weight:800;">FLEW AWAY AT ${this.crashPoint.toFixed(2)}x</span>`;

        if (this.hasBet && !this.hasCashedOut) {
            if (window.fairnessEngine) {
                window.fairnessEngine.recordBet('Aviator', this.betAmount, 0, 0);
            }
            window.showToast(`Plane flew away at ${this.crashPoint.toFixed(2)}x!`, 'error');
        }

        this.hasBet = false;
        this.hasCashedOut = false;
        this.updateButtons();
        this.animateFlyAway();

        this.restartTimeout = setTimeout(() => {
            this.startWaitingRound();
        }, 3000);
    }

    // Draws the real multiplier curve. The axes grow with the flight, so the plane never runs out of room.
    drawScene(elapsed, flyAway = 0) {
        if (!this.ctx || !this.canvas) return;
        const dpr = window.devicePixelRatio || 1;
        if (this.canvas.clientWidth && (this.canvas.clientWidth !== this.width || this.canvas.width !== Math.round(this.width * dpr))) this.resizeCanvas();

        const ctx = this.ctx;
        const w = this.width;
        const h = this.height;
        const left = 44;
        const base = h - 28;
        const spanX = (w - left) * 0.84;
        const spanY = base - 50;
        const maxTime = Math.max(8, elapsed);
        const maxGain = Math.exp(0.165 * maxTime) - 1;
        const toX = t => left + (t / maxTime) * spanX;
        const toY = t => base - ((Math.exp(0.165 * t) - 1) / maxGain) * spanY;
        const niceStep = range => [0.5, 1, 2, 5, 10, 20, 50].find(s => range / s <= 5) || 100;

        ctx.clearRect(0, 0, w, h);
        ctx.font = '11px Archivo, sans-serif';
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.fillStyle = '#7d8487';

        ctx.textAlign = 'right';
        const gainStep = niceStep(maxGain);
        for (let g = 0; base - (g / maxGain) * spanY > 12; g += gainStep) {
            const y = base - (g / maxGain) * spanY;
            ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(w, y); ctx.stroke();
            ctx.fillText(`${+(1 + g).toFixed(1)}x`, left - 8, y + 4);
        }
        ctx.textAlign = 'center';
        const timeStep = niceStep(maxTime);
        for (let t = timeStep; toX(t) < w - 8; t += timeStep) {
            ctx.beginPath(); ctx.moveTo(toX(t), 0); ctx.lineTo(toX(t), base); ctx.stroke();
            ctx.fillText(`${t}s`, toX(t), h - 10);
        }

        const crashed = flyAway > 0;
        const endX = toX(elapsed);
        const endY = toY(elapsed);

        if (elapsed > 0) {
            ctx.beginPath();
            ctx.moveTo(left, base);
            for (let i = 1; i <= 60; i++) ctx.lineTo(toX(elapsed * i / 60), toY(elapsed * i / 60));
            ctx.strokeStyle = crashed ? '#ef6a6a' : '#dcb15c';
            ctx.lineWidth = 4;
            ctx.lineJoin = 'round';
            ctx.stroke();
            ctx.lineTo(endX, base);
            ctx.closePath();
            ctx.fillStyle = crashed ? 'rgba(239, 106, 106, 0.12)' : 'rgba(220, 177, 92, 0.16)';
            ctx.fill();
        }
        if (flyAway >= 1) return;

        // Plane points along the curve
        const slope = (0.165 * Math.exp(0.165 * elapsed) / maxGain * spanY) / (spanX / maxTime);
        const angle = elapsed > 0 ? Math.min(0.9, Math.atan(slope)) : 0;
        const exit = flyAway * flyAway * (w + h);
        const bob = elapsed > 0 && !crashed ? Math.sin(elapsed * 3) * 2 : 0;

        ctx.save();
        ctx.translate(endX + Math.cos(angle) * exit, endY - Math.sin(angle) * exit + bob);
        ctx.rotate(-angle);
        const shape = (points, color) => {
            ctx.beginPath();
            points.forEach(([x, y]) => ctx.lineTo(x, y));
            ctx.closePath();
            ctx.fillStyle = color;
            ctx.fill();
        };
        shape([[2, 0], [-8, -20], [0, -20], [14, 0], [0, 20], [-8, 20]], '#dcb15c');
        shape([[-16, 0], [-22, -9], [-16, -9], [-8, 0], [-16, 9], [-22, 9]], '#dcb15c');
        ctx.beginPath();
        ctx.ellipse(3, 0, 23, 5, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#f6efe0';
        ctx.fill();
        ctx.restore();
    }

    updateButtons() {
        const betBtn = document.getElementById('aviator-bet-btn');
        const cashBtn = document.getElementById('aviator-cashout-btn');
        if (!betBtn || !cashBtn) return;

        const waiting = this.state === 'WAITING';
        const canCashOut = this.state === 'FLYING' && this.hasBet && !this.hasCashedOut;

        cashBtn.style.display = canCashOut ? '' : 'none';
        betBtn.style.display = canCashOut ? 'none' : '';
        betBtn.disabled = !waiting;
        betBtn.classList.toggle('btn-cancel-bet', waiting && this.hasBet);
        if (!waiting) betBtn.textContent = 'Wait for next round';
        else betBtn.textContent = this.hasBet ? `CANCEL BET (₹${this.betAmount})` : `BET ₹${this.betAmount}`;

        // Editing the target mid-flight would cash out while the number is still being typed
        const autoInput = document.getElementById('aviator-auto-cashout');
        if (autoInput) autoInput.disabled = canCashOut;
    }

    destroy() {
        if (this.hasBet && this.state === 'WAITING') {
            this.hasBet = false;
            window.appState.refundWallet(this.betAmount);
        }
        this.cashOut(); // still flying: take the current multiplier
        this.state = 'CRASHED';
        cancelAnimationFrame(this.animFrame);
        if (this.waitInterval) clearInterval(this.waitInterval);
        if (this.restartTimeout) clearTimeout(this.restartTimeout);
    }
}

window.AviatorGame = AviatorGame;
