// Chicken Road & Chicken Run Crossy Road Game
class ChickenRoadGame {
    constructor() {
        this.betAmount = 100;
        this.currentLane = 0;
        this.totalLanes = 8;
        this.isPlaying = false;
        this.roundFinished = false;
        this.difficulty = 'medium'; // easy, medium, hard
        this.trapLanes = [];
        this.multiplierSets = {
            easy:   [1.15, 1.38, 1.68, 2.10, 2.75, 3.60, 4.80, 6.50],
            medium: [1.28, 1.72, 2.35, 3.30, 4.80, 7.20, 12.00, 22.00],
            hard:   [1.55, 2.50, 4.20, 7.20, 13.00, 24.00, 48.00, 100.00]
        };
    }

    init() {
        this.roundFinished = false;
        this.renderRoad(false);
        this.updateStats();
    }

    setBet(amt) {
        if (this.isPlaying) {
            window.showToast("Finish or Cash Out current run first!", "warning");
            return;
        }
        this.betAmount = amt;
        this.updateStats();
    }

    setDifficulty(diff) {
        if (this.isPlaying) return;
        this.difficulty = diff;
        this.renderRoad(false);
        this.updateStats();
    }

    getMultipliers() {
        return this.multiplierSets[this.difficulty] || this.multiplierSets.medium;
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
        this.roundFinished = false;
        this.currentLane = 0;

        const trapChance = this.difficulty === 'easy' ? 0.16 : (this.difficulty === 'hard' ? 0.36 : 0.25);
        this.trapLanes = [];
        for (let i = 1; i <= this.totalLanes; i++) {
            if (Math.random() < trapChance) this.trapLanes.push(i);
        }
        if (this.trapLanes.length === 0) {
            this.trapLanes.push(Math.floor(Math.random() * 5) + 2);
        }

        this.renderRoad(false);
        this.updateStats();
        window.showToast("Chicken Road started! Hop lanes to multiply.", "info");
    }

    hopNextLane() {
        if (!this.isPlaying) return;

        const nextLane = this.currentLane + 1;
        window.soundSystem.tick();

        if (this.trapLanes.includes(nextLane)) {
            window.soundSystem.lose();
            this.currentLane = nextLane;
            this.isPlaying = false;
            this.roundFinished = true;
            this.renderRoad(true);
            this.updateStats();
            window.showToast("💥 Ouch! Chicken got hit by traffic!", "error");
            return;
        }

        this.currentLane = nextLane;
        window.soundSystem.win();
        this.renderRoad(false);
        this.updateStats();

        if (this.currentLane === this.totalLanes) {
            this.cashOut();
        }
    }

    cashOut() {
        if (!this.isPlaying || this.currentLane === 0) return;

        const mult = this.getMultipliers()[this.currentLane - 1];
        const winAmount = Math.floor(this.betAmount * mult);
        window.appState.addWallet(winAmount);
        window.soundSystem.win();

        window.showToast(`🎉 Chicken escaped! Won ₹${winAmount.toLocaleString()} at ${mult}x!`, 'success');
        this.isPlaying = false;
        this.roundFinished = true;
        this.renderRoad(false);
        this.updateStats();
    }

    renderRoad(isDead = false) {
        const roadEl = document.getElementById('chicken-road-lanes');
        if (!roadEl) return;

        const mults = this.getMultipliers();
        let html = '';
        for (let i = this.totalLanes; i >= 1; i--) {
            const isChickenHere = this.currentLane === i;
            const isPast = this.currentLane > i;
            const isTrap = this.trapLanes.includes(i);
            const mult = mults[i - 1];

            let laneClass = 'road-lane';
            if (isPast) laneClass += ' lane-passed';
            if (isChickenHere) laneClass += isDead ? ' lane-dead' : ' lane-active';

            let icon = '🛣️';
            if (isChickenHere) {
                icon = isDead ? '🍗💥' : '🐔';
            } else if (isPast) {
                icon = '✅';
            } else if (this.roundFinished) {
                icon = isTrap ? '🚗💥' : '🌿';
            }

            html += `
                <div class="${laneClass}">
                    <span class="lane-number">Lane ${i}</span>
                    <span class="lane-mult">${mult}x</span>
                    <div class="lane-character">${icon}</div>
                </div>
            `;
        }

        html += `
            <div class="road-lane lane-start">
                <span>Start Zone</span>
                <div>${this.currentLane === 0 ? '🐔 Ready' : '🏁'}</div>
            </div>
        `;

        roadEl.innerHTML = html;
    }

    updateStats() {
        const mults = this.getMultipliers();
        const mult = this.currentLane === 0 ? 1.00 : mults[this.currentLane - 1];
        const winAmt = Math.floor(this.betAmount * mult);

        const startBtn = document.getElementById('chicken-start-btn');
        const hopBtn = document.getElementById('chicken-hop-btn');
        const cashBtn = document.getElementById('chicken-cashout-btn');
        const multEl = document.getElementById('chicken-current-mult');
        const diffSel = document.getElementById('chicken-diff-select');

        if (multEl) multEl.textContent = `${mult.toFixed(2)}x`;
        if (diffSel) diffSel.disabled = this.isPlaying;

        if (startBtn) {
            startBtn.style.display = this.isPlaying ? 'none' : 'inline-block';
            startBtn.textContent = `START RUN (₹${this.betAmount})`;
        }
        if (hopBtn) hopBtn.style.display = this.isPlaying ? 'inline-block' : 'none';
        if (cashBtn) {
            cashBtn.style.display = this.isPlaying ? 'inline-block' : 'none';
            cashBtn.disabled = this.currentLane === 0;
            cashBtn.innerHTML = `CASH OUT ₹${winAmt.toLocaleString()}`;
        }
    }

    destroy() {}
}

window.ChickenRoadGame = ChickenRoadGame;
