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
        const rng = window.fairnessEngine.round('scratch');
        const isWin = rng() < 0.38;
        this.tiles = [];

        if (isWin) {
            const r = rng();
            let prizeIdx = 0;
            // Average winning prize is ~2.553x, so 38% win rate gives ~97% RTP
            if (r < 0.90036) prizeIdx = 0;       // 2x
            else if (r < 0.98276) prizeIdx = 1;  // 5x
            else if (r < 0.99776) prizeIdx = 2;  // 10x
            else if (r < 0.99976) prizeIdx = 3;  // 50x
            else if (r < 0.99996) prizeIdx = 4;  // 250x
            else prizeIdx = 5;                   // 1000x

            const chosen = scaledPrizes[prizeIdx];
            this.tiles.push(chosen, chosen, chosen);
            while (this.tiles.length < 9) {
                const other = scaledPrizes[Math.floor(rng() * scaledPrizes.length)];
                if (other.val !== chosen.val && this.tiles.filter(t => t.val === other.val).length < 2) {
                    this.tiles.push(other);
                }
            }
        } else {
            while (this.tiles.length < 9) {
                const p = scaledPrizes[Math.floor(rng() * scaledPrizes.length)];
                if (this.tiles.filter(t => t.val === p.val).length < 2) {
                    this.tiles.push(p);
                }
            }
        }

        // Fisher-Yates shuffle
        for (let i = this.tiles.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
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

        const payout = winPrize ? winPrize.val : 0;
        window.fairnessEngine.recordBet('Scratch & Win', this.ticketPrice, payout / this.ticketPrice, payout);
        if (winPrize) {
            this.tiles.forEach((t, idx) => {
                if (t.val === winPrize.val) {
                    const el = document.getElementById(`scratch-cell-${idx}`);
                    if (el) el.classList.add('scratch-win-cell');
                }
            });
            window.appState.addWallet(winPrize.val);
            window.soundSystem.win();
            window.showToast(`MATCH 3! You won ${winPrize.label}!`, 'success');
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
                ${this.revealed[idx] ? `<span class="scratch-prize">${t.label}</span>` : 'Scratch'}
            </div>
        `).join('');
    }

    destroy() {
        this.scratchAll(); // a paid ticket is always settled
    }
}

class WheelOutGame {
    constructor() {
        this.betAmount = 100;
        this.isSpinning = false;
        this.currentRotation = 0;
        this.spinTimeout = null;
        // 10 visible segments; weights total 1000 and give exactly 97% RTP
        this.segments = [
            { mult: 0,    label: '0x',   color: '#262c31', weight: 200 },
            { mult: 2,    label: '2x',   color: '#31507a', weight: 130 },
            { mult: 0.5,  label: '0.5x', color: '#3b434a', weight: 200 },
            { mult: 5,    label: '5x',   color: '#2f7a5f', weight: 20 },
            { mult: 1.5,  label: '1.5x', color: '#4d5a8c', weight: 140 },
            { mult: 10,   label: '10x',  color: '#c98a3a', textColor: '#000', weight: 8 },
            { mult: 0,    label: '0x',   color: '#2b3137', weight: 199 },
            { mult: 25,   label: '25x',  color: '#9c4353', weight: 2 },
            { mult: 1.2,  label: '1.2x', color: '#6b4a7d', weight: 100 },
            { mult: 50,   label: '50x',  color: '#dcb15c', textColor: '#000', weight: 1 }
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
        if (resEl) resEl.innerHTML = '<span style="color:#9aa0a3;">Select bet & spin the Bonus Wheel!</span>';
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
        let r = window.fairnessEngine.nextFloat('wheel-out') * totalWeight;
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
        if (resEl) resEl.innerHTML = '<span style="color:#dcb15c;">Spinning Wheel...</span>';

        const wheelEl = document.getElementById('wheelout-disc');
        const pickedIdx = this.pickWeightedIndex();
        this.winSegment = this.segments[pickedIdx];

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

        this.spinTimeout = setTimeout(() => this.settleSpin(), 4150);
    }

    settleSpin() {
        this.isSpinning = false;
        this.updateButtons();

        const { mult, label } = this.winSegment;
        const payout = Math.floor(this.betAmount * mult);
        const isProfit = mult > 1;
        if (isProfit) window.appState.addWallet(payout);
        else window.appState.creditWallet(payout);
        window.fairnessEngine.recordBet('Wheel Out', this.betAmount, mult, payout);
        window.soundSystem[isProfit ? 'win' : 'lose']();

        const text = isProfit ? `Landed on ${label}. You won ₹${payout.toLocaleString()}!`
            : (payout > 0 ? `Landed on ${label}. ₹${payout.toLocaleString()} came back.` : 'Landed on 0x. No payout this time.');
        const resEl = document.getElementById('wheelout-result');
        if (resEl) resEl.innerHTML = `<span style="color:${isProfit ? '#45c486' : '#ef6a6a'}; font-weight:700;">${text}</span>`;
        window.showToast(text, isProfit ? 'success' : 'info');
    }

    destroy() {
        if (this.spinTimeout) clearTimeout(this.spinTimeout);
        if (this.isSpinning) this.settleSpin();
    }
}

window.ScratchGame = ScratchGame;
window.WheelOutGame = WheelOutGame;
