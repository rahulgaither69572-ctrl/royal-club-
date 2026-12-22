// 5x5 Grid Mines Betting Game (Exact Combinatorics Multipliers)
class MinesGame {
    constructor() {
        this.gridSize = 25;
        this.mineCount = 3;
        this.betAmount = 100;
        this.isPlaying = false;
        this.mines = [];
        this.revealed = [];
    }

    init() {
        this.renderGrid();
        this.updateStats();
    }

    setMineCount(count) {
        if (this.isPlaying) return;
        this.mineCount = Math.min(24, Math.max(1, parseInt(count) || 3));
        this.revealed = [];
        this.lost = false;
        this.renderGrid();
        this.updateStats();
    }

    setBet(amt) {
        if (this.isPlaying) {
            window.showToast("Finish or Cash Out current round first!", "warning");
            return;
        }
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
        this.lost = false;
        this.revealed = [];
        this.mines = [];

        const tiles = Array.from({ length: this.gridSize }, (_, i) => i);
        this.mines = window.fairnessEngine.shuffle(tiles, 'mines').slice(0, this.mineCount);

        const hashEl = document.getElementById('mines-fair-hash');
        if (hashEl && window.fairnessEngine && window.fairnessEngine.lastRoundHash) {
            hashEl.textContent = `Hash: ${window.fairnessEngine.lastRoundHash.slice(0, 10)}...`;
        }

        this.renderGrid();
        this.updateStats();
        window.showToast(`Mines started (${this.mineCount} Mines)! Tap tiles for Gems.`, "info");
    }

    pickRandomTile() {
        if (!this.isPlaying) return;
        const available = [];
        for (let i = 0; i < this.gridSize; i++) {
            if (!this.revealed.includes(i)) available.push(i);
        }
        if (available.length === 0) return;
        const pick = available[Math.floor(Math.random() * available.length)];
        this.clickTile(pick);
    }

    clickTile(idx) {
        if (!this.isPlaying) {
            window.showToast('Press Start Game first.', 'info');
            return;
        }
        if (this.revealed.includes(idx)) return;

        if (this.mines.includes(idx)) {
            window.soundSystem.lose();
            if (window.fairnessEngine) window.fairnessEngine.recordBet('Mines', this.betAmount, 0, 0);
            this.gameOver(false, idx);
            window.showToast("💥 BOOM! Hit a hidden mine!", "error");
        } else {
            this.revealed.push(idx);
            window.soundSystem.win();

            const tileEl = document.getElementById(`mine-tile-${idx}`);
            if (tileEl) {
                tileEl.className = 'mine-tile tile-gem revealed';
                tileEl.innerHTML = '💎';
            }

            this.updateStats();

            if (this.revealed.length === this.gridSize - this.mineCount) {
                this.cashOut();
            }
        }
    }

    // Exact fair combinatorics formula with 2% house edge
    calcMultiplierForCount(gemsFound) {
        if (gemsFound <= 0) return 1.00;
        let mult = 0.98;
        for (let i = 0; i < gemsFound; i++) {
            const remainingTiles = this.gridSize - i;
            const remainingSafe = (this.gridSize - this.mineCount) - i;
            if (remainingSafe <= 0) break;
            mult *= (remainingTiles / remainingSafe);
        }
        return +mult.toFixed(2);
    }

    getCurrentMultiplier() {
        return this.calcMultiplierForCount(this.revealed.length);
    }

    getNextMultiplier() {
        if (this.revealed.length >= this.gridSize - this.mineCount) return this.getCurrentMultiplier();
        return this.calcMultiplierForCount(this.revealed.length + 1);
    }

    cashOut() {
        if (!this.isPlaying || this.revealed.length === 0) return;

        const mult = this.getCurrentMultiplier();
        const winAmount = Math.floor(this.betAmount * mult);
        window.appState.addWallet(winAmount);
        window.soundSystem.win();
        if (window.fairnessEngine) window.fairnessEngine.recordBet('Mines', this.betAmount, mult, winAmount);

        window.showToast(`🎉 Cashed out ₹${winAmount.toLocaleString()} at ${mult}x!`, 'success');
        this.gameOver(true);
    }

    gameOver(won, explodedIdx = null) {
        this.isPlaying = false;
        this.lost = !won;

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
        const nextMult = this.getNextMultiplier();
        const winAmt = Math.floor(this.betAmount * mult);

        const multEl = document.getElementById('mines-current-mult');
        const nextEl = document.getElementById('mines-next-mult');
        const profitEl = document.getElementById('mines-current-profit');
        const startBtn = document.getElementById('mines-start-btn');
        const cashBtn = document.getElementById('mines-cashout-btn');
        const mineSelect = document.getElementById('mines-count-select');

        if (multEl) multEl.textContent = this.lost ? '0.00x' : `${mult.toFixed(2)}x`;
        if (nextEl) nextEl.textContent = `${nextMult.toFixed(2)}x`;
        if (profitEl) profitEl.textContent = `₹${(this.isPlaying && this.revealed.length ? winAmt - this.betAmount : 0).toLocaleString()}`;
        if (mineSelect) mineSelect.disabled = this.isPlaying;

        if (startBtn) {
            startBtn.style.display = this.isPlaying ? 'none' : 'inline-block';
            startBtn.textContent = `START GAME (₹${this.betAmount})`;
        }
        const randomBtn = document.getElementById('mines-random-btn');
        if (randomBtn) {
            randomBtn.style.display = this.isPlaying ? 'inline-block' : 'none';
        }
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

    destroy() {
        // Leaving mid-round takes the current win, or returns the stake if nothing was played yet
        if (this.isPlaying && this.revealed.length === 0) {
            this.isPlaying = false;
            window.appState.refundWallet(this.betAmount);
        }
        this.cashOut();
    }
}

window.MinesGame = MinesGame;
