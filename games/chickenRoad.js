// Chicken Road & Chicken Run Crossy Road Game
class ChickenRoadGame {
    constructor() {
        this.betAmount = 100;
        this.currentLane = 0;
        this.totalLanes = 8;
        this.isPlaying = false;
        this.multipliers = [1.20, 1.55, 2.10, 3.00, 4.50, 7.00, 12.00, 25.00];
        this.trapLanes = [];
    }

    init() {
        this.renderRoad();
        this.updateStats();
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
        this.currentLane = 0;

        // Generate trap lanes (each lane has ~20-25% chance of crash)
        this.trapLanes = [];
        for (let i = 1; i <= this.totalLanes; i++) {
            if (Math.random() < 0.22) this.trapLanes.push(i);
        }
        // Ensure at least one trap
        if (this.trapLanes.length === 0) this.trapLanes.push(Math.floor(Math.random() * 4) + 2);

        this.renderRoad();
        this.updateStats();
        window.showToast("Chicken Road started! Hop lanes to increase multiplier.", "info");
    }

    hopNextLane() {
        if (!this.isPlaying) return;

        const nextLane = this.currentLane + 1;
        window.soundSystem.tick();

        if (this.trapLanes.includes(nextLane)) {
            // Chicken crashed!
            window.soundSystem.lose();
            this.currentLane = nextLane;
            this.isPlaying = false;
            this.renderRoad(true);
            this.updateStats();
            window.showToast("💥 Ouch! Chicken got hit! Round lost.", "error");
            return;
        }

        this.currentLane = nextLane;
        window.soundSystem.win();
        this.renderRoad();
        this.updateStats();

        if (this.currentLane === this.totalLanes) {
            this.cashOut();
        }
    }

    cashOut() {
        if (!this.isPlaying || this.currentLane === 0) return;

        const mult = this.multipliers[this.currentLane - 1];
        const winAmount = Math.floor(this.betAmount * mult);
        window.appState.addWallet(winAmount);
        window.soundSystem.win();

        window.showToast(`🎉 Chicken escaped! Won ₹${winAmount.toLocaleString()} at ${mult}x!`, 'success');
        this.isPlaying = false;
        this.renderRoad();
        this.updateStats();
    }

    renderRoad(isDead = false) {
        const roadEl = document.getElementById('chicken-road-lanes');
        if (!roadEl) return;

        let html = '';
        for (let i = this.totalLanes; i >= 1; i--) {
            const isChickenHere = this.currentLane === i;
            const isPast = this.currentLane > i;
            const mult = this.multipliers[i - 1];

            let laneClass = 'road-lane';
            if (isPast) laneClass += ' lane-passed';
            if (isChickenHere) laneClass += isDead ? ' lane-dead' : ' lane-active';

            html += `
                <div class="${laneClass}">
                    <span class="lane-number">Lane ${i}</span>
                    <span class="lane-mult">${mult}x</span>
                    <div class="lane-character">
                        ${isChickenHere ? (isDead ? '🍗💥' : '🐔') : (isPast ? '🌽' : '🚗')}
                    </div>
                </div>
            `;
        }

        // Starting zone
        html += `
            <div class="road-lane lane-start">
                <span>Start Zone</span>
                <div>${this.currentLane === 0 ? '🐔 Ready' : '🏁'}</div>
            </div>
        `;

        roadEl.innerHTML = html;
    }

    updateStats() {
        const mult = this.currentLane === 0 ? 1.00 : this.multipliers[this.currentLane - 1];
        const winAmt = Math.floor(this.betAmount * mult);

        const startBtn = document.getElementById('chicken-start-btn');
        const hopBtn = document.getElementById('chicken-hop-btn');
        const cashBtn = document.getElementById('chicken-cashout-btn');
        const multEl = document.getElementById('chicken-current-mult');

        if (multEl) multEl.textContent = `${mult.toFixed(2)}x`;

        if (startBtn) startBtn.style.display = this.isPlaying ? 'none' : 'inline-block';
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
