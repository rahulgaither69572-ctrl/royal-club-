// Fortune Gems 3x3 Slot Machine
class FortuneGemsGame {
    constructor() {
        this.betAmount = 50;
        this.isSpinning = false;
        this.symbols = [
            { icon: '💎', name: 'Ruby', mult: 5 },
            { icon: '🟢', name: 'Emerald', mult: 4 },
            { icon: '🔷', name: 'Sapphire', mult: 3 },
            { icon: '🟡', name: 'Topaz', mult: 2 },
            { icon: '👑', name: 'Crown', mult: 15 },
            { icon: '🦅', name: 'Wild Garuda', mult: 50 },
            { icon: '7️⃣', name: 'Seven', mult: 25 }
        ];
        this.grid = [
            ['💎', '🟢', '🔷'],
            ['👑', '🦅', '👑'],
            ['🟡', '💎', '🟢']
        ];
    }

    init() {
        this.renderGrid();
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

        const spinBtn = document.getElementById('fg-spin-btn');
        if (spinBtn) spinBtn.disabled = true;

        // Animated reel spinning
        let spinCount = 0;
        const interval = setInterval(() => {
            spinCount++;
            for (let r = 0; r < 3; r++) {
                for (let c = 0; c < 3; c++) {
                    const randomSym = this.symbols[Math.floor(Math.random() * this.symbols.length)].icon;
                    this.grid[r][c] = randomSym;
                }
            }
            window.soundSystem.tick();
            this.renderGrid();

            if (spinCount > 12) {
                clearInterval(interval);
                this.finalizeSpin();
            }
        }, 80);
    }

    finalizeSpin() {
        this.isSpinning = false;
        const spinBtn = document.getElementById('fg-spin-btn');
        if (spinBtn) spinBtn.disabled = false;

        // Check paylines (Rows, Columns, Diagonals)
        let totalWin = 0;
        let winLines = [];

        // Rows
        for (let r = 0; r < 3; r++) {
            if (this.checkLine(this.grid[r][0], this.grid[r][1], this.grid[r][2])) {
                const sym = this.getWinningSymbol(this.grid[r][0], this.grid[r][1], this.grid[r][2]);
                totalWin += this.betAmount * sym.mult;
                winLines.push(`Row ${r + 1} (${sym.mult}x)`);
            }
        }

        // Columns
        for (let c = 0; c < 3; c++) {
            if (this.checkLine(this.grid[0][c], this.grid[1][c], this.grid[2][c])) {
                const sym = this.getWinningSymbol(this.grid[0][c], this.grid[1][c], this.grid[2][c]);
                totalWin += this.betAmount * sym.mult;
                winLines.push(`Col ${c + 1} (${sym.mult}x)`);
            }
        }

        // Diagonals
        if (this.checkLine(this.grid[0][0], this.grid[1][1], this.grid[2][2])) {
            const sym = this.getWinningSymbol(this.grid[0][0], this.grid[1][1], this.grid[2][2]);
            totalWin += this.betAmount * sym.mult;
            winLines.push(`Diagonal \\ (${sym.mult}x)`);
        }
        if (this.checkLine(this.grid[0][2], this.grid[1][1], this.grid[2][0])) {
            const sym = this.getWinningSymbol(this.grid[0][2], this.grid[1][1], this.grid[2][0]);
            totalWin += this.betAmount * sym.mult;
            winLines.push(`Diagonal / (${sym.mult}x)`);
        }

        if (totalWin > 0) {
            window.appState.addWallet(totalWin);
            window.soundSystem.win();
            window.showToast(`🎉 MEGA WIN! Won ₹${totalWin.toLocaleString()} on ${winLines.join(', ')}!`, 'success');
        } else {
            window.soundSystem.lose();
        }

        this.renderGrid();
    }

    checkLine(a, b, c) {
        if (a === '🦅' || b === '🦅' || c === '🦅') {
            const nonWild = [a, b, c].find(s => s !== '🦅');
            if (!nonWild) return true; // All wilds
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
                html += `<div class="slot-reel-cell">${this.grid[r][c]}</div>`;
            }
        }
        board.innerHTML = html;
    }

    destroy() {}
}

window.FortuneGemsGame = FortuneGemsGame;
