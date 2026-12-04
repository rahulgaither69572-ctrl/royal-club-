// Tower Rush & Tower X Floor Climb Game
class TowerRushGame {
    constructor() {
        this.betAmount = 100;
        this.totalFloors = 8;
        this.currentFloor = 0;
        this.isPlaying = false;
        this.multipliers = [1.40, 2.00, 3.20, 5.00, 8.50, 15.00, 30.00, 75.00];
        this.floors = []; // Array of floor traps
    }

    init() {
        this.renderTower();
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
        this.currentFloor = 0;

        // For each floor, 1 random door (0, 1, or 2) has a bomb
        this.floors = [];
        for (let i = 0; i < this.totalFloors; i++) {
            this.floors.push({ bombDoor: Math.floor(Math.random() * 3), chosenDoor: null });
        }

        this.renderTower();
        this.updateStats();
        window.showToast("Tower Rush started! Pick a door on Floor 1.", "info");
    }

    pickDoor(doorIdx) {
        if (!this.isPlaying || this.currentFloor >= this.totalFloors) return;

        const floor = this.floors[this.currentFloor];
        floor.chosenDoor = doorIdx;

        if (doorIdx === floor.bombDoor) {
            // Bomb exploded!
            window.soundSystem.lose();
            this.isPlaying = false;
            this.renderTower(true);
            this.updateStats();
            window.showToast("💥 BOMB! Tower collapsed! Round lost.", "error");
        } else {
            // Safe!
            window.soundSystem.win();
            this.currentFloor++;
            this.renderTower();
            this.updateStats();

            if (this.currentFloor === this.totalFloors) {
                this.cashOut();
            }
        }
    }

    cashOut() {
        if (!this.isPlaying || this.currentFloor === 0) return;

        const mult = this.multipliers[this.currentFloor - 1];
        const winAmount = Math.floor(this.betAmount * mult);
        window.appState.addWallet(winAmount);
        window.soundSystem.win();

        window.showToast(`🎉 Tower conquered! Won ₹${winAmount.toLocaleString()} at ${mult}x!`, 'success');
        this.isPlaying = false;
        this.renderTower();
        this.updateStats();
    }

    renderTower(isCollapsed = false) {
        const towerEl = document.getElementById('tower-floors-list');
        if (!towerEl) return;

        let html = '';
        for (let f = this.totalFloors - 1; f >= 0; f--) {
            const isCurrent = this.isPlaying && this.currentFloor === f;
            const isCompleted = this.currentFloor > f;
            const floorData = this.floors[f];
            const mult = this.multipliers[f];

            let rowClass = 'tower-floor-row';
            if (isCurrent) rowClass += ' floor-active';
            if (isCompleted) rowClass += ' floor-cleared';
            if (isCollapsed && this.currentFloor === f) rowClass += ' floor-collapsed';

            html += `
                <div class="${rowClass}">
                    <span class="floor-badge">F${f + 1} (${mult}x)</span>
                    <div class="floor-doors-wrap">
                        ${[0, 1, 2].map(d => {
                            let doorContent = '🚪';
                            if (floorData && floorData.chosenDoor === d) {
                                doorContent = (d === floorData.bombDoor) ? '💣' : '💰';
                            }
                            return `
                                <button class="tower-door-btn" 
                                    ${!isCurrent ? 'disabled' : ''} 
                                    onclick="window.towerRushGame.pickDoor(${d})">
                                    ${doorContent}
                                </button>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;
        }
        towerEl.innerHTML = html;
    }

    updateStats() {
        const mult = this.currentFloor === 0 ? 1.00 : this.multipliers[this.currentFloor - 1];
        const winAmt = Math.floor(this.betAmount * mult);

        const startBtn = document.getElementById('tower-start-btn');
        const cashBtn = document.getElementById('tower-cashout-btn');
        const multEl = document.getElementById('tower-current-mult');

        if (multEl) multEl.textContent = `${mult.toFixed(2)}x`;

        if (startBtn) startBtn.style.display = this.isPlaying ? 'none' : 'inline-block';
        if (cashBtn) {
            cashBtn.style.display = this.isPlaying ? 'inline-block' : 'none';
            cashBtn.disabled = this.currentFloor === 0;
            cashBtn.innerHTML = `CASH OUT ₹${winAmt.toLocaleString()}`;
        }
    }

    destroy() {}
}

window.TowerRushGame = TowerRushGame;
