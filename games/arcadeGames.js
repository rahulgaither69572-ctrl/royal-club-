// Arcade & Target Shooting Games: Tappy Bird & Aim and Win (Forest Arrows / Vortex)
class TappyBirdGame {
    constructor() {
        this.betAmount = 100;
        this.isPlaying = false;
        this.birdY = 150;
        this.velocity = 0;
        this.gravity = 0.36;
        this.jump = -6.2;
        this.hurdles = [];
        this.passedCount = 0;
        this.animFrame = null;
        this.canvas = null;
        this.ctx = null;
        this.keyHandler = null;
    }

    init() {
        this.canvas = document.getElementById('tappy-canvas');
        if (this.canvas) {
            this.ctx = this.canvas.getContext('2d');
            this.canvas.width = 800; // drawn at 2x for sharp screens
            this.canvas.height = 640;
            this.ctx.scale(2, 2);
            this.drawIdle();
        }
        this.keyHandler = (e) => {
            if (e.code === 'Space' && this.isPlaying) {
                e.preventDefault();
                this.flap();
            }
        };
        document.addEventListener('keydown', this.keyHandler);
        this.updateButtons();
    }

    setBet(amt) {
        if (this.isPlaying) {
            window.showToast("Cash out or finish flight first!", "warning");
            return;
        }
        this.betAmount = amt;
        this.updateButtons();
    }

    startGame() {
        if (this.isPlaying) return;
        if (window.appState.wallet < this.betAmount) {
            window.showToast("Insufficient Balance! Recharge chips.", "error");
            return;
        }

        window.appState.deductWallet(this.betAmount);
        window.soundSystem.chip();

        this.isPlaying = true;
        this.waitingForFlap = true; // the bird hovers until the first flap
        this.birdY = 150;
        this.velocity = 0;
        this.hurdles = [
            { x: 320, gapY: 130, passed: false },
            { x: 520, gapY: 175, passed: false }
        ];
        this.passedCount = 0;

        this.updateButtons();
        this.lastFrame = null;
        this.pendingMs = 0;
        this.animFrame = requestAnimationFrame(t => this.loop(t));
    }

    flap() {
        if (!this.isPlaying) return;
        this.waitingForFlap = false;
        this.velocity = this.jump;
        window.soundSystem.tick();
    }

    getMultiplier() {
        if (this.passedCount === 0) return 1.00;
        return +(1.00 + this.passedCount * 0.65).toFixed(2);
    }

    cashOut() {
        if (!this.isPlaying || this.passedCount === 0) return;

        const mult = this.getMultiplier();
        const winAmount = Math.floor(this.betAmount * mult);
        window.appState.addWallet(winAmount);
        window.soundSystem.win();

        window.fairnessEngine.recordBet('Tappy Bird', this.betAmount, mult, winAmount);
        window.showToast(`Cashed out ₹${winAmount.toLocaleString()} at ${mult}x!`, 'success');
        this.gameOver(false);
    }

    gameOver(crashed = true) {
        this.isPlaying = false;
        cancelAnimationFrame(this.animFrame);
        if (crashed) {
            window.fairnessEngine.recordBet('Tappy Bird', this.betAmount, 0, 0);
            window.soundSystem.lose();
            window.showToast("💥 Bird crashed! Round ended.", "error");
        }
        this.updateButtons();
        this.drawGame(crashed ? `Crashed after ${this.passedCount} gate${this.passedCount === 1 ? '' : 's'}` : `Landed at ${this.getMultiplier().toFixed(2)}x`);
    }

    // Fixed 60 steps per second, so speed does not depend on the display's refresh rate
    loop(time) {
        this.pendingMs += this.lastFrame === null ? 0 : Math.min(100, time - this.lastFrame);
        this.lastFrame = time;
        while (this.isPlaying && this.pendingMs >= 1000 / 60) {
            this.pendingMs -= 1000 / 60;
            this.step();
        }
        if (!this.isPlaying) return;
        this.drawGame();
        this.animFrame = requestAnimationFrame(t => this.loop(t));
    }

    step() {
        if (this.waitingForFlap) return;
        this.velocity += this.gravity;
        this.birdY += this.velocity;

        if (this.birdY < 14 || this.birdY > 306) {
            this.gameOver(true);
            return;
        }

        for (let i = 0; i < this.hurdles.length; i++) {
            const h = this.hurdles[i];
            h.x -= 2.3;
            if (!h.passed && h.x + 40 < 78) {
                h.passed = true;
                this.passedCount++;
                window.soundSystem.win();
                this.updateButtons();
            }

            // Bird circle at x=90, radius ~12; pipe x..(x+40)
            if (h.x < 102 && h.x + 40 > 78) {
                if (this.birdY - 11 < h.gapY - 46 || this.birdY + 11 > h.gapY + 46) {
                    this.gameOver(true);
                    return;
                }
            }
        }

        if (this.hurdles[0] && this.hurdles[0].x < -60) {
            this.hurdles.shift();
            const lastX = this.hurdles[this.hurdles.length - 1].x;
            this.hurdles.push({
                x: lastX + 205,
                gapY: Math.floor(Math.random() * 140 + 90),
                passed: false
            });
        }
    }

    drawIdle() {
        if (!this.ctx) return;
        this.hurdles = [{ x: 250, gapY: 150 }];
        this.drawGame('Press Start, then flap');
    }

    drawGame(message = this.waitingForFlap ? 'Flap to take off' : '') {
        if (!this.ctx) return;
        const ctx = this.ctx;
        const w = 400;
        const h = 320;
        ctx.fillStyle = '#28586f';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#326a83';
        [[60, 250, 70], [190, 275, 90], [330, 255, 75]].forEach(([x, y, r]) => {
            ctx.beginPath();
            ctx.arc(x, y + 50, r, 0, Math.PI * 2);
            ctx.fill();
        });

        this.hurdles.forEach(pipe => {
            const top = pipe.gapY - 46;
            const bottom = pipe.gapY + 46;
            ctx.fillStyle = '#3f9468';
            ctx.fillRect(pipe.x + 3, 0, 34, top);
            ctx.fillRect(pipe.x + 3, bottom, 34, h - bottom);
            ctx.fillStyle = '#2f7552';
            ctx.fillRect(pipe.x, top - 14, 40, 14);
            ctx.fillRect(pipe.x, bottom, 40, 14);
        });

        // Bird
        ctx.save();
        ctx.translate(90, this.birdY);
        ctx.rotate(Math.max(-0.4, Math.min(0.9, this.velocity * 0.07)));
        const ellipse = (x, y, rx, ry, color) => {
            ctx.beginPath();
            ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();
        };
        ctx.beginPath();
        ctx.moveTo(10, -3); ctx.lineTo(21, 2); ctx.lineTo(10, 6);
        ctx.fillStyle = '#e2693f';
        ctx.fill();
        ellipse(0, 0, 14, 11, '#e9bd55');
        ellipse(-5, this.velocity < 0 ? 4 : -2, 7, 4.5, '#c8953a');
        ellipse(6, -4, 4, 4, '#ffffff');
        ellipse(7.5, -4, 1.8, 1.8, '#1c1f22');
        ctx.restore();

        if (message) {
            ctx.font = '700 17px Archivo, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const half = ctx.measureText(message).width / 2 + 16;
            ctx.fillStyle = 'rgba(16, 19, 22, 0.85)';
            ctx.fillRect(w / 2 - half, 34, half * 2, 40);
            ctx.fillStyle = '#f2f0ea';
            ctx.fillText(message, w / 2, 54);
        }
    }

    updateButtons() {
        const startBtn = document.getElementById('tappy-start-btn');
        const flapBtn = document.getElementById('tappy-flap-btn');
        const cashBtn = document.getElementById('tappy-cash-btn');
        const multEl = document.getElementById('tappy-mult-text');

        const mult = this.getMultiplier();
        if (multEl) multEl.textContent = `${mult.toFixed(2)}x`;

        if (startBtn) {
            startBtn.style.display = this.isPlaying ? 'none' : 'inline-block';
            startBtn.textContent = `START BIRD (₹${this.betAmount})`;
        }
        if (flapBtn) flapBtn.style.display = this.isPlaying ? 'inline-block' : 'none';
        if (cashBtn) {
            cashBtn.style.display = this.isPlaying ? 'inline-block' : 'none';
            cashBtn.disabled = this.passedCount === 0;
            cashBtn.innerHTML = `CASH OUT ₹${Math.floor(this.betAmount * mult).toLocaleString()}`;
        }
    }

    destroy() {
        if (this.isPlaying && this.passedCount === 0) {
            this.isPlaying = false;
            window.appState.refundWallet(this.betAmount);
        }
        this.cashOut();
        cancelAnimationFrame(this.animFrame);
        if (this.keyHandler) document.removeEventListener('keydown', this.keyHandler);
        this.isPlaying = false;
    }
}

// Aim & Win / Forest Arrows / Vortex Moving Target Arena
class AimAndWinGame {
    constructor() {
        this.betAmount = 100;
        this.animFrame = null;
        this.targets = [
            { x: 20, y: 30, vx: 0.25, vy: 0.18, val: 2,  size: 50, color: '#3f6ea8' },
            { x: 60, y: 65, vx: -0.35, vy: 0.28, val: 5, size: 40, color: '#2f7a5f' },
            { x: 80, y: 25, vx: -0.48, vy: -0.35, val: 10, size: 34, color: '#b87a2c' },
            { x: 45, y: 20, vx: 0.62, vy: 0.45, val: 25, size: 28, color: '#b34549' }
        ];
    }

    init() {
        this.renderTargets();
        this.updateShotLabel();
        this.startMoving();
    }

    setBet(amt) {
        this.betAmount = amt;
        this.updateShotLabel();
    }

    updateShotLabel() {
        const hint = document.getElementById('aim-shot-cost');
        if (hint) hint.textContent = `₹${this.betAmount}`;
    }

    startMoving() {
        let last = null;
        const step = (time) => {
            const frames = last === null ? 0 : Math.min(6, (time - last) * 60 / 1000);
            last = time;
            this.targets.forEach((t, idx) => {
                t.x += t.vx * frames;
                t.y += t.vy * frames;
                if ((t.x < 2 && t.vx < 0) || (t.x > 86 && t.vx > 0)) t.vx *= -1;
                if ((t.y < 4 && t.vy < 0) || (t.y > 80 && t.vy > 0)) t.vy *= -1;

                const el = document.getElementById(`aim-target-${idx}`);
                if (el) {
                    el.style.left = `${t.x}%`;
                    el.style.top = `${t.y}%`;
                }
            });
            this.animFrame = requestAnimationFrame(step);
        };
        this.animFrame = requestAnimationFrame(step);
    }

    shootArenaMiss(e) {
        if (e.target.id !== 'aim-targets-arena') return;
        if (window.appState.wallet < this.betAmount) {
            window.showToast("Insufficient Balance! Recharge chips.", "error");
            return;
        }
        window.appState.deductWallet(this.betAmount);
        window.fairnessEngine.recordBet('Aim & Win', this.betAmount, 0, 0);
        window.soundSystem.lose();
        this.spawnArrowEffect(e.offsetX, e.offsetY, false);
        window.showToast("💨 Arrow missed the target! Aim directly on a moving ring.", "info");
    }

    shootTarget(e, multiplier) {
        e.stopPropagation();
        if (window.appState.wallet < this.betAmount) {
            window.showToast("Insufficient Balance! Recharge chips.", "error");
            return;
        }

        window.appState.deductWallet(this.betAmount);
        window.soundSystem.cardFlip();

        const arena = document.getElementById('aim-targets-arena');
        if (arena) {
            const rect = arena.getBoundingClientRect();
            this.spawnArrowEffect(e.clientX - rect.left, e.clientY - rect.top, true);
        }

        // Every target returns 97% on average, whatever its multiplier
        const hitChance = 0.97 / multiplier;
        const isHit = window.fairnessEngine.nextFloat('aim-and-win') < hitChance;
        const payout = isHit ? this.betAmount * multiplier : 0;
        window.fairnessEngine.recordBet('Aim & Win', this.betAmount, multiplier, payout);

        if (isHit) {
            const winAmount = Math.floor(this.betAmount * multiplier);
            window.appState.addWallet(winAmount);
            window.soundSystem.win();
            window.showToast(`🎯 BULLSEYE! Hit ${multiplier}x target! Won ₹${winAmount.toLocaleString()}!`, 'success');
        } else {
            window.soundSystem.lose();
            window.showToast(`🏹 Arrow deflected on ${multiplier}x ring! Shoot again.`, 'info');
        }
    }

    spawnArrowEffect(x, y, isHit) {
        const arena = document.getElementById('aim-targets-arena');
        if (!arena) return;
        const marker = document.createElement('div');
        marker.className = 'arrow-impact-marker';
        marker.style.left = `${x}px`;
        marker.style.top = `${y}px`;
        marker.textContent = isHit ? '🏹💥' : '🏹';
        arena.appendChild(marker);
        setTimeout(() => marker.remove(), 700);
    }

    renderTargets() {
        const board = document.getElementById('aim-targets-arena');
        if (!board) return;

        board.onclick = (e) => this.shootArenaMiss(e);
        board.innerHTML = this.targets.map((t, idx) => `
            <div id="aim-target-${idx}" class="aim-target" style="left:${t.x}%; top:${t.y}%; width:${t.size}px; height:${t.size}px; background:${t.color};"
                 onclick="window.aimAndWinGame.shootTarget(event, ${t.val})">
                <span>${t.val}x</span>
            </div>
        `).join('');
    }

    destroy() {
        cancelAnimationFrame(this.animFrame);
    }
}

window.TappyBirdGame = TappyBirdGame;
window.AimAndWinGame = AimAndWinGame;
