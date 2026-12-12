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
            this.canvas.width = 400;
            this.canvas.height = 320;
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
        this.birdY = 150;
        this.velocity = 0;
        this.hurdles = [
            { x: 320, gapY: 130, passed: false },
            { x: 520, gapY: 175, passed: false }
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
        return +(1.00 + this.passedCount * 0.65).toFixed(2);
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

        this.velocity += this.gravity;
        this.birdY += this.velocity;

        if (this.birdY < 14 || this.birdY > this.canvas.height - 14) {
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

        this.drawGame();
        this.animFrame = requestAnimationFrame(() => this.loop());
    }

    drawIdle() {
        if (!this.ctx) return;
        const ctx = this.ctx;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.fillStyle = '#ffd700';
        ctx.font = 'bold 15px Poppins, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Tap Canvas / FLAP / Spacebar to fly!', this.canvas.width / 2, this.canvas.height / 2);
    }

    drawGame() {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, w, h);

        this.hurdles.forEach(pipe => {
            ctx.fillStyle = '#1e293b';
            ctx.strokeStyle = '#ffd700';
            ctx.lineWidth = 3;

            ctx.fillRect(pipe.x, 0, 40, pipe.gapY - 46);
            ctx.strokeRect(pipe.x, 0, 40, pipe.gapY - 46);

            ctx.fillRect(pipe.x, pipe.gapY + 46, 40, h - (pipe.gapY + 46));
            ctx.strokeRect(pipe.x, pipe.gapY + 46, 40, h - (pipe.gapY + 46));

            ctx.strokeStyle = '#00e676';
            ctx.lineWidth = 2;
            ctx.strokeRect(pipe.x + 4, pipe.gapY - 42, 32, 84);
        });

        ctx.font = '24px Poppins, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🐥', 90, this.birdY);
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
            { x: 20, y: 30, vx: 0.25, vy: 0.18, val: 2,  size: 50, color: '#3b82f6' },
            { x: 60, y: 65, vx: -0.35, vy: 0.28, val: 5, size: 40, color: '#10b981' },
            { x: 80, y: 25, vx: -0.48, vy: -0.35, val: 10, size: 34, color: '#f59e0b' },
            { x: 45, y: 20, vx: 0.62, vy: 0.45, val: 25, size: 28, color: '#ef4444' }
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
        const step = () => {
            this.targets.forEach((t, idx) => {
                t.x += t.vx;
                t.y += t.vy;
                if (t.x < 8 || t.x > 88) t.vx *= -1;
                if (t.y < 10 || t.y > 82) t.vy *= -1;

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

        // Skill + precision odds based on target speed/size
        const hitChance = multiplier >= 25 ? 0.32 : (multiplier >= 10 ? 0.50 : (multiplier >= 5 ? 0.65 : 0.85));
        const isHit = Math.random() < hitChance;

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
