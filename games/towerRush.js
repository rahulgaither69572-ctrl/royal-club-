// Tower Rush & Tower X Floor Climb Game
class TowerRushGame {
    constructor() {
        this.betAmount = 100;
        this.totalFloors = 8;
        this.currentFloor = 0;
        this.isPlaying = false;
        this.roundFinished = false;
        this.difficulty = 'normal'; // easy (4 doors, 1 bomb), normal (3 doors, 1 bomb), hard (3 doors, 2 bombs)
        this.multiplierSets = {
            easy:   [1.30, 1.72, 2.28, 3.02, 4.00, 5.30, 7.00, 9.30],
            normal: [1.45, 2.15, 3.20, 4.80, 7.20, 10.80, 16.20, 24.50],
            hard:   [2.90, 8.50, 25.00, 72.00, 210.00, 600.00, 1500.00, 3000.00]
        };
        this.floors = [];
    }

    init() {
        this.roundFinished = false;
        this.renderTower(false);
        this.updateStats();
    }

    setBet(amt) {
        if (this.isPlaying) {
            window.showToast("Cash out or finish climb first!", "warning");
            return;
        }
        this.betAmount = amt;
        this.updateStats();
    }

    setDifficulty(diff) {
        if (this.isPlaying) return;
        this.difficulty = diff;
        this.renderTower(false);
        this.updateStats();
    }

    getDoorCount() {
        return this.difficulty === 'easy' ? 4 : 3;
    }

    getMultipliers() {
        return this.multiplierSets[this.difficulty] || this.multiplierSets.normal;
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
        this.currentFloor = 0;

        const doorCount = this.getDoorCount();
        const bombCount = this.difficulty === 'hard' ? 2 : 1;

        this.floors = [];
        for (let i = 0; i < this.totalFloors; i++) {
            const bombs = [];
            while (bombs.length < bombCount) {
                const d = Math.floor(Math.random() * doorCount);
                if (!bombs.includes(d)) bombs.push(d);
            }
            this.floors.push({ bombDoors: bombs, chosenDoor: null });
        }

        this.renderTower(false);
        this.updateStats();
        window.showToast("Tower Rush started! Pick a safe door on Floor 1.", "info");
    }

    pickDoor(doorIdx) {
        if (!this.isPlaying || this.currentFloor >= this.totalFloors) return;

        const floor = this.floors[this.currentFloor];
        floor.chosenDoor = doorIdx;

        if (floor.bombDoors.includes(doorIdx)) {
            window.soundSystem.lose();
            this.isPlaying = false;
            this.roundFinished = true;
            this.renderTower(true);
            this.updateStats();
            window.showToast("💥 BOMB! Tower collapsed!", "error");
        } else {
            window.soundSystem.win();
            this.currentFloor++;
            this.renderTower(false);
            this.updateStats();

            if (this.currentFloor === this.totalFloors) {
                this.cashOut();
            }
        }
    }

    cashOut() {
        if (!this.isPlaying || this.currentFloor === 0) return;

        const mult = this.getMultipliers()[this.currentFloor - 1];
        const winAmount = Math.floor(this.betAmount * mult);
        window.appState.addWallet(winAmount);
        window.soundSystem.win();

        window.showToast(`🎉 Tower conquered! Won ₹${winAmount.toLocaleString()} at ${mult}x!`, 'success');
        this.isPlaying = false;
        this.roundFinished = true;
        this.renderTower(false);
        this.updateStats();
    }

    renderTower(isCollapsed = false) {
        const towerEl = document.getElementById('tower-floors-list');
        if (!towerEl) return;

        const doorCount = this.getDoorCount();
        const mults = this.getMultipliers();
        let html = '';

        for (let f = this.totalFloors - 1; f >= 0; f--) {
            const isCurrent = this.isPlaying && this.currentFloor === f;
            const isCompleted = this.currentFloor > f;
            const floorData = this.floors[f];
            const mult = mults[f];

            let rowClass = 'tower-floor-row';
            if (isCurrent) rowClass += ' floor-active';
            if (isCompleted) rowClass += ' floor-cleared';
            if (isCollapsed && this.currentFloor === f) rowClass += ' floor-collapsed';

            const doorsHtml = Array.from({ length: doorCount }, (_, d) => {
                let doorContent = '🚪';
                if (floorData) {
                    const isBomb = floorData.bombDoors.includes(d);
                    if (floorData.chosenDoor === d) {
                        doorContent = isBomb ? '💥' : '💰';
                    } else if (this.roundFinished && (isCompleted || (isCollapsed && f === this.currentFloor))) {
                        doorContent = isBomb ? '💣' : '💎';
                    }
                }
                return `
                    <button class="tower-door-btn" 
                        ${!isCurrent ? 'disabled' : ''} 
                        onclick="window.towerRushGame.pickDoor(${d})">
                        ${doorContent}
                    </button>
                `;
            }).join('');

            html += `
                <div class="${rowClass}">
                    <span class="floor-badge">F${f + 1} (${mult}x)</span>
                    <div class="floor-doors-wrap">${doorsHtml}</div>
                </div>
            `;
        }
        towerEl.innerHTML = html;
    }

    updateStats() {
        const mults = this.getMultipliers();
        const mult = this.currentFloor === 0 ? 1.00 : mults[this.currentFloor - 1];
        const winAmt = Math.floor(this.betAmount * mult);

        const startBtn = document.getElementById('tower-start-btn');
        const cashBtn = document.getElementById('tower-cashout-btn');
        const multEl = document.getElementById('tower-current-mult');
        const diffSel = document.getElementById('tower-diff-select');

        if (multEl) multEl.textContent = `${mult.toFixed(2)}x`;
        if (diffSel) diffSel.disabled = this.isPlaying;

        if (startBtn) {
            startBtn.style.display = this.isPlaying ? 'none' : 'inline-block';
            startBtn.textContent = `START CLIMB (₹${this.betAmount})`;
        }
        if (cashBtn) {
            cashBtn.style.display = this.isPlaying ? 'inline-block' : 'none';
            cashBtn.disabled = this.currentFloor === 0;
            cashBtn.innerHTML = `CASH OUT ₹${winAmt.toLocaleString()}`;
        }
    }

    destroy() {}
}

window.TowerRushGame = TowerRushGame;
