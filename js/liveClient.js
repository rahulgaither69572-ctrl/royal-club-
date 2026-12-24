// What the screens of the live rounds share (server/liveRounds.js): a connection without seats, and checking past rounds
class LiveClient extends TableClient {
    // A screen defines what TableClient asks for, and resultText(result)
    constructor(rules, title) {
        super(0);
        this.rules = rules;
        this.title = title;
        this.path = rules.GAME;
    }

    get me() { return null; } // there are no seats
    recordHand() { /* bets are recorded one by one */ }

    receive(message) {
        // The answer to a round left just before this screen was opened
        if (message.type !== 'left') super.receive(message);
    }

    openFair() {
        const t = this.table;
        if (!t) {
            window.showToast('Pehle login karke round se judein.', 'info');
            return;
        }
        document.getElementById('cf-title').textContent = `${this.title}: provably fair`;
        document.getElementById('cf-commit').textContent = t.commit;
        document.getElementById('cf-rounds').innerHTML = t.history.length === 0 ? '<tr><td colspan="4">Abhi koi round poora nahi hua.</td></tr>'
            : t.history.map((r, i) => `<tr><td>${r.round}</td><td>${this.resultText(r.result)}</td><td class="mono">${r.seed}</td><td>${this.verify(r, i + 1 < t.history.length ? t.history[i + 1].seed : t.historyBase)
                ? '<span class="payout-win">Sahi</span>' : '<span class="payout-loss">Galat</span>'}</td></tr>`).join('');
        openModal('modal-crash-fair');
    }

    // The seed must hash to the seed of the round before, and give the result that was shown
    verify(round, seedBefore) {
        const sha256 = text => window.fairnessEngine.sha256(text);
        return sha256(round.seed) === seedBefore && JSON.stringify(this.rules.resultFromSeed(round.seed, sha256)) === JSON.stringify(round.result);
    }
}

window.LiveClient = LiveClient;

// Live rounds in which chips are put on sides (server/sideBets.js)
class SideBetClient extends LiveClient {
    constructor(rules, title) {
        super(rules, title);
        this.path = rules.ROOM || rules.GAME;
        this.betAmount = 50; // the chip added by one press
    }

    setBet(amount) { this.betAmount = amount; }

    async placeBet(side) {
        if (!this.loggedIn) {
            switchAuthTab('login');
            openModal('modal-auth');
            return;
        }
        if (!this.table) return;
        if (this.table.phase !== 'betting') {
            window.showToast('Is round ki bets band hain. Agle round ka intezaar karein.', 'warning');
            return;
        }
        window.soundSystem.chip();
        await window.authSystem.flush(); // results of other games first, so the server knows the balance
        if (!this.closed) this.send({ type: 'bet', side: String(side), amount: this.betAmount });
    }

    clearBets() {
        if (this.table && this.table.mine && this.table.phase === 'betting') this.send({ type: 'clear' });
    }

    recordRound({ mine }) {
        if (mine) window.fairnessEngine.recordBet(this.title, mine.amount, mine.payout / mine.amount, mine.payout);
    }

    destroy() {
        if (this.table && this.table.mine && this.table.phase === 'betting') window.showToast('Aap bahar aaye, isliye bet wapas ho rahi hai.', 'info');
        super.destroy();
    }
}

window.SideBetClient = SideBetClient;
