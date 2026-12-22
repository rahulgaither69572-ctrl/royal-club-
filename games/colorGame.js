// Royal Win Go (Red Green Violet + Big/Small + 30s/1m/3m/5m Timer Modes)
class ColorPredictionGame {
    constructor() {
        this.modeSeconds = 30; // 30, 60, 180, 300
        this.timer = 30;
        this.period = window.makePeriod(30);
        this.selectedChip = 50;
        this.currentBets = [];
        this.interval = null;
        this.modalTimeout = null;
        this.history = Array.from({ length: 8 }, () => {
            const number = Math.floor(Math.random() * 10);
            const colors = number === 0 ? ['red', 'violet'] : (number === 5 ? ['green', 'violet'] : [number % 2 ? 'green' : 'red']);
            return { number, colors, size: number >= 5 ? 'Big' : 'Small' };
        });
    }

    init() {
        this.history.forEach((row, i) => { row.period = this.period - 1 - i; });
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
        this.period = window.makePeriod(seconds);
        this.history.forEach((row, i) => { row.period = this.period - 1 - i; });
        this.renderHistory();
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
                timerEl.textContent = this.formatTimer();

                if (this.timer <= 5 && this.timer > 0) {
                    window.soundSystem.tick();
                    timerEl.style.color = '#ef6a6a';
                } else {
                    timerEl.style.color = '#f2f0ea';
                }
            }

            if (this.timer <= 0) {
                this.resolveRound();
            }
        }, 1000);
    }

    formatTimer() {
        return `${String(Math.floor(this.timer / 60)).padStart(2, '0')}:${String(this.timer % 60).padStart(2, '0')}`;
    }

    updateHeader() {
        const timerEl = document.getElementById('color-timer');
        if (timerEl) {
            timerEl.textContent = this.formatTimer();
            timerEl.style.color = '';
        }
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

        // Only interrupt players who had a bet on this round
        if (this.currentBets.length > 0) this.showRoundResultModal(roundResult, Math.floor(totalWin));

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
                winEl.innerHTML = `<span style="color:#45c486; font-weight:bold;">Congratulations! Won: ₹${win.toLocaleString()}</span>`;
            } else if (this.currentBets.length > 0) {
                winEl.innerHTML = `<span style="color:#ef6a6a;">No win this round. Try next period!</span>`;
            } else {
                winEl.innerHTML = `<span style="color:#9aa0a3;">Result: ${res.size} (${res.number})</span>`;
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
        const stake = this.currentBets.reduce((s, b) => s + b.amount, 0);
        if (stake > 0) {
            this.currentBets = [];
            window.appState.refundWallet(stake);
        }
        if (this.modalTimeout) clearTimeout(this.modalTimeout);
        const modal = document.getElementById('color-result-modal');
        if (modal) modal.classList.remove('active');
    }
}

window.ColorPredictionGame = ColorPredictionGame;
