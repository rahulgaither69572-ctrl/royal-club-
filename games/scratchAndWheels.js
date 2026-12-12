// Scratch Game & Wheel Out / Bonus Wheel Casino Games
class ScratchGame {
    constructor() {
        this.ticketPrice = 100;
        this.isPlaying = false;
        this.tiles = [];
        this.revealed = new Array(9).fill(false);
        this.winningIndices = [];
        this.prizes = [
            { label: '₹200', val: 200 },
            { label: '₹500', val: 500 },
            { label: '₹1,000', val: 1000 },
            { label: '₹5,000', val: 5000 },
            { label: '₹25,000', val: 25000 },
            { label: '₹1,00,000', val: 100000 }
        ];
    }

    init() {
        this.preparePreviewTicket();
        this.updateButtons();
    }

    setBet(amt) {
        if (this.isPlaying) {
            window.showToast("Finish current ticket first!", "warning");
            return;
        }
        this.ticketPrice = amt;
        this.updateButtons();
    }

    getScaledPrizes() {
        const scale = this.ticketPrice / 100;
        return this.prizes.map(p => {
            const scaledVal = Math.max(10, Math.round(p.val * scale));
            return {
                val: scaledVal,
                label: '₹' + scaledVal.toLocaleString()
            };
        });
    }

    preparePreviewTicket() {
        this.isPlaying = false;
        this.winningIndices = [];
        this.revealed = new Array(9).fill(false);
        const scaledPrizes = this.getScaledPrizes();
        this.tiles = Array.from({ length: 9 }, (_, i) => scaledPrizes[i % scaledPrizes.length]);
        this.renderTicket();
    }

    newTicket() {
        this.winningIndices = [];
        const scaledPrizes = this.getScaledPrizes();

        // Fair ~38% win rate weighted toward smaller prizes
        const isWin = Math.random() < 0.38;
        this.tiles = [];

        if (isWin) {
            const r = Math.random();
            let prizeIdx = 0;
            if (r < 0.45) prizeIdx = 0;       // 2x
            else if (r < 0.75) prizeIdx = 1;  // 5x
            else if (r < 0.90) prizeIdx = 2;  // 10x
            else if (r < 0.97) prizeIdx = 3;  // 50x
            else if (r < 0.995) prizeIdx = 4; // 250x
            else prizeIdx = 5;                // 1000x

            const chosen = scaledPrizes[prizeIdx];
            this.tiles.push(chosen, chosen, chosen);
            while (this.tiles.length < 9) {
                const other = scaledPrizes[Math.floor(Math.random() * scaledPrizes.length)];
                if (other.val !== chosen.val && this.tiles.filter(t => t.val === other.val).length < 2) {
                    this.tiles.push(other);
                }
            }
        } else {
            while (this.tiles.length < 9) {
                const p = scaledPrizes[Math.floor(Math.random() * scaledPrizes.length)];
                if (this.tiles.filter(t => t.val === p.val).length < 2) {
                    this.tiles.push(p);
                }
            }
        }

        // Fisher-Yates shuffle
        for (let i = this.tiles.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [this.tiles[i], this.tiles[j]] = [this.tiles[j], this.tiles[i]];
        }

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
        this.newTicket();
        this.isPlaying = true;
        this.updateButtons();

        window.showToast("Ticket ready! Scratch the silver panels to match 3 prizes.", "info");
    }

    scratchTile(idx) {
        if (!this.isPlaying) {
            window.showToast("Click 'BUY TICKET' first to start!", "warning");
            return;
        }
        if (this.revealed[idx]) return;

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
            if (!this.revealed[i]) {
                this.revealed[i] = true;
                const tileEl = document.getElementById(`scratch-cell-${i}`);
                if (tileEl) {
                    tileEl.className = 'scratch-cell scratched';
                    tileEl.innerHTML = `<span class="scratch-prize">${this.tiles[i].label}</span>`;
                }
            }
        }
        window.soundSystem.cardFlip();
        this.checkScratchCompletion();
    }

    checkScratchCompletion() {
        if (!this.revealed.every(Boolean)) return;

        this.isPlaying = false;
        this.updateButtons();

        const counts = {};
        this.tiles.forEach(t => {
            counts[t.val] = (counts[t.val] || 0) + 1;
        });

        let winPrize = null;
        for (const val in counts) {
            if (counts[val] >= 3) {
                winPrize = this.tiles.find(t => t.val == val);
                break;
            }
        }

        if (winPrize) {
            this.tiles.forEach((t, idx) => {
                if (t.val === winPrize.val) {
                    const el = document.getElementById(`scratch-cell-${idx}`);
                    if (el) el.classList.add('scratch-win-cell');
                }
            });
            window.appState.addWallet(winPrize.val);
            window.soundSystem.win();
            window.showToast(`🎉 MATCH 3! You won ${winPrize.label}!`, 'success');
        } else {
            window.soundSystem.lose();
            window.showToast("No 3 matches this time! Buy another ticket.", "info");
        }
    }

    updateButtons() {
        const buyBtn = document.getElementById('scratch-buy-btn');
        const scratchAllBtn = document.getElementById('scratch-all-btn');
        if (buyBtn) {
            buyBtn.disabled = this.isPlaying;
            buyBtn.textContent = `BUY TICKET (₹${this.ticketPrice})`;
        }
        if (scratchAllBtn) {
            scratchAllBtn.disabled = !this.isPlaying;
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
        this.currentRotation = 0;
        this.spinTimeout = null;
        // 10 visible segments with crisp labels and balanced casino weights
        this.segments = [
            { mult: 0,    label: '0x',   color: '#334155', weight: 22 },
            { mult: 2,    label: '2x',   color: '#3b82f6', weight: 18 },
            { mult: 0.5,  label: '0.5x', color: '#64748b', weight: 18 },
            { mult: 5,    label: '5x',   color: '#10b981', weight: 8 },
            { mult: 1.5,  label: '1.5x', color: '#6366f1', weight: 16 },
            { mult: 10,   label: '10x',  color: '#f59e0b', textColor: '#000', weight: 4 },
            { mult: 0,    label: '0x',   color: '#1e293b', weight: 10 },
            { mult: 25,   label: '25x',  color: '#ec4899', weight: 2 },
            { mult: 1.2,  label: '1.2x', color: '#8b5cf6', weight: 12 },
            { mult: 50,   label: '50x',  color: '#ffd700', textColor: '#000', weight: 1 }
        ];
    }

    init() {
        if (window.renderLabeledWheelSVG) {
            window.renderLabeledWheelSVG('wheelout-disc', this.segments);
        }
        const wheelEl = document.getElementById('wheelout-disc');
        if (wheelEl) {
            wheelEl.style.transition = 'none';
            wheelEl.style.transform = `rotate(${this.currentRotation}deg)`;
        }
        const resEl = document.getElementById('wheelout-result');
        if (resEl) resEl.innerHTML = '<span style="color:#8e9bb4;">Select bet & spin the Bonus Wheel!</span>';
        this.updateButtons();
    }

    setBet(amt) {
        if (this.isSpinning) {
            window.showToast("Wait for wheel to stop!", "warning");
            return;
        }
        this.betAmount = amt;
        this.updateButtons();
    }

    updateButtons() {
        const spinBtn = document.getElementById('wheelout-spin-btn');
        if (spinBtn) {
            spinBtn.disabled = this.isSpinning;
            spinBtn.textContent = `SPIN WHEEL (₹${this.betAmount})`;
        }
    }

    pickWeightedIndex() {
        const totalWeight = this.segments.reduce((acc, s) => acc + s.weight, 0);
        let r = Math.random() * totalWeight;
        for (let i = 0; i < this.segments.length; i++) {
            r -= this.segments[i].weight;
            if (r <= 0) return i;
        }
        return 0;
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
        this.updateButtons();

        const resEl = document.getElementById('wheelout-result');
        if (resEl) resEl.innerHTML = '<span style="color:#ffd700;">🎡 Spinning Wheel...</span>';

        const wheelEl = document.getElementById('wheelout-disc');
        const pickedIdx = this.pickWeightedIndex();
        const winSegment = this.segments[pickedIdx];

        const segAngle = 360 / this.segments.length;
        // Slice center relative to 12 o'clock clockwise
        const sliceCenterFromTop = pickedIdx * segAngle + segAngle / 2;
        const targetMod = (360 - (sliceCenterFromTop % 360)) % 360;
        const currentMod = ((this.currentRotation % 360) + 360) % 360;
        const deltaMod = (targetMod - currentMod + 360) % 360;
        const jitter = (Math.random() - 0.5) * (segAngle * 0.4);

        this.currentRotation += 360 * 6 + deltaMod + jitter;

        if (wheelEl) {
            wheelEl.style.transition = 'transform 4s cubic-bezier(0.12, 0.9, 0.22, 1)';
            wheelEl.style.transform = `rotate(${this.currentRotation}deg)`;
        }

        this.spinTimeout = setTimeout(() => {
            this.isSpinning = false;
            this.updateButtons();

            const winAmount = Math.floor(this.betAmount * winSegment.mult);
            if (winAmount > 0) {
                window.appState.addWallet(winAmount);
                window.soundSystem.win();
                if (resEl) {
                    resEl.innerHTML = `<span style="color:#00e676; font-weight:800;">🎯 Landed on ${winSegment.label} — Won ₹${winAmount.toLocaleString()}!</span>`;
                }
                window.showToast(`🎡 Wheel stopped on ${winSegment.label}! Won ₹${winAmount.toLocaleString()}!`, 'success');
            } else {
                window.soundSystem.lose();
                if (resEl) {
                    resEl.innerHTML = `<span style="color:#ff3366; font-weight:800;">🎯 Landed on 0x — Better luck next spin!</span>`;
                }
                window.showToast('🎡 Wheel landed on 0x! Try again.', 'info');
            }
        }, 4150);
    }

    destroy() {
        if (this.spinTimeout) clearTimeout(this.spinTimeout);
        this.isSpinning = false;
    }
}

window.ScratchGame = ScratchGame;
window.WheelOutGame = WheelOutGame;
