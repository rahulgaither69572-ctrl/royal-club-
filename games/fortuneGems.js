// Fortune Gems 3x3 Slot Machine (Weighted Symbols + Payline Highlights)
class FortuneGemsGame {
    constructor() {
        this.betAmount = 50;
        this.isSpinning = false;
        this.spinInterval = null;
        this.winningCells = new Set();
        // Weights are tuned for ~97% RTP across 5 paylines (3 rows + 2 diagonals)
        this.symbols = [
            { icon: '🟡', name: 'Topaz', mult: 2, weight: 33 },
            { icon: '🔷', name: 'Sapphire', mult: 3, weight: 27 },
            { icon: '🟢', name: 'Emerald', mult: 4, weight: 19 },
            { icon: '💎', name: 'Ruby', mult: 5, weight: 13 },
            { icon: '👑', name: 'Crown', mult: 15, weight: 5 },
            { icon: '7️⃣', name: 'Seven', mult: 25, weight: 2 },
            { icon: '🦅', name: 'Wild Garuda', mult: 50, weight: 1 }
        ];
        this.grid = [
            ['💎', '🟢', '🔷'],
            ['👑', '🦅', '👑'],
            ['🟡', '💎', '🟢']
        ];
    }

    init() {
        this.winningCells.clear();
        this.renderGrid();
        this.updateButtons();
    }

    setBet(amt) {
        if (this.isSpinning) {
            window.showToast("Wait for reels to stop!", "warning");
            return;
        }
        this.betAmount = amt;
        this.updateButtons();
    }

    updateButtons() {
        const spinBtn = document.getElementById('fg-spin-btn');
        if (spinBtn) {
            spinBtn.disabled = this.isSpinning;
            spinBtn.textContent = `SPIN (₹${this.betAmount})`;
        }
    }

    pickWeightedSymbol(rng = Math.random) {
        const total = this.symbols.reduce((s, sym) => s + sym.weight, 0);
        let r = rng() * total;
        for (const sym of this.symbols) {
            r -= sym.weight;
            if (r <= 0) return sym.icon;
        }
        return '🟡';
    }

    spin() {
        if (this.isSpinning) return;
        if (window.appState.wallet < this.betAmount) {
            window.showToast("Insufficient Balance! Recharge chips.", "error");
            return;
        }

        window.appState.deductWallet(this.betAmount);
        window.soundSystem.chip();
        this.isSpinning = true;
        this.winningCells.clear();
        this.updateButtons();
        this.drawResult();
        let spinCount = 0;
        this.spinInterval = setInterval(() => {
            spinCount++;
            for (let r = 0; r < 3; r++) {
                for (let c = 0; c < 3; c++) {
                    this.grid[r][c] = spinCount >= 8 + c * 4 ? this.result[r][c] : this.pickWeightedSymbol();
                }
            }
            window.soundSystem.tick();
            this.renderGrid();

            if (spinCount >= 16) {
                clearInterval(this.spinInterval);
                this.spinInterval = null;
                this.finalizeSpin();
            }
        }, 75);
    }

    drawResult() {
        const rng = window.fairnessEngine.round('fortune-gems');
        this.result = this.grid.map(row => row.map(() => this.pickWeightedSymbol(rng)));
    }

    finalizeSpin() {
        this.isSpinning = false;
        this.updateButtons();

        if (!this.result) this.drawResult();
        this.grid = this.result;
        this.result = null;

        let totalWin = 0;
        const winLines = [];
        this.winningCells.clear();

        // Rows
        for (let r = 0; r < 3; r++) {
            if (this.checkLine(this.grid[r][0], this.grid[r][1], this.grid[r][2])) {
                const sym = this.getWinningSymbol(this.grid[r][0], this.grid[r][1], this.grid[r][2]);
                totalWin += this.betAmount * sym.mult;
                winLines.push(`Row ${r + 1} (${sym.mult}x)`);
                this.winningCells.add(`${r}-0`);
                this.winningCells.add(`${r}-1`);
                this.winningCells.add(`${r}-2`);
            }
        }

        // Diagonals
        if (this.checkLine(this.grid[0][0], this.grid[1][1], this.grid[2][2])) {
            const sym = this.getWinningSymbol(this.grid[0][0], this.grid[1][1], this.grid[2][2]);
            totalWin += this.betAmount * sym.mult;
            winLines.push(`Diag \\ (${sym.mult}x)`);
            this.winningCells.add('0-0');
            this.winningCells.add('1-1');
            this.winningCells.add('2-2');
        }
        if (this.checkLine(this.grid[0][2], this.grid[1][1], this.grid[2][0])) {
            const sym = this.getWinningSymbol(this.grid[0][2], this.grid[1][1], this.grid[2][0]);
            totalWin += this.betAmount * sym.mult;
            winLines.push(`Diag / (${sym.mult}x)`);
            this.winningCells.add('0-2');
            this.winningCells.add('1-1');
            this.winningCells.add('2-0');
        }

        window.fairnessEngine.recordBet('Fortune Gems', this.betAmount, totalWin / this.betAmount, totalWin);
        if (totalWin > 0) {
            window.appState.addWallet(totalWin);
            window.soundSystem.win();
            window.showToast(`🎉 WIN ₹${totalWin.toLocaleString()}! (${winLines.join(', ')})`, 'success');
        } else {
            window.soundSystem.lose();
        }

        this.renderGrid();
    }

    checkLine(a, b, c) {
        if (a === '🦅' || b === '🦅' || c === '🦅') {
            const nonWild = [a, b, c].find(s => s !== '🦅');
            if (!nonWild) return true;
            return [a, b, c].every(s => s === nonWild || s === '🦅');
        }
        return a === b && b === c;
    }

    getWinningSymbol(a, b, c) {
        const icon = [a, b, c].find(s => s !== '🦅') || '🦅';
        return this.symbols.find(s => s.icon === icon) || this.symbols[0];
    }

    renderGrid() {
        const board = document.getElementById('fg-slot-reels');
        if (!board) return;

        let html = '';
        for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 3; c++) {
                const isWin = this.winningCells.has(`${r}-${c}`);
                html += `<div class="slot-reel-cell ${isWin ? 'slot-win-cell' : ''}">${this.grid[r][c]}</div>`;
            }
        }
        board.innerHTML = html;
    }

    destroy() {
        if (this.spinInterval) clearInterval(this.spinInterval);
        if (this.isSpinning) this.finalizeSpin();
    }
}

window.FortuneGemsGame = FortuneGemsGame;
