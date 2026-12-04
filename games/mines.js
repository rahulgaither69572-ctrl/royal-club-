// 5x5 Grid Mines Betting Game
class MinesGame {
    constructor() {
        this.gridSize = 25;
        this.mineCount = 3;
        this.betAmount = 100;
        this.isPlaying = false;
        this.mines = []; // indices of mines
        this.revealed = []; // indices of revealed gems
        this.multipliers = [1.15, 1.35, 1.62, 1.98, 2.45, 3.10, 4.05, 5.45, 7.60, 11.20, 18.00, 32.00];
    }

    init() {
        this.renderGrid();
        this.updateStats();
    }

    setMineCount(count) {
        if (this.isPlaying) return;
        this.mineCount = parseInt(count);
        this.updateStats();
    }

    setBet(amt) {
        if (this.isPlaying) return;
        this.betAmount = amt;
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
        this.revealed = [];
        this.mines = [];

        // Distribute mines randomly
        while (this.mines.length < this.mineCount) {
            const idx = Math.floor(Math.random() * this.gridSize);
            if (!this.mines.includes(idx)) {
                this.mines.push(idx);
            }
        }

        this.renderGrid();
        this.updateStats();
        window.showToast("Mines round started! Click tiles to find gems.", "info");
    }

    clickTile(idx) {
        if (!this.isPlaying || this.revealed.includes(idx)) return;

        if (this.mines.includes(idx)) {
            // Hit a mine!
            window.soundSystem.lose();
            this.gameOver(false, idx);
        } else {
            // Found a gem!
            this.revealed.push(idx);
            window.soundSystem.win();

            const tileEl = document.getElementById(`mine-tile-${idx}`);
            if (tileEl) {
                tileEl.className = 'mine-tile tile-gem revealed';
                tileEl.innerHTML = '💎';
            }

            this.updateStats();

            // All safe tiles found
            if (this.revealed.length === this.gridSize - this.mineCount) {
                this.cashOut();
            }
        }
    }

    getCurrentMultiplier() {
        if (this.revealed.length === 0) return 1.00;
        const baseMult = (this.gridSize / (this.gridSize - this.mineCount));
        const mult = Math.pow(baseMult, this.revealed.length) * 0.98;
        return +mult.toFixed(2);
    }

    cashOut() {
        if (!this.isPlaying || this.revealed.length === 0) return;

        const mult = this.getCurrentMultiplier();
        const winAmount = Math.floor(this.betAmount * mult);
        window.appState.addWallet(winAmount);
        window.soundSystem.win();

        window.showToast(`🎉 Cashed out ₹${winAmount.toLocaleString()} at ${mult}x!`, 'success');
        this.gameOver(true);
    }

    gameOver(won, explodedIdx = null) {
        this.isPlaying = false;

        // Reveal all tiles
        for (let i = 0; i < this.gridSize; i++) {
            const tileEl = document.getElementById(`mine-tile-${i}`);
            if (!tileEl) continue;

            if (this.mines.includes(i)) {
                tileEl.className = `mine-tile tile-mine ${i === explodedIdx ? 'exploded' : ''}`;
                tileEl.innerHTML = '💣';
            } else if (!this.revealed.includes(i)) {
                tileEl.className = 'mine-tile tile-gem-unclaimed';
                tileEl.innerHTML = '💎';
            }
        }

        this.updateStats();
    }

    updateStats() {
        const mult = this.getCurrentMultiplier();
        const winAmt = Math.floor(this.betAmount * mult);

        const multEl = document.getElementById('mines-current-mult');
        const profitEl = document.getElementById('mines-current-profit');
        const startBtn = document.getElementById('mines-start-btn');
        const cashBtn = document.getElementById('mines-cashout-btn');

        if (multEl) multEl.textContent = `${mult.toFixed(2)}x`;
        if (profitEl) profitEl.textContent = `₹${winAmt.toLocaleString()}`;

        if (startBtn) startBtn.style.display = this.isPlaying ? 'none' : 'inline-block';
        if (cashBtn) {
            cashBtn.style.display = this.isPlaying ? 'inline-block' : 'none';
            cashBtn.disabled = this.revealed.length === 0;
            cashBtn.innerHTML = `CASH OUT ₹${winAmt.toLocaleString()}`;
        }
    }

    renderGrid() {
        const grid = document.getElementById('mines-grid-board');
        if (!grid) return;

        grid.innerHTML = Array.from({ length: this.gridSize }, (_, i) => `
            <div id="mine-tile-${i}" class="mine-tile" onclick="window.minesGame.clickTile(${i})">
                <span class="tile-icon">★</span>
            </div>
        `).join('');
    }

    destroy() {}
}

window.MinesGame = MinesGame;
