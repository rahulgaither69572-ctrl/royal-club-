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
        this.maxMultipliers = { easy: 6.5, medium: 22, hard: 100 };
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
        this.currentLane = 0;
        this.roundFinished = false;
        this.trapLanes = [];
        this.renderRoad(false);
        this.updateStats();
    }

    // Chance of a lane being safe, chosen so that crossing all lanes pays the advertised maximum
    getSafeChance() {
        return Math.pow(0.97 / this.maxMultipliers[this.difficulty], 1 / this.totalLanes);
    }

    // Every lane pays 97% on average, wherever the player stops
    getMultipliers() {
        const safe = this.getSafeChance();
        return Array.from({ length: this.totalLanes }, (_, i) => Math.round(97 / Math.pow(safe, i + 1)) / 100);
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

        const rng = window.fairnessEngine.round('chicken-road');
        const safe = this.getSafeChance();
        this.trapLanes = [];
        for (let i = 1; i <= this.totalLanes; i++) {
            if (rng() >= safe) this.trapLanes.push(i);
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
            window.fairnessEngine.recordBet('Chicken Road', this.betAmount, 0, 0);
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
        window.fairnessEngine.recordBet('Chicken Road', this.betAmount, mult, winAmount);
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

            let icon = '';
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
                    <span class="lane-mult">${mult.toFixed(2)}x</span>
                    <div class="lane-character ${isChickenHere && (isDead || !this.roundFinished) ? 'hop' : ''}">${icon}</div>
                </div>
            `;
        }

        html += `
            <div class="road-lane lane-start">
                <span>Start Zone</span>
                <div>${this.currentLane === 0 ? '🐔' : ''}</div>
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

        const hit = this.roundFinished && this.trapLanes.includes(this.currentLane);
        if (multEl) multEl.textContent = hit ? '0.00x' : `${mult.toFixed(2)}x`;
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

    destroy() {
        // Leaving mid-round takes the current win, or returns the stake if nothing was played yet
        if (this.isPlaying && this.currentLane === 0) {
            this.isPlaying = false;
            window.appState.refundWallet(this.betAmount);
        }
        this.cashOut();
    }
}

window.ChickenRoadGame = ChickenRoadGame;
