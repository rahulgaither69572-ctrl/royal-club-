// Free games: Tappy Bird and Aim & Win. They depend on the player's hand and run in the browser, so they never touch chips.
// The best score is kept in this browser only.
const bestScore = {
    get: game => Number(localStorage.getItem(`gp_best_${game}`)) || 0,
    // Returns true for a new best
    add(game, score) {
        if (score <= this.get(game)) return false;
        localStorage.setItem(`gp_best_${game}`, score);
        return true;
    }
};

class TappyBirdGame {
    constructor() {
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

    startGame() {
        if (this.isPlaying) return;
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

    gameOver() {
        this.isPlaying = false;
        cancelAnimationFrame(this.animFrame);
        const isBest = bestScore.add('tappy', this.passedCount);
        window.soundSystem[isBest ? 'win' : 'lose']();
        this.updateButtons();
        this.drawGame(isBest ? `Naya best: ${this.passedCount}!` : `Score: ${this.passedCount}`);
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
            this.gameOver();
            return;
        }

        for (let i = 0; i < this.hurdles.length; i++) {
            const h = this.hurdles[i];
            h.x -= 2.3;
            if (!h.passed && h.x + 40 < 78) {
                h.passed = true;
                this.passedCount++;
                window.soundSystem.tick();
                this.updateButtons();
            }

            // Bird circle at x=90, radius ~12; pipe x..(x+40)
            if (h.x < 102 && h.x + 40 > 78) {
                if (this.birdY - 11 < h.gapY - 46 || this.birdY + 11 > h.gapY + 46) {
                    this.gameOver();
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
        this.drawGame('Shuru karein, phir udaan bharein');
    }

    drawGame(message = this.waitingForFlap ? 'Udne ke liye dabayein' : '') {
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
        document.getElementById('tappy-score').textContent = `Score: ${this.passedCount} · Best: ${bestScore.get('tappy')}`;
        document.getElementById('tappy-start-btn').style.display = this.isPlaying ? 'none' : 'inline-block';
        document.getElementById('tappy-flap-btn').style.display = this.isPlaying ? 'inline-block' : 'none';
    }

    destroy() {
        cancelAnimationFrame(this.animFrame);
        document.removeEventListener('keydown', this.keyHandler);
        if (this.isPlaying) bestScore.add('tappy', this.passedCount);
        this.isPlaying = false;
    }
}

class AimAndWinGame {
    constructor() {
        this.animFrame = null;
        this.arrows = 10;
        this.score = 0;
        this.targets = [
            { x: 20, y: 30, vx: 0.25, vy: 0.18, points: 2, size: 50, color: '#3f6ea8' },
            { x: 60, y: 65, vx: -0.35, vy: 0.28, points: 5, size: 40, color: '#2f7a5f' },
            { x: 80, y: 25, vx: -0.48, vy: -0.35, points: 10, size: 34, color: '#b87a2c' },
            { x: 45, y: 20, vx: 0.62, vy: 0.45, points: 25, size: 28, color: '#b34549' }
        ];
    }

    init() {
        const arena = document.getElementById('aim-targets-arena');
        arena.innerHTML = this.targets.map((t, i) => (
            `<div class="aim-target" data-target="${i}" style="left:${t.x}%; top:${t.y}%; width:${t.size}px; height:${t.size}px; background:${t.color};"><span>${t.points}</span></div>`)).join('');
        this.elements = [...arena.children];
        // On press, not on release: a moving target would be gone by then
        arena.onpointerdown = e => this.shoot(e);
        this.showScore();
        this.move();
    }

    restart() {
        this.arrows = 10;
        this.score = 0;
        window.soundSystem.click();
        this.showScore();
    }

    showScore() {
        document.getElementById('aim-score').textContent = `Teer: ${this.arrows} · Score: ${this.score} · Best: ${bestScore.get('aim')}`;
    }

    move() {
        let last = null;
        const step = time => {
            const frames = last === null ? 0 : Math.min(6, (time - last) * 60 / 1000);
            last = time;
            this.targets.forEach((t, i) => {
                t.x += t.vx * frames;
                t.y += t.vy * frames;
                if ((t.x < 2 && t.vx < 0) || (t.x > 86 && t.vx > 0)) t.vx *= -1;
                if ((t.y < 4 && t.vy < 0) || (t.y > 80 && t.vy > 0)) t.vy *= -1;
                this.elements[i].style.left = `${t.x}%`;
                this.elements[i].style.top = `${t.y}%`;
            });
            this.animFrame = requestAnimationFrame(step);
        };
        this.animFrame = requestAnimationFrame(step);
    }

    shoot(e) {
        if (this.arrows === 0) {
            window.showToast('Teer khatam. "Naya game" dabayein.', 'info');
            return;
        }
        const target = this.targets[e.target.closest('.aim-target')?.dataset.target];
        this.arrows--;
        if (target) this.score += target.points;
        this.showMark(e, target ? `+${target.points}` : '✕');
        window.soundSystem[target ? 'win' : 'tick']();
        if (this.arrows === 0) {
            const isBest = bestScore.add('aim', this.score);
            window.showToast(isBest ? `Naya best score: ${this.score}!` : `Game khatam. Score: ${this.score}`, isBest ? 'success' : 'info');
        }
        this.showScore();
    }

    showMark(e, text) {
        const arena = document.getElementById('aim-targets-arena');
        const box = arena.getBoundingClientRect();
        const mark = document.createElement('div');
        mark.className = 'arrow-impact-marker';
        mark.style.left = `${e.clientX - box.left}px`;
        mark.style.top = `${e.clientY - box.top}px`;
        mark.textContent = text;
        arena.appendChild(mark);
        setTimeout(() => mark.remove(), 700);
    }

    destroy() { cancelAnimationFrame(this.animFrame); }
}

window.TappyBirdGame = TappyBirdGame;
window.AimAndWinGame = AimAndWinGame;
