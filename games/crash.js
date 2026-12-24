// Crash screen. The server runs the rounds (server/crash.js); this file draws the curve and sends bets.
class CrashGame extends TableClient {
    constructor() {
        super(0);
        this.path = 'crash';
        this.hintId = 'crash-status';
        this.panels = [0, 1].map(() => ({ queued: false, busy: false }));
        this.recorded = new Set(); // bets already in "My bets"
        this.startedAt = 0;        // on this browser's clock
        this.lastRound = null;
        this.drawFrame = this.drawFrame.bind(this);
    }

    get me() { return null; } // there are no seats
    get running() { return !!this.table && this.table.phase === 'running'; }
    get multiplier() {
        const t = this.table;
        if (!t || t.phase === 'betting' || t.phase === 'closing') return 100;
        return t.phase === 'crashed' ? t.crash : CRASH.multiplierAt(performance.now() - this.startedAt);
    }

    init() {
        super.init();
        this.frame = requestAnimationFrame(this.drawFrame);
    }

    // Both panels may send at the same time, so each one waits only for itself
    send(message) {
        if (!this.connected) return;
        this.panels[message.slot].busy = true;
        this.socket.send(JSON.stringify(message));
        this.renderButtons();
    }

    receive(message) {
        this.panels.forEach(p => { p.busy = false; });
        if (message.type === 'error') {
            // Do not repeat a bet the server refused
            [0, 1].forEach(i => { document.getElementById(`crash-repeat-${i}`).checked = false; });
        }
        super.receive(message);
    }

    showState(before, state) {
        if (state.phase === 'running') this.startedAt = performance.now() - state.elapsed;
        const roundKey = `${state.chain}:${state.round}`;
        const phaseChanged = !before || before.phase !== state.phase || before.round !== state.round;

        state.mine.forEach((bet, slot) => {
            const old = before && before.round === state.round ? before.mine[slot] : null;
            if (bet && bet.cashed && !(old && old.cashed)) {
                window.soundSystem.win();
                window.showToast(`${(bet.cashed / 100).toFixed(2)}x par cash out: ₹${bet.payout.toLocaleString()}`, 'success');
            }
            if (bet && (bet.cashed || state.phase === 'crashed')) this.record(roundKey, slot, bet);
        });
        if (phaseChanged && state.phase === 'crashed' && state.mine.some(b => b && !b.cashed)) window.soundSystem.lose();

        // A new round takes the bets that were waiting for it
        if (state.phase === 'betting' && this.lastRound !== roundKey) {
            this.lastRound = roundKey;
            this.panels.forEach((panel, slot) => {
                if (!state.mine[slot] && (panel.queued || document.getElementById(`crash-repeat-${slot}`).checked)) this.placeBet(slot);
                panel.queued = false;
            });
        }
    }

    record(roundKey, slot, bet) {
        const key = `${roundKey}:${slot}`;
        if (this.recorded.has(key)) return;
        this.recorded.add(key);
        window.fairnessEngine.recordBet('Crash', bet.amount, bet.payout / bet.amount, bet.payout);
    }

    recordHand() { /* single bets are recorded in showState */ }

    // ---------- Panels ----------
    readPanel(slot) {
        const amount = Math.round(Number(document.getElementById(`crash-amount-${slot}`).value)) || CRASH.MIN_BET;
        const auto = Math.round(parseFloat(document.getElementById(`crash-auto-${slot}`).value) * 100);
        return {
            amount: Math.min(CRASH.MAX_BET, Math.max(CRASH.MIN_BET, amount)),
            auto: auto ? Math.min(CRASH.MAX, Math.max(CRASH.MIN_AUTO, auto)) : null
        };
    }

    // Shows the values that will really be used
    fixInputs(slot) {
        const { amount, auto } = this.readPanel(slot);
        document.getElementById(`crash-amount-${slot}`).value = amount;
        document.getElementById(`crash-auto-${slot}`).value = auto ? (auto / 100).toFixed(2) : '';
        this.renderButtons();
    }

    scale(slot, factor) {
        document.getElementById(`crash-amount-${slot}`).value = this.readPanel(slot).amount * factor;
        window.soundSystem.click();
        this.fixInputs(slot);
    }

    async placeBet(slot) {
        this.fixInputs(slot);
        await window.authSystem.flush(); // results of other games first, so the server knows the balance
        if (!this.closed) this.send({ type: 'bet', slot, ...this.readPanel(slot) });
    }

    press(slot) {
        if (!this.loggedIn) {
            switchAuthTab('login');
            openModal('modal-auth');
            return;
        }
        const t = this.table;
        const panel = this.panels[slot];
        if (!t || panel.busy) return;
        const bet = t.mine[slot];
        if (t.phase === 'betting') {
            window.soundSystem.chip();
            if (bet) this.send({ type: 'cancel', slot });
            else this.placeBet(slot);
        } else if (t.phase === 'running' && bet && !bet.cashed) {
            this.send({ type: 'cashout', slot });
        } else {
            window.soundSystem.click();
            panel.queued = !panel.queued;
            this.renderButtons();
        }
    }

    // ---------- Screen ----------
    hintText(secs) {
        const t = this.table;
        if (!t) return 'Round se jud rahe hain...';
        if (t.phase === 'betting') return `Bet lagayein: round ${secs}s mein shuru hoga`;
        if (t.phase === 'closing') return 'Shuru ho raha hai...';
        return t.phase === 'crashed' ? `Crash! Agla round ${secs}s mein` : '';
    }

    render(notice = '') {
        const t = this.table;
        document.getElementById('crash-history').innerHTML = t ? t.history.map(h =>
            `<span class="aviator-badge ${h.result >= 200 ? 'badge-high' : 'badge-low'}">${(h.result / 100).toFixed(2)}x</span>`).join('') : '';
        document.getElementById('crash-bets-title').textContent = `Is round ki bets${t ? ` (${t.betCount})` : ''}`;
        document.getElementById('crash-bets').replaceChildren(...(t ? t.bets : []).map(b => {
            const row = document.createElement('tr');
            const cell = (text, cls = '') => {
                const td = document.createElement('td');
                td.textContent = text;
                td.className = cls;
                row.append(td);
            };
            const lost = t.phase === 'crashed' && !b.cashed;
            cell(b.you ? 'Aap' : b.name);
            cell(`₹${b.amount.toLocaleString()}`);
            cell(b.cashed ? `${(b.cashed / 100).toFixed(2)}x` : lost ? 'Crash' : '–', b.cashed ? 'payout-win' : lost ? 'payout-loss' : '');
            cell(b.cashed ? `₹${b.payout.toLocaleString()}` : lost ? '₹0' : '–');
            return row;
        }));
        super.render(notice);
    }

    renderButtons() {
        const t = this.table;
        [0, 1].forEach(slot => {
            const panel = this.panels[slot];
            const bet = t && t.mine[slot];
            const { amount } = this.readPanel(slot);
            const live = !!bet && !bet.cashed && t.phase === 'running';
            let text;
            let look = '';
            if (!this.loggedIn) text = 'Log in to play';
            else if (live) {
                text = `Cash out ₹${CRASH.payout(bet.amount, this.multiplier).toLocaleString()}`;
                look = 'cash';
            } else if (t && t.phase === 'betting' && bet) {
                text = `₹${bet.amount.toLocaleString()} lagi hai · Cancel`;
                look = 'quiet';
            } else if (t && t.phase === 'betting') text = `Bet ₹${amount.toLocaleString()}`;
            else if (t && bet && t.phase === 'closing') {
                text = `₹${bet.amount.toLocaleString()} lagi hai`;
                look = 'quiet';
            } else if (panel.queued) {
                text = 'Agle round mein lagegi · Cancel';
                look = 'quiet';
            } else text = `Agle round mein bet ₹${amount.toLocaleString()}`;

            const btn = document.getElementById(`crash-action-${slot}`);
            if (btn.textContent !== text) btn.textContent = text;
            btn.className = `btn-promo-action btn-block crash-action ${look}`;
            btn.disabled = this.loggedIn && (!this.connected || panel.busy || (!!bet && t.phase === 'closing'));
            // A placed bet cannot be changed any more
            const locked = !!bet && t.phase !== 'crashed' && !bet.cashed;
            [`crash-amount-${slot}`, `crash-auto-${slot}`].forEach(id => { document.getElementById(id).disabled = locked; });
        });
    }

    drawFrame() {
        if (this.closed) return;
        this.frame = requestAnimationFrame(this.drawFrame);
        const crashed = !!this.table && this.table.phase === 'crashed';
        const el = document.getElementById('crash-multiplier');
        el.textContent = `${(this.multiplier / 100).toFixed(2)}x`;
        el.classList.toggle('crashed', crashed);
        if (this.running && this.table.mine.some(b => b && !b.cashed)) this.renderButtons();
        this.drawCurve(crashed);
    }

    drawCurve(crashed) {
        const canvas = document.getElementById('crash-canvas');
        const ratio = window.devicePixelRatio || 1;
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
            canvas.width = Math.round(w * ratio);
            canvas.height = Math.round(h * ratio);
        }
        const g = canvas.getContext('2d');
        g.setTransform(ratio, 0, 0, ratio, 0, 0);
        g.clearRect(0, 0, w, h);

        const ms = this.running ? performance.now() - this.startedAt : crashed ? CRASH.msUntil(this.table.crash) : 0;
        const value = at => Math.exp(CRASH.GROWTH * at);
        const [left, right, top, bottom] = [44, w - 24, 20, h - 28];
        const spanMs = Math.max(8000, ms);
        const spanValue = Math.max(1, (value(ms) - 1) * 1.15);
        const x = at => left + (right - left) * at / spanMs;
        const y = v => bottom - (bottom - top) * (v - 1) / spanValue;

        g.font = '12px Archivo, sans-serif';
        g.fillStyle = '#9aa0a3';
        g.strokeStyle = '#2b3137';
        g.lineWidth = 1;
        // Grid steps of 1, 2 or 5 times a power of ten
        const step = span => {
            const unit = 10 ** Math.floor(Math.log10(span / 4));
            return [1, 2, 5, 10].map(n => n * unit).find(s => span / s <= 5);
        };
        const rise = step(spanValue);
        for (let v = 1; v <= 1 + spanValue; v += rise) {
            g.beginPath();
            g.moveTo(left, y(v));
            g.lineTo(right, y(v));
            g.stroke();
            g.fillText(`${+v.toFixed(2)}x`, 6, y(v) + 4);
        }
        const seconds = step(spanMs / 1000);
        for (let s = seconds; s <= spanMs / 1000; s += seconds) g.fillText(`${+s.toFixed(1)}s`, x(s * 1000) - 8, h - 8);
        if (ms <= 0) return;

        const color = crashed ? '#ef6a6a' : '#45c486';
        g.beginPath();
        g.moveTo(left, bottom);
        for (let i = 1; i <= 80; i++) g.lineTo(x(ms * i / 80), y(value(ms * i / 80)));
        g.strokeStyle = color;
        g.lineWidth = 4;
        g.lineCap = g.lineJoin = 'round';
        g.stroke();
        g.lineTo(x(ms), bottom);
        g.closePath();
        g.globalAlpha = 0.15;
        g.fillStyle = color;
        g.fill();
        g.globalAlpha = 1;
        g.beginPath();
        g.arc(x(ms), y(value(ms)), 7, 0, Math.PI * 2);
        g.fill();
    }

    // ---------- Provably fair ----------
    openFair() {
        const t = this.table;
        if (!t) {
            window.showToast('Pehle login karke round se judein.', 'info');
            return;
        }
        document.getElementById('cf-commit').textContent = t.commit;
        document.getElementById('cf-rounds').innerHTML = t.history.length === 0 ? '<tr><td colspan="4">Abhi koi round poora nahi hua.</td></tr>'
            : t.history.map((r, i) => `<tr><td>${r.round}</td><td>${(r.result / 100).toFixed(2)}x</td><td class="mono">${r.seed}</td><td>${this.verify(r, i + 1 < t.history.length ? t.history[i + 1].seed : t.historyBase)
                ? '<span class="payout-win">Sahi</span>' : '<span class="payout-loss">Galat</span>'}</td></tr>`).join('');
        openModal('modal-crash-fair');
    }

    // The seed must hash to the seed of the round before, and give the crash point that was shown
    verify(round, seedBefore) {
        const sha256 = text => window.fairnessEngine.sha256(text);
        return sha256(round.seed) === seedBefore && CRASH.resultFromSeed(round.seed, sha256) === round.result;
    }

    // ---------- Closing ----------
    destroy() {
        cancelAnimationFrame(this.frame);
        const t = this.table;
        this.leftRound = t && `${t.chain}:${t.round}`;
        const open = t && t.mine.some(b => b && !b.cashed) && t.phase !== 'crashed';
        if (open) window.showToast(this.running ? 'Aap Crash se bahar aaye, isliye bet cash out ho rahi hai.' : 'Aap Crash se bahar aaye, isliye bet cancel ho rahi hai.', 'info');
        super.destroy();
    }

    finishLeaving(message, playerId) {
        const user = window.authSystem.currentUser;
        if (message.type === 'left' && user && user.playerId === playerId) {
            message.settled.forEach(b => this.record(this.leftRound, b.slot, b));
        }
        super.finishLeaving(message, playerId);
    }
}

window.CrashGame = CrashGame;
