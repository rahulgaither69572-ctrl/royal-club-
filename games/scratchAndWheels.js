// Scratch Game & Wheel Out Casino Games
class ScratchGame {
    constructor() {
        this.ticketPrice = 100;
        this.isPlaying = false;
        this.tiles = [];
        this.prizes = [
            { label: '₹200', val: 200 },
            { label: '₹500', val: 500 },
            { label: '₹1,000', val: 1000 },
            { label: '₹5,000', val: 5000 },
            { label: '₹25,000', val: 25000 },
            { label: 'JACKPOT', val: 100000 }
        ];
    }

    init() {
        this.newTicket();
    }

    newTicket() {
        this.isPlaying = false;

        // Generate 9 tiles with high probability of matching 3
        const isWin = Math.random() < 0.45;
        let chosenWinningPrize = null;
        if (isWin) {
            chosenWinningPrize = this.prizes[Math.floor(Math.random() * (this.prizes.length - 1))];
        }

        this.tiles = [];
        if (isWin) {
            // 3 matching prize tiles
            this.tiles.push(chosenWinningPrize, chosenWinningPrize, chosenWinningPrize);
            while (this.tiles.length < 9) {
                const other = this.prizes[Math.floor(Math.random() * this.prizes.length)];
                this.tiles.push(other);
            }
        } else {
            while (this.tiles.length < 9) {
                const p = this.prizes[Math.floor(Math.random() * this.prizes.length)];
                // Ensure no 3 identical
                if (this.tiles.filter(t => t.val === p.val).length < 2) {
                    this.tiles.push(p);
                }
            }
        }

        // Shuffle tiles
        this.tiles.sort(() => Math.random() - 0.5);

        this.revealed = new Array(9).fill(false);
        this.renderTicket();
    }

    buyTicket() {
        if (this.isPlaying) return;
        if (window.appState.wallet < this.ticketPrice) {
            window.showToast("Insufficient Balance! Recharge chips.", "error");
            return;
        }

        window.appState.deductWallet(this.ticketPrice);
        window.soundSystem.chip();
        this.isPlaying = true;
        this.newTicket();
        this.isPlaying = true;

        const buyBtn = document.getElementById('scratch-buy-btn');
        const scratchAllBtn = document.getElementById('scratch-all-btn');
        if (buyBtn) buyBtn.disabled = true;
        if (scratchAllBtn) scratchAllBtn.disabled = false;

        window.showToast("Ticket ready! Scratch the silver squares to match 3 prizes.", "info");
    }

    scratchTile(idx) {
        if (!this.isPlaying || this.revealed[idx]) return;

        this.revealed[idx] = true;
        window.soundSystem.cardFlip();

        const tileEl = document.getElementById(`scratch-cell-${idx}`);
        if (tileEl) {
            tileEl.className = 'scratch-cell scratched';
            tileEl.innerHTML = `<span class="scratch-prize">${this.tiles[idx].label}</span>`;
        }

        this.checkScratchCompletion();
    }

    scratchAll() {
        if (!this.isPlaying) return;
        for (let i = 0; i < 9; i++) {
            this.scratchTile(i);
        }
    }

    checkScratchCompletion() {
        if (this.revealed.every(Boolean)) {
            this.isPlaying = false;
            const buyBtn = document.getElementById('scratch-buy-btn');
            const scratchAllBtn = document.getElementById('scratch-all-btn');
            if (buyBtn) buyBtn.disabled = false;
            if (scratchAllBtn) scratchAllBtn.disabled = true;

            // Count occurrences
            const counts = {};
            this.tiles.forEach(t => {
                counts[t.val] = (counts[t.val] || 0) + 1;
            });

            let winPrize = null;
            for (let val in counts) {
                if (counts[val] >= 3) {
                    winPrize = this.tiles.find(t => t.val == val);
                    break;
                }
            }

            if (winPrize) {
                window.appState.addWallet(winPrize.val);
                window.soundSystem.win();
                window.showToast(`🎉 MATCH 3! Congratulations, you won ${winPrize.label}!`, 'success');
            } else {
                window.soundSystem.lose();
                window.showToast("No 3 matches this time! Try another ticket.", "info");
            }
        }
    }

    renderTicket() {
        const board = document.getElementById('scratch-ticket-grid');
        if (!board) return;

        board.innerHTML = this.tiles.map((t, idx) => `
            <div id="scratch-cell-${idx}" class="scratch-cell ${this.revealed[idx] ? 'scratched' : ''}" onclick="window.scratchGame.scratchTile(${idx})">
                ${this.revealed[idx] ? `<span class="scratch-prize">${t.label}</span>` : '🪙 SCRATCH'}
            </div>
        `).join('');
    }

    destroy() {}
}

class WheelOutGame {
    constructor() {
        this.betAmount = 100;
        this.isSpinning = false;
        this.segments = [
            { mult: 2, color: '#3b82f6' },
            { mult: 5, color: '#10b981' },
            { mult: 1.5, color: '#6366f1' },
            { mult: 10, color: '#f59e0b' },
            { mult: 2, color: '#06b6d4' },
            { mult: 20, color: '#ec4899' },
            { mult: 1.2, color: '#64748b' },
            { mult: 50, color: '#ffd700' },
            { mult: 3, color: '#8b5cf6' },
            { mult: 100, color: '#ef4444' }
        ];
    }

    init() {}

    spin() {
        if (this.isSpinning) return;
        if (window.appState.wallet < this.betAmount) {
            window.showToast("Insufficient Balance! Recharge chips.", "error");
            return;
        }

        window.appState.deductWallet(this.betAmount);
        window.soundSystem.chip();
        this.isSpinning = true;

        const spinBtn = document.getElementById('wheelout-spin-btn');
        const wheelEl = document.getElementById('wheelout-disc');
        if (spinBtn) spinBtn.disabled = true;

        const pickedIdx = Math.floor(Math.random() * this.segments.length);
        const winSegment = this.segments[pickedIdx];

        const segAngle = 360 / this.segments.length;
        const totalDeg = 360 * 6 + (pickedIdx * segAngle) + (segAngle / 2);

        if (wheelEl) {
            wheelEl.style.transition = 'transform 4s cubic-bezier(0.12, 0.9, 0.25, 1)';
            wheelEl.style.transform = `rotate(${totalDeg}deg)`;
        }

        setTimeout(() => {
            this.isSpinning = false;
            if (spinBtn) spinBtn.disabled = false;

            const winAmount = Math.floor(this.betAmount * winSegment.mult);
            window.appState.addWallet(winAmount);
            window.soundSystem.win();

            window.showToast(`🎡 Wheel stopped on ${winSegment.mult}x! Won ₹${winAmount.toLocaleString()}!`, 'success');
        }, 4200);
    }

    destroy() {}
}

window.ScratchGame = ScratchGame;
window.WheelOutGame = WheelOutGame;
