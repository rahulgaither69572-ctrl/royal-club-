// Royal Win Go (Red Green Violet + Big/Small + 30s/1m/3m/5m Timer Modes)
class ColorPredictionGame {
    constructor() {
        this.modeSeconds = 30; // 30, 60, 180, 300
        this.timer = 30;
        this.period = 20261220045;
        this.selectedChip = 50;
        this.currentBets = [];
        this.interval = null;
        this.modalTimeout = null;
        this.history = [
            { period: 20261220044, number: 7, colors: ['green'], size: 'Big' },
            { period: 20261220043, number: 2, colors: ['red'], size: 'Small' },
            { period: 20261220042, number: 0, colors: ['red', 'violet'], size: 'Small' },
            { period: 20261220041, number: 8, colors: ['red'], size: 'Big' },
            { period: 20261220040, number: 5, colors: ['green', 'violet'], size: 'Big' },
            { period: 20261220039, number: 3, colors: ['green'], size: 'Small' },
            { period: 20261220038, number: 6, colors: ['red'], size: 'Big' },
            { period: 20261220037, number: 1, colors: ['green'], size: 'Small' },
        ];
    }

    init() {
        this.renderHistory();
        this.renderBetHistory();
        this.startLoop();
    }

    setMode(seconds, btnEl) {
        if (this.currentBets.length > 0) {
            window.showToast("Finish current round bets before switching timer!", "warning");
            return;
        }
        this.modeSeconds = seconds;
        document.querySelectorAll('.wingo-mode-tab').forEach(b => b.classList.remove('active'));
        if (btnEl) btnEl.classList.add('active');
        this.startLoop();
        window.showToast(`Win Go switched to ${seconds === 30 ? '30s' : (seconds / 60) + ' Min'} mode!`, 'info');
    }

    startLoop() {
        if (this.interval) clearInterval(this.interval);
        this.timer = this.modeSeconds;
        this.updateHeader();

        this.interval = setInterval(() => {
            this.timer--;
            const timerEl = document.getElementById('color-timer');
            if (timerEl) {
                const mins = String(Math.floor(this.timer / 60)).padStart(2, '0');
                const secs = String(this.timer % 60).padStart(2, '0');
                timerEl.textContent = `${mins}:${secs}`;

                if (this.timer <= 5 && this.timer > 0) {
                    window.soundSystem.tick();
                    timerEl.style.color = '#ff4d4f';
                } else {
                    timerEl.style.color = '#00ffcc';
                }
            }

            if (this.timer <= 0) {
                this.resolveRound();
            }
        }, 1000);
    }

    updateHeader() {
        const periodEl = document.getElementById('color-period');
        if (periodEl) periodEl.textContent = this.period;
    }

    placeBet(type, value) {
        if (this.timer <= 5) {
            window.showToast("Betting closed for last 5s! Wait for next round.", "warning");
            return;
        }
        if (window.appState.wallet < this.selectedChip) {
            window.showToast("Insufficient Balance! Recharge chips.", "error");
            return;
        }

        window.appState.deductWallet(this.selectedChip);
        window.soundSystem.chip();

        this.currentBets.push({
            type,
            value,
            amount: this.selectedChip,
            period: this.period
        });

        window.showToast(`Bet ₹${this.selectedChip} placed on ${value.toString().toUpperCase()}!`, 'success');
        this.renderBetHistory();
    }

    resolveRound() {
        const raw = window.fairnessEngine ? window.fairnessEngine.nextFloat('wingo') : Math.random();
        const resultNum = Math.floor(raw * 10);
        let colors = [];
        if (resultNum === 0) colors = ['red', 'violet'];
        else if (resultNum === 5) colors = ['green', 'violet'];
        else if ([1, 3, 7, 9].includes(resultNum)) colors = ['green'];
        else colors = ['red'];

        const size = resultNum >= 5 ? 'Big' : 'Small';

        const roundResult = {
            period: this.period,
            number: resultNum,
            colors: colors,
            size: size
        };

        this.history.unshift(roundResult);
        if (this.history.length > 20) this.history.pop();

        let totalWin = 0;
        let totalBet = 0;
        this.currentBets.forEach(bet => {
            totalBet += bet.amount;
            if (bet.type === 'color') {
                if (bet.value === 'violet' && colors.includes('violet')) {
                    totalWin += bet.amount * 4.5;
                } else if (bet.value === 'green' && colors.includes('green')) {
                    totalWin += resultNum === 5 ? bet.amount * 1.5 : bet.amount * 2;
                } else if (bet.value === 'red' && colors.includes('red')) {
                    totalWin += resultNum === 0 ? bet.amount * 1.5 : bet.amount * 2;
                }
            } else if (bet.type === 'size') {
                if (bet.value === size.toLowerCase()) {
                    totalWin += bet.amount * 2;
                }
            } else if (bet.type === 'number') {
                if (bet.value === resultNum) {
                    totalWin += bet.amount * 9;
                }
            }
        });

        this.showRoundResultModal(roundResult, Math.floor(totalWin));

        if (totalWin > 0) {
            window.appState.addWallet(totalWin);
            window.soundSystem.win();
            if (window.fairnessEngine && totalBet > 0) window.fairnessEngine.recordBet('Win Go', totalBet, totalWin / totalBet, totalWin);
        } else if (this.currentBets.length > 0) {
            window.soundSystem.lose();
            if (window.fairnessEngine && totalBet > 0) window.fairnessEngine.recordBet('Win Go', totalBet, 0, 0);
        }

        this.period++;
        this.currentBets = [];
        this.renderHistory();
        this.renderBetHistory();
        this.startLoop();
    }

    showRoundResultModal(res, win) {
        const modal = document.getElementById('color-result-modal');
        if (!modal) return;
        
        const numEl = document.getElementById('crm-number');
        const colorEl = document.getElementById('crm-colors');
        const winEl = document.getElementById('crm-payout');

        if (numEl) numEl.textContent = res.number;
        if (colorEl) {
            colorEl.innerHTML = res.colors.map(c => `<span class="tag-color tag-${c}">${c.toUpperCase()}</span>`).join(' + ') + ` <span class="tag-color" style="background:#334155;">${res.size.toUpperCase()}</span>`;
        }
        if (winEl) {
            if (win > 0) {
                winEl.innerHTML = `<span style="color:#00ff88; font-weight:bold;">🎉 Congratulations! Won: ₹${win.toLocaleString()}</span>`;
            } else if (this.currentBets.length > 0) {
                winEl.innerHTML = `<span style="color:#ff8a80;">No win this round. Try next period!</span>`;
            } else {
                winEl.innerHTML = `<span style="color:#aaa;">Result: ${res.size} (${res.number})</span>`;
            }
        }

        modal.classList.add('active');
        if (this.modalTimeout) clearTimeout(this.modalTimeout);
        this.modalTimeout = setTimeout(() => modal.classList.remove('active'), 3200);
    }

    renderHistory() {
        const tableBody = document.getElementById('color-history-body');
        if (!tableBody) return;
        tableBody.innerHTML = this.history.slice(0, 10).map(row => {
            const colorBadges = row.colors.map(c => `<span class="color-dot dot-${c}"></span>`).join(' ');
            return `
                <tr>
                    <td>${row.period}</td>
                    <td><strong class="number-badge val-${row.number}">${row.number}</strong></td>
                    <td>${row.size}</td>
                    <td><div class="dot-wrap">${colorBadges}</div></td>
                </tr>
            `;
        }).join('');
    }

    getBadgeClass(bet) {
        if (bet.type === 'color') return `bg-${bet.value}`;
        if (bet.type === 'size') return bet.value === 'big' ? 'bg-big' : 'bg-small';
        const n = parseInt(bet.value);
        if (n === 0 || n === 5) return 'bg-violet';
        return [1, 3, 7, 9].includes(n) ? 'bg-green' : 'bg-red';
    }

    renderBetHistory() {
        const container = document.getElementById('color-mybets-list');
        if (!container) return;
        if (this.currentBets.length === 0) {
            container.innerHTML = `<div class="empty-bet-hint">No bets placed in this round yet.</div>`;
            return;
        }
        container.innerHTML = this.currentBets.map(b => `
            <div class="bet-chip-row">
                <span class="bet-label-badge ${this.getBadgeClass(b)}">${b.type === 'number' ? '#' : ''}${b.value.toString().toUpperCase()}</span>
                <span class="bet-amt">₹${b.amount}</span>
            </div>
        `).join('');
    }

    destroy() {
        if (this.interval) clearInterval(this.interval);
        if (this.modalTimeout) clearTimeout(this.modalTimeout);
        const modal = document.getElementById('color-result-modal');
        if (modal) modal.classList.remove('active');
    }
}

window.ColorPredictionGame = ColorPredictionGame;
