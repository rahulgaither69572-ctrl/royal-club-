// Screens of Win Go, TRX Win Go, K3 and 5D. Everyone in a room plays the same round, run by the server
// (server/sideBets.js, prizes in games/lotteryRules.js).
class LotteryGame extends SideBetClient {
    // A screen defines showResult(result), historyCells(round) and may define sideText(side) and announce(state)
    constructor(room, title, id) {
        super(LOTTERIES.rooms[room], title);
        this.id = id; // prefix of the element ids
        this.hintId = `${id}-timer`;
    }

    showState(before, state) {
        const isNew = state.phase === 'result' && before && before.phase !== 'result';
        const latest = state.result || (state.history[0] && state.history[0].result);
        if (latest && (isNew || !before)) this.showResult(latest, isNew);
        if (!isNew || !state.mine) return;
        this.recordRound(state);
        window.soundSystem[state.mine.payout > 0 ? 'win' : 'lose']();
        this.announce(state);
    }

    announce({ mine, result }) {
        const won = mine.payout > 0;
        window.showToast(`${this.resultText(result)}. ${won ? `Aapko ₹${mine.payout.toLocaleString()} mile!` : 'Is baar nahi.'}`, won ? 'success' : 'info');
    }

    sideText(side) { return side.toUpperCase(); }
    sideClass() { return 'bg-violet'; }

    // Only the countdown; messages are shown above the bets
    renderClock() {
        const el = document.getElementById(this.hintId);
        if (!el || this.closed) return;
        const t = this.table;
        const secs = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000));
        const betting = !!t && t.phase === 'betting';
        const text = betting ? `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}` : t ? 'Result' : '--:--';
        if (el.textContent === text) return;
        el.textContent = text;
        el.classList.toggle('ending', betting && secs <= 5);
        if (betting && secs <= 5 && secs > 0) window.soundSystem.tick();
    }

    render(notice = '') {
        const t = this.table;
        document.getElementById(`${this.id}-period`).textContent = t ? t.round : '–';
        document.getElementById(`${this.id}-history-body`).innerHTML = (t ? t.history : []).slice(0, 10)
            .map(r => `<tr><td>${r.round}</td>${this.historyCells(r.result).map(c => `<td>${c}</td>`).join('')}</tr>`).join('');

        const list = document.getElementById(`${this.id}-mybets-list`);
        const stakes = Object.entries(t && t.mine ? t.mine.stakes : {});
        if (stakes.length) {
            list.innerHTML = stakes.map(([side, amount]) => `<div class="bet-chip-row">
                <span class="bet-label-badge ${this.sideClass(side)}">${this.sideText(side)}</span><span class="bet-amt">₹${amount.toLocaleString()}</span></div>`).join('')
                + (t.phase === 'betting' ? `<button class="btn-guest-link" onclick="window.appState.activeGame.clearBets()">Bets hatayein</button>` : '');
        } else {
            list.innerHTML = '<div class="empty-bet-hint"></div>';
            list.firstChild.textContent = notice || (!this.loggedIn ? 'Khelne ke liye login karein.' : !t ? 'Round se jud rahe hain...'
                : t.phase === 'betting' ? `Is round mein aapki koi bet nahi hai. ${t.players} player khel rahe hain.` : 'Agle round mein bet lagayein.');
        }
        super.render(notice);
    }

    renderButtons() { /* the bet buttons are always there; placeBet says why a bet is not possible */ }
}

// ---------- Numbers with colours ----------
class NumberLottery extends LotteryGame {
    size(number) { return number >= 5 ? 'Big' : 'Small'; }
    resultText({ number }) { return `${number} (${this.size(number)})`; }
    dots(number) { return `<div class="dot-wrap">${LOTTERIES.colors(number).map(c => `<span class="color-dot dot-${c}"></span>`).join(' ')}</div>`; }
    showResult() { /* the table of results shows it */ }

    sideText(side) { return /^\d$/.test(side) ? `#${side}` : side.toUpperCase(); }
    sideClass(side) {
        if (!/^\d$/.test(side)) return `bg-${side}`;
        return `bg-${LOTTERIES.colors(Number(side)).at(-1)}`;
    }
}

class ColorPredictionGame extends NumberLottery {
    constructor(seconds = 30) {
        super(`color_${seconds}`, 'Win Go', 'color');
        this.seconds = seconds;
    }

    // Every timer is a room of its own on the server
    setMode(seconds, tab) {
        if (seconds === this.seconds) return;
        if (this.waiting || (this.table && this.table.mine && this.table.phase !== 'result')) {
            window.showToast('Pehle yeh round poora karein ya bets hatayein.', 'warning');
            return;
        }
        this.disconnect();
        const next = new ColorPredictionGame(seconds);
        next.betAmount = this.betAmount;
        window.colorGame = window.appState.activeGame = next;
        document.querySelectorAll('.wingo-mode-tab').forEach(b => b.classList.toggle('active', b === tab));
        window.soundSystem.click();
        next.init();
    }

    historyCells({ number }) {
        return [`<strong class="number-badge val-${number}">${number}</strong>`, this.size(number), this.dots(number)];
    }

    announce({ mine, result: { number } }) {
        document.getElementById('crm-number').textContent = number;
        document.getElementById('crm-colors').innerHTML = `${LOTTERIES.colors(number).map(c => `<span class="tag-color tag-${c}">${c.toUpperCase()}</span>`).join(' + ')}
            <span class="tag-color tag-size">${this.size(number).toUpperCase()}</span>`;
        const text = document.getElementById('crm-payout');
        text.textContent = mine.payout > 0 ? `Aapko ₹${mine.payout.toLocaleString()} mile!` : 'Is baar nahi.';
        text.className = mine.payout > 0 ? 'payout-win' : 'payout-loss';
        const modal = document.getElementById('color-result-modal');
        modal.classList.add('active');
        this.modalTimer = setTimeout(() => modal.classList.remove('active'), 3200);
    }

    hideModal() {
        clearTimeout(this.modalTimer);
        document.getElementById('color-result-modal').classList.remove('active');
    }

    disconnect() {
        this.hideModal();
        super.disconnect();
    }

    destroy() {
        this.hideModal();
        super.destroy();
    }
}

class TrxWinGoGame extends NumberLottery {
    constructor() { super('trx', 'TRX Win Go', 'trx'); }

    // Marks the digit that decides the round
    hashTail({ hash }) {
        const at = hash.search(/\d(?=\D*$)/);
        return `...${hash.slice(-10, at)}<strong class="trx-digit">${hash[at]}</strong>${hash.slice(at + 1)}`;
    }

    showResult(result) { document.getElementById('trx-last-hash').innerHTML = `Hash ${this.hashTail(result)}`; }
    historyCells(result) {
        return [`<span class="mono">${this.hashTail(result)}</span>`, `<strong>${result.number}</strong> (${this.size(result.number)})`, this.dots(result.number)];
    }
}

// ---------- Three dice ----------
class K3LotreGame extends LotteryGame {
    constructor() { super('k3', 'K3 Lotre', 'k3'); }

    kind(sum) { return `${sum >= 11 ? 'Big' : 'Small'} / ${sum % 2 ? 'Odd' : 'Even'}`; }
    resultText({ dice }) { return `${dice.join('-')} (sum ${LOTTERIES.total(dice)})`; }
    sideText(side) { return side === 'triple' ? 'ANY TRIPLE' : side.toUpperCase().replace('SUM', 'SUM '); }

    showResult({ dice }, isNew) {
        dice.forEach((value, i) => {
            const el = document.getElementById(`k3-die-${i + 1}`);
            el.textContent = '⚀⚁⚂⚃⚄⚅'[value - 1];
            if (isNew) window.replayAnimation(el, 'result-pop');
        });
        const sum = LOTTERIES.total(dice);
        document.getElementById('k3-last-sum').textContent = `Sum: ${sum} (${this.kind(sum)})`;
    }

    historyCells({ dice }) {
        const sum = LOTTERIES.total(dice);
        return [`<strong>${sum}</strong>`, this.kind(sum), dice.join(' - ')];
    }
}

// ---------- Five digits ----------
class FiveDLotreGame extends LotteryGame {
    constructor() {
        super('5d', '5D Lotre', 'fived');
        this.place = 'A';
    }

    setPosition(place, tab) {
        this.place = place;
        document.querySelectorAll('.fived-pos-tab').forEach(b => b.classList.toggle('active', b === tab));
        document.getElementById('fived-active-pos-label').textContent = place === 'SUM' ? 'Total sum (0–45, Big from 23)' : `Position ${place} (0–9)`;
    }

    // Bets on the chosen position
    bet(what) {
        if (!this.rules.isSide(`${this.place}:${what}`)) {
            window.showToast('Number par bet sirf A se E tak lagti hai.', 'warning');
            return;
        }
        this.placeBet(`${this.place}:${what}`);
    }

    resultText({ digits }) { return `${digits.join(' ')} (sum ${LOTTERIES.total(digits)})`; }
    sideText(side) { return `[${side.split(':')[0]}] ${side.split(':')[1].toUpperCase()}`; }
    sideClass() { return 'bg-green'; }

    showResult({ digits }, isNew) {
        [...'ABCDE'].forEach((place, i) => {
            const ball = document.getElementById(`fived-ball-${place}`);
            ball.textContent = digits[i];
            if (isNew) window.replayAnimation(ball, 'result-pop');
        });
        document.getElementById('fived-ball-sum').textContent = LOTTERIES.total(digits);
    }

    historyCells({ digits }) { return [`<strong class="fived-result">${digits.join(' ')}</strong>`, LOTTERIES.total(digits)]; }
}

Object.assign(window, { ColorPredictionGame, TrxWinGoGame, K3LotreGame, FiveDLotreGame });
