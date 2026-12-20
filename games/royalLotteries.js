// Royal Club Lottery Games: K3 Lotre, 5D Lotre, and TRX Win Go
class K3LotreGame {
    constructor() {
        this.timer = 60;
        this.period = 20261220101;
        this.selectedChip = 50;
        this.currentBets = []; // { type: 'big'|'small'|'odd'|'even'|'sum'|'triple', value, mult, amount }
        this.interval = null;
        this.history = [
            { period: 20261220100, dice: [2, 5, 4], sum: 11, size: 'Big', parity: 'Odd' },
            { period: 20261220099, dice: [1, 3, 2], sum: 6,  size: 'Small', parity: 'Even' },
            { period: 20261220098, dice: [6, 4, 5], sum: 15, size: 'Big', parity: 'Odd' },
            { period: 20261220097, dice: [3, 3, 3], sum: 9,  size: 'Small', parity: 'Odd' }
        ];
        this.sumOdds = {
            3: 207, 4: 69, 5: 34, 6: 20, 7: 13.8, 8: 9.8, 9: 8.2, 10: 7.6,
            11: 7.6, 12: 8.2, 13: 9.8, 14: 13.8, 15: 20, 16: 34, 17: 69, 18: 207
        };
    }

    init() {
        this.renderHistory();
        this.renderMyBets();
        this.startLoop();
    }

    startLoop() {
        if (this.interval) clearInterval(this.interval);
        this.timer = 60;
        this.updateHeader();

        this.interval = setInterval(() => {
            this.timer--;
            const timerEl = document.getElementById('k3-timer');
            if (timerEl) {
                const mins = String(Math.floor(this.timer / 60)).padStart(2, '0');
                const secs = String(this.timer % 60).padStart(2, '0');
                timerEl.textContent = `${mins}:${secs}`;
                timerEl.style.color = (this.timer <= 5 && this.timer > 0) ? '#ff4d4f' : '#00ffcc';
                if (this.timer <= 5 && this.timer > 0) window.soundSystem.tick();
            }
            if (this.timer <= 0) {
                this.resolveRound();
            }
        }, 1000);
    }

    updateHeader() {
        const pEl = document.getElementById('k3-period');
        if (pEl) pEl.textContent = this.period;
    }

    placeBet(type, value, mult = 2) {
        if (this.timer <= 5) {
            window.showToast("Betting closed for last 5s!", "warning");
            return;
        }
        if (window.appState.wallet < this.selectedChip) {
            window.showToast("Insufficient Balance! Recharge chips.", "error");
            return;
        }

        window.appState.deductWallet(this.selectedChip);
        window.soundSystem.chip();

        this.currentBets.push({ type, value, mult, amount: this.selectedChip });
        window.showToast(`K3 Bet ₹${this.selectedChip} on ${value} (${mult}x)`, 'success');
        this.renderMyBets();
    }

    resolveRound() {
        const f1 = window.fairnessEngine ? window.fairnessEngine.nextFloat('k3_d1') : Math.random();
        const f2 = window.fairnessEngine ? window.fairnessEngine.nextFloat('k3_d2') : Math.random();
        const f3 = window.fairnessEngine ? window.fairnessEngine.nextFloat('k3_d3') : Math.random();

        const d1 = Math.floor(f1 * 6) + 1;
        const d2 = Math.floor(f2 * 6) + 1;
        const d3 = Math.floor(f3 * 6) + 1;
        const dice = [d1, d2, d3];
        const sum = d1 + d2 + d3;
        const size = sum >= 11 ? 'Big' : 'Small';
        const parity = sum % 2 === 0 ? 'Even' : 'Odd';
        const isTriple = (d1 === d2 && d2 === d3);

        // Update Dice UI
        const diceMap = { 1: '⚀', 2: '⚁', 3: '⚂', 4: '⚃', 5: '⚄', 6: '⚅' };
        [d1, d2, d3].forEach((val, idx) => {
            const el = document.getElementById(`k3-die-${idx + 1}`);
            if (el) el.textContent = diceMap[val];
        });
        const sumEl = document.getElementById('k3-last-sum');
        if (sumEl) sumEl.textContent = `Sum: ${sum} (${size} • ${parity})`;

        let totalWin = 0;
        this.currentBets.forEach(b => {
            if (b.type === 'big' && size === 'Big') totalWin += b.amount * 2;
            else if (b.type === 'small' && size === 'Small') totalWin += b.amount * 2;
            else if (b.type === 'odd' && parity === 'Odd') totalWin += b.amount * 2;
            else if (b.type === 'even' && parity === 'Even') totalWin += b.amount * 2;
            else if (b.type === 'sum' && parseInt(b.value) === sum) totalWin += b.amount * b.mult;
            else if (b.type === 'triple' && isTriple) totalWin += b.amount * 34;
        });

        const totalBet = this.currentBets.reduce((s, b) => s + b.amount, 0);
        if (totalWin > 0) {
            window.appState.addWallet(totalWin);
            window.soundSystem.win();
            if (window.fairnessEngine && totalBet > 0) window.fairnessEngine.recordBet('K3 Lotre', totalBet, totalWin / totalBet, totalWin);
            window.showToast(`🎲 K3 Result: ${d1}-${d2}-${d3} (Sum ${sum})! Won ₹${Math.floor(totalWin).toLocaleString()}!`, 'success');
        } else if (this.currentBets.length > 0) {
            window.soundSystem.lose();
            if (window.fairnessEngine && totalBet > 0) window.fairnessEngine.recordBet('K3 Lotre', totalBet, 0, 0);
            window.showToast(`🎲 K3 Result: ${d1}-${d2}-${d3} (Sum ${sum})`, 'info');
        }

        this.history.unshift({ period: this.period, dice, sum, size, parity });
        if (this.history.length > 15) this.history.pop();
        this.period++;
        this.currentBets = [];
        this.renderHistory();
        this.renderMyBets();
        this.startLoop();
    }

    renderHistory() {
        const body = document.getElementById('k3-history-body');
        if (!body) return;
        body.innerHTML = this.history.slice(0, 8).map(r => `
            <tr>
                <td>${r.period}</td>
                <td><strong>${r.sum}</strong></td>
                <td>${r.size} / ${r.parity}</td>
                <td>${r.dice.join(' - ')}</td>
            </tr>
        `).join('');
    }

    renderMyBets() {
        const el = document.getElementById('k3-mybets-list');
        if (!el) return;
        if (this.currentBets.length === 0) {
            el.innerHTML = '<div class="empty-bet-hint">No K3 bets placed this round.</div>';
            return;
        }
        el.innerHTML = this.currentBets.map(b => `
            <div class="bet-chip-row">
                <span class="bet-label-badge bg-violet">${b.value} (${b.mult}x)</span>
                <span class="bet-amt">₹${b.amount}</span>
            </div>
        `).join('');
    }

    destroy() {
        if (this.interval) clearInterval(this.interval);
    }
}

class FiveDLotreGame {
    constructor() {
        this.timer = 60;
        this.period = 20261220201;
        this.selectedChip = 50;
        this.activePos = 'A'; // 'A', 'B', 'C', 'D', 'E', 'SUM'
        this.currentBets = [];
        this.interval = null;
        this.history = [
            { period: 20261220200, digits: [4, 8, 1, 9, 3], sum: 25 },
            { period: 20261220199, digits: [0, 2, 7, 5, 1], sum: 15 },
            { period: 20261220198, digits: [9, 6, 4, 2, 8], sum: 29 }
        ];
    }

    init() {
        this.renderHistory();
        this.renderMyBets();
        this.startLoop();
    }

    setPosition(pos, btnEl) {
        this.activePos = pos;
        document.querySelectorAll('.fived-pos-tab').forEach(b => b.classList.remove('active'));
        if (btnEl) btnEl.classList.add('active');
        const lbl = document.getElementById('fived-active-pos-label');
        if (lbl) lbl.textContent = pos === 'SUM' ? 'Total Sum (0–45)' : `Position ${pos} (0–9)`;
    }

    startLoop() {
        if (this.interval) clearInterval(this.interval);
        this.timer = 60;
        const pEl = document.getElementById('fived-period');
        if (pEl) pEl.textContent = this.period;

        this.interval = setInterval(() => {
            this.timer--;
            const timerEl = document.getElementById('fived-timer');
            if (timerEl) {
                const mins = String(Math.floor(this.timer / 60)).padStart(2, '0');
                const secs = String(this.timer % 60).padStart(2, '0');
                timerEl.textContent = `${mins}:${secs}`;
                timerEl.style.color = (this.timer <= 5 && this.timer > 0) ? '#ff4d4f' : '#00ffcc';
                if (this.timer <= 5 && this.timer > 0) window.soundSystem.tick();
            }
            if (this.timer <= 0) {
                this.resolveRound();
            }
        }, 1000);
    }

    placeBet(betType, value, mult = 2) {
        if (this.timer <= 5) {
            window.showToast("Betting closed for last 5s!", "warning");
            return;
        }
        if (this.activePos === 'SUM' && betType === 'digit') {
            window.showToast("Exact digit bets apply to Positions A–E! Switch to A–E.", "warning");
            return;
        }
        if (window.appState.wallet < this.selectedChip) {
            window.showToast("Insufficient Balance! Recharge chips.", "error");
            return;
        }

        window.appState.deductWallet(this.selectedChip);
        window.soundSystem.chip();

        this.currentBets.push({
            pos: this.activePos,
            betType,
            value,
            mult,
            amount: this.selectedChip
        });
        window.showToast(`5D Bet ₹${this.selectedChip} on [${this.activePos}] ${value}`, 'success');
        this.renderMyBets();
    }

    resolveRound() {
        const digits = ['A', 'B', 'C', 'D', 'E'].map((p, idx) => {
            const f = window.fairnessEngine ? window.fairnessEngine.nextFloat(`5d_${p}`) : Math.random();
            const d = Math.floor(f * 10);
            const ball = document.getElementById(`fived-ball-${p}`);
            if (ball) ball.textContent = d;
            return d;
        });

        const sum = digits.reduce((a, b) => a + b, 0);
        const sumBall = document.getElementById('fived-ball-sum');
        if (sumBall) sumBall.textContent = sum;

        const posIndex = { A: 0, B: 1, C: 2, D: 3, E: 4 };
        let totalWin = 0;

        this.currentBets.forEach(b => {
            const targetVal = b.pos === 'SUM' ? sum : digits[posIndex[b.pos]];
            const bigThreshold = b.pos === 'SUM' ? 23 : 5;

            if (b.betType === 'big' && targetVal >= bigThreshold) totalWin += b.amount * 2;
            else if (b.betType === 'small' && targetVal < bigThreshold) totalWin += b.amount * 2;
            else if (b.betType === 'odd' && targetVal % 2 === 1) totalWin += b.amount * 2;
            else if (b.betType === 'even' && targetVal % 2 === 0) totalWin += b.amount * 2;
            else if (b.betType === 'digit' && targetVal === parseInt(b.value)) totalWin += b.amount * 9;
        });

        const totalBet = this.currentBets.reduce((s, b) => s + b.amount, 0);
        if (totalWin > 0) {
            window.appState.addWallet(totalWin);
            window.soundSystem.win();
            if (window.fairnessEngine && totalBet > 0) window.fairnessEngine.recordBet('5D Lotre', totalBet, totalWin / totalBet, totalWin);
            window.showToast(`🎰 5D Result: ${digits.join('-')} (Sum ${sum})! Won ₹${Math.floor(totalWin).toLocaleString()}!`, 'success');
        } else if (this.currentBets.length > 0) {
            window.soundSystem.lose();
            if (window.fairnessEngine && totalBet > 0) window.fairnessEngine.recordBet('5D Lotre', totalBet, 0, 0);
            window.showToast(`5D Result: ${digits.join('-')} (Sum ${sum})`, 'info');
        }

        this.history.unshift({ period: this.period, digits, sum });
        if (this.history.length > 15) this.history.pop();
        this.period++;
        this.currentBets = [];
        this.renderHistory();
        this.renderMyBets();
        this.startLoop();
    }

    renderHistory() {
        const body = document.getElementById('fived-history-body');
        if (!body) return;
        body.innerHTML = this.history.slice(0, 8).map(r => `
            <tr>
                <td>${r.period}</td>
                <td><strong style="letter-spacing:2px;color:#ffd700;">${r.digits.join(' ')}</strong></td>
                <td>${r.sum}</td>
            </tr>
        `).join('');
    }

    renderMyBets() {
        const el = document.getElementById('fived-mybets-list');
        if (!el) return;
        if (this.currentBets.length === 0) {
            el.innerHTML = '<div class="empty-bet-hint">No 5D bets placed this round.</div>';
            return;
        }
        el.innerHTML = this.currentBets.map(b => `
            <div class="bet-chip-row">
                <span class="bet-label-badge bg-green">[${b.pos}] ${b.value}</span>
                <span class="bet-amt">₹${b.amount}</span>
            </div>
        `).join('');
    }

    destroy() {
        if (this.interval) clearInterval(this.interval);
    }
}

class TrxWinGoGame {
    constructor() {
        this.timer = 60;
        this.period = 20261220301;
        this.blockNum = 67489210;
        this.selectedChip = 50;
        this.currentBets = [];
        this.interval = null;
        this.history = [
            { period: 20261220300, block: 67489209, hash: '000000000419f7a8b2e3', number: 3, colors: ['green'], size: 'Small' },
            { period: 20261220299, block: 67489208, hash: '000000000419f7a8c6d8', number: 8, colors: ['red'], size: 'Big' },
            { period: 20261220298, block: 67489207, hash: '000000000419f7a8e1a5', number: 5, colors: ['green', 'violet'], size: 'Big' }
        ];
    }

    init() {
        this.renderHistory();
        this.renderMyBets();
        this.startLoop();
    }

    startLoop() {
        if (this.interval) clearInterval(this.interval);
        this.timer = 60;
        const pEl = document.getElementById('trx-period');
        const bEl = document.getElementById('trx-block-num');
        if (pEl) pEl.textContent = this.period;
        if (bEl) bEl.textContent = `#${this.blockNum}`;

        this.interval = setInterval(() => {
            this.timer--;
            const timerEl = document.getElementById('trx-timer');
            if (timerEl) {
                const mins = String(Math.floor(this.timer / 60)).padStart(2, '0');
                const secs = String(this.timer % 60).padStart(2, '0');
                timerEl.textContent = `${mins}:${secs}`;
                timerEl.style.color = (this.timer <= 5 && this.timer > 0) ? '#ff4d4f' : '#00ffcc';
                if (this.timer <= 5 && this.timer > 0) window.soundSystem.tick();
            }
            if (this.timer <= 0) {
                this.resolveRound();
            }
        }, 1000);
    }

    placeBet(type, value) {
        if (this.timer <= 5) {
            window.showToast("TRX Betting closed for last 5s!", "warning");
            return;
        }
        if (window.appState.wallet < this.selectedChip) {
            window.showToast("Insufficient Balance! Recharge chips.", "error");
            return;
        }

        window.appState.deductWallet(this.selectedChip);
        window.soundSystem.chip();
        this.currentBets.push({ type, value, amount: this.selectedChip });
        window.showToast(`TRX Bet ₹${this.selectedChip} on ${value.toString().toUpperCase()}`, 'success');
        this.renderMyBets();
    }

    resolveRound() {
        const rawFloat = window.fairnessEngine ? window.fairnessEngine.nextFloat('trx_wingo') : Math.random();
        const resultNum = Math.floor(rawFloat * 10);
        const hashSuffix = (window.fairnessEngine && window.fairnessEngine.lastRoundHash)
            ? window.fairnessEngine.lastRoundHash.slice(0, 11)
            : Math.random().toString(16).slice(2, 13);
        const blockHash = `00000000${hashSuffix}${resultNum}`;

        let colors = [];
        if (resultNum === 0) colors = ['red', 'violet'];
        else if (resultNum === 5) colors = ['green', 'violet'];
        else if ([1, 3, 7, 9].includes(resultNum)) colors = ['green'];
        else colors = ['red'];

        const size = resultNum >= 5 ? 'Big' : 'Small';

        let totalWin = 0;
        this.currentBets.forEach(b => {
            if (b.type === 'color') {
                if (b.value === 'violet' && colors.includes('violet')) totalWin += b.amount * 4.5;
                else if (b.value === 'green' && colors.includes('green')) totalWin += resultNum === 5 ? b.amount * 1.5 : b.amount * 2;
                else if (b.value === 'red' && colors.includes('red')) totalWin += resultNum === 0 ? b.amount * 1.5 : b.amount * 2;
            } else if (b.type === 'size') {
                if (b.value === size.toLowerCase()) totalWin += b.amount * 2;
            } else if (b.type === 'number') {
                if (parseInt(b.value) === resultNum) totalWin += b.amount * 9;
            }
        });

        const hashEl = document.getElementById('trx-last-hash');
        if (hashEl) hashEl.textContent = `Block #${this.blockNum}: ...${blockHash.slice(-10)} ➔ [${resultNum}]`;

        const totalBet = this.currentBets.reduce((s, b) => s + b.amount, 0);
        if (totalWin > 0) {
            window.appState.addWallet(totalWin);
            window.soundSystem.win();
            if (window.fairnessEngine && totalBet > 0) window.fairnessEngine.recordBet('TRX Win Go', totalBet, totalWin / totalBet, totalWin);
            window.showToast(`⛓️ TRX Block #${this.blockNum}: [${resultNum} ${size}]! Won ₹${Math.floor(totalWin).toLocaleString()}!`, 'success');
        } else if (this.currentBets.length > 0) {
            window.soundSystem.lose();
            if (window.fairnessEngine && totalBet > 0) window.fairnessEngine.recordBet('TRX Win Go', totalBet, 0, 0);
            window.showToast(`⛓️ TRX Block #${this.blockNum} Result: ${resultNum} (${size})`, 'info');
        }

        this.history.unshift({ period: this.period, block: this.blockNum, hash: blockHash, number: resultNum, colors, size });
        if (this.history.length > 15) this.history.pop();

        this.period++;
        this.blockNum += 20;
        this.currentBets = [];
        this.renderHistory();
        this.renderMyBets();
        this.startLoop();
    }

    renderHistory() {
        const body = document.getElementById('trx-history-body');
        if (!body) return;
        body.innerHTML = this.history.slice(0, 8).map(row => {
            const dots = row.colors.map(c => `<span class="color-dot dot-${c}"></span>`).join(' ');
            return `
                <tr>
                    <td>${row.period}</td>
                    <td style="font-family:monospace;font-size:11px;color:#38bdf8;">#${row.block}<br>...${row.hash.slice(-6)}</td>
                    <td><strong>${row.number}</strong> (${row.size})</td>
                    <td><div class="dot-wrap">${dots}</div></td>
                </tr>
            `;
        }).join('');
    }

    renderMyBets() {
        const el = document.getElementById('trx-mybets-list');
        if (!el) return;
        if (this.currentBets.length === 0) {
            el.innerHTML = '<div class="empty-bet-hint">No TRX bets placed this round.</div>';
            return;
        }
        el.innerHTML = this.currentBets.map(b => `
            <div class="bet-chip-row">
                <span class="bet-label-badge bg-violet">${b.value.toString().toUpperCase()}</span>
                <span class="bet-amt">₹${b.amount}</span>
            </div>
        `).join('');
    }

    destroy() {
        if (this.interval) clearInterval(this.interval);
    }
}

window.K3LotreGame = K3LotreGame;
window.FiveDLotreGame = FiveDLotreGame;
window.TrxWinGoGame = TrxWinGoGame;
