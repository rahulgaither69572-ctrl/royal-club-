// Arcade & Target Shooting Games: Tappy Bird & Aim and Win (Forest Arrows / Vortex)
class TappyBirdGame {
    constructor() {
        this.betAmount = 100;
        this.isPlaying = false;
        this.birdY = 150;
        this.velocity = 0;
        this.gravity = 0.38;
        this.jump = -6.5;
        this.hurdles = [];
        this.passedCount = 0;
        this.animFrame = null;
        this.canvas = null;
        this.ctx = null;
    }

    init() {
        this.canvas = document.getElementById('tappy-canvas');
        if (this.canvas) {
            this.ctx = this.canvas.getContext('2d');
            this.canvas.width = 400;
            this.canvas.height = 320;
            this.drawIdle();
        }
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
        this.birdY = 150;
        this.velocity = 0;
        this.hurdles = [
            { x: 300, gapY: 120, passed: false },
            { x: 500, gapY: 160, passed: false }
        ];
        this.passedCount = 0;

        this.updateButtons();
        this.loop();
    }

    flap() {
        if (!this.isPlaying) return;
        this.velocity = this.jump;
        window.soundSystem.tick();
    }

    getMultiplier() {
        if (this.passedCount === 0) return 1.00;
        return +(1.00 + this.passedCount * 0.75).toFixed(2);
    }

    cashOut() {
        if (!this.isPlaying || this.passedCount === 0) return;

        const mult = this.getMultiplier();
        const winAmount = Math.floor(this.betAmount * mult);
        window.appState.addWallet(winAmount);
        window.soundSystem.win();

        window.showToast(`🎉 Cashed out ₹${winAmount.toLocaleString()} at ${mult}x!`, 'success');
        this.gameOver(false);
    }

    gameOver(crashed = true) {
        this.isPlaying = false;
        cancelAnimationFrame(this.animFrame);
        if (crashed) {
            window.soundSystem.lose();
            window.showToast("💥 Bird crashed! Round ended.", "error");
        }
        this.updateButtons();
        this.drawIdle();
    }

    loop() {
        if (!this.isPlaying) return;

        // Physics
        this.velocity += this.gravity;
        this.birdY += this.velocity;

        // Canvas boundary check
        if (this.birdY < 10 || this.birdY > this.canvas.height - 20) {
            this.gameOver(true);
            return;
        }

        // Move hurdles
        this.hurdles.forEach(h => {
            h.x -= 2.2;
            if (!h.passed && h.x < 80) {
                h.passed = true;
                this.passedCount++;
                window.soundSystem.win();
                this.updateButtons();
            }

            // Collision check
            if (h.x > 60 && h.x < 110) {
                if (this.birdY < h.gapY - 45 || this.birdY > h.gapY + 45) {
                    this.gameOver(true);
                    return;
                }
            }
        });

        // Add new hurdle
        if (this.hurdles[0] && this.hurdles[0].x < -60) {
            this.hurdles.shift();
            const lastX = this.hurdles[this.hurdles.length - 1].x;
            this.hurdles.push({
                x: lastX + 200,
                gapY: Math.floor(Math.random() * 160 + 80),
                passed: false
            });
        }

        this.drawGame();
        this.animFrame = requestAnimationFrame(() => this.loop());
    }

    drawIdle() {
        if (!this.ctx) return;
        const ctx = this.ctx;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.fillStyle = '#ffd700';
        ctx.font = 'bold 16px Poppins';
        ctx.textAlign = 'center';
        ctx.fillText('Tap / Click "FLAP" to fly through rings', this.canvas.width / 2, this.canvas.height / 2);
    }

    drawGame() {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, w, h);

        // Hurdles (Golden Gates)
        this.hurdles.forEach(pipe => {
            ctx.fillStyle = '#1e293b';
            ctx.strokeStyle = '#ffd700';
            ctx.lineWidth = 3;

            // Top pipe
            ctx.fillRect(pipe.x, 0, 40, pipe.gapY - 45);
            ctx.strokeRect(pipe.x, 0, 40, pipe.gapY - 45);

            // Bottom pipe
            ctx.fillRect(pipe.x, pipe.gapY + 45, 40, h - (pipe.gapY + 45));
            ctx.strokeRect(pipe.x, pipe.gapY + 45, 40, h - (pipe.gapY + 45));

            // Glowing ring in gap
            ctx.strokeStyle = '#00e676';
            ctx.lineWidth = 2;
            ctx.strokeRect(pipe.x + 5, pipe.gapY - 40, 30, 80);
        });

        // Bird (Yellow Emoji or Graphic)
        ctx.font = '24px Poppins';
        ctx.textAlign = 'center';
        ctx.fillText('🐥', 90, this.birdY);
    }

    updateButtons() {
        const startBtn = document.getElementById('tappy-start-btn');
        const flapBtn = document.getElementById('tappy-flap-btn');
        const cashBtn = document.getElementById('tappy-cash-btn');
        const multEl = document.getElementById('tappy-mult-text');

        const mult = this.getMultiplier();
        if (multEl) multEl.textContent = `${mult.toFixed(2)}x`;

        if (startBtn) startBtn.style.display = this.isPlaying ? 'none' : 'inline-block';
        if (flapBtn) flapBtn.style.display = this.isPlaying ? 'inline-block' : 'none';
        if (cashBtn) {
            cashBtn.style.display = this.isPlaying ? 'inline-block' : 'none';
            cashBtn.disabled = this.passedCount === 0;
            cashBtn.innerHTML = `CASH OUT ₹${Math.floor(this.betAmount * mult)}`;
        }
    }

    destroy() {
        cancelAnimationFrame(this.animFrame);
    }
}

// Aim and Win / Forest Arrows / Vortex Arrow Target Shooting
class AimAndWinGame {
    constructor() {
        this.betAmount = 100;
        this.targets = [
            { x: 20, y: 30, val: 2, size: 45, color: '#3b82f6' },
            { x: 50, y: 60, val: 5, size: 36, color: '#10b981' },
            { x: 80, y: 25, val: 10, size: 28, color: '#f59e0b' },
            { x: 45, y: 15, val: 25, size: 22, color: '#ef4444' }
        ];
    }

    init() {
        this.renderTargets();
    }

    shootTarget(multiplier) {
        if (window.appState.wallet < this.betAmount) {
            window.showToast("Insufficient Balance! Recharge chips.", "error");
            return;
        }

        window.appState.deductWallet(this.betAmount);
        window.soundSystem.cardFlip();

        const hitChance = multiplier >= 25 ? 0.35 : (multiplier >= 10 ? 0.55 : 0.80);
        const isHit = Math.random() < hitChance;

        if (isHit) {
            const winAmount = Math.floor(this.betAmount * multiplier);
            window.appState.addWallet(winAmount);
            window.soundSystem.win();
            window.showToast(`🎯 BULLSEYE! Hit ${multiplier}x target! Won ₹${winAmount.toLocaleString()}!`, 'success');
        } else {
            window.soundSystem.lose();
            window.showToast(`Missed the ${multiplier}x target! Shoot again.`, 'info');
        }

        this.renderTargets();
    }

    renderTargets() {
        const board = document.getElementById('aim-targets-arena');
        if (!board) return;

        board.innerHTML = this.targets.map(t => {
            // slight random shift
            const rx = Math.floor(Math.random() * 20 - 10) + t.x;
            const ry = Math.floor(Math.random() * 20 - 10) + t.y;
            return `
                <div class="aim-target" style="left:${rx}%; top:${ry}%; width:${t.size}px; height:${t.size}px; background:${t.color};"
                     onclick="window.aimAndWinGame.shootTarget(${t.val})">
                    <span>${t.val}x</span>
                </div>
            `;
        }).join('');
    }

    destroy() {}
}

window.TappyBirdGame = TappyBirdGame;
window.AimAndWinGame = AimAndWinGame;
