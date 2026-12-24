// What the screens of the step games share (rules: games/stepRules.js, rounds: server/stepGames.js)
class StepGame {
    // A screen defines render(), and may define roundOver(round) and optionInput
    constructor(game, option) {
        this.game = game;
        this.rules = STEP_GAMES[game];
        this.option = option;
        this.betAmount = 100;
        this.round = null; // last round from the server, also after it is over
        this.isBusy = false;
    }

    get isPlaying() { return !!this.round && this.round.open; }
    get steps() { return this.round ? this.round.picks.length : 0; }
    get multiplier() { return this.round ? this.round.multiplier : 100; }
    get prize() { return STEP_GAMES.payout(this.betAmount, this.multiplier); }
    get buttonText() { return window.authSystem.currentUser ? `START (₹${this.betAmount.toLocaleString()})` : 'LOG IN TO PLAY'; }
    x(multiplier) { return `${(multiplier / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}x`; }

    init() {
        this.render();
        if (window.authSystem.currentUser) this.load();
    }

    // Picks up a round that was left open
    async load() {
        const res = await window.authSystem.request(`games/rounds/${this.game}`);
        if (this.closed || !res.ok || !res.round || this.round || this.isBusy) return;
        this.takeOver(res.round);
        this.render();
        window.showToast('Aapka pichhla round yahin se chalu hai.', 'info');
    }

    takeOver(round) {
        this.round = round;
        this.option = round.option;
        this.betAmount = round.amount;
        if (this.optionInput) document.getElementById(this.optionInput).value = round.option;
    }

    setBet(amount) {
        if (this.isPlaying || this.isBusy) {
            if (amount !== this.betAmount) window.showToast('Pehle yeh round poora karein.', 'warning');
            return;
        }
        this.betAmount = amount;
        this.render();
    }

    setOption(option) {
        if (this.isPlaying || this.isBusy || option === this.option) return;
        this.option = option;
        this.round = null;
        this.render();
    }

    // choice: the first step, when it is made together with the bet
    start(choice = null) {
        if (this.isPlaying) return;
        if (!window.authSystem.currentUser) {
            switchAuthTab('login');
            openModal('modal-auth');
            return;
        }
        if (this.isBusy) return;
        window.soundSystem.chip();
        this.round = null;
        return this.send('start', { amount: this.betAmount, option: this.option, choice });
    }

    step(choice = 0) {
        if (this.isPlaying) return this.send('step', { id: this.round.id, steps: this.steps, choice });
    }

    cashOut() {
        if (this.isPlaying && this.steps > 0) return this.send('cash-out', { id: this.round.id });
    }

    async send(action, body) {
        if (this.isBusy) return;
        this.isBusy = true;
        this.render();
        const res = await window.authSystem.placeBet(`games/rounds/${this.game}/${action}`, body);
        if (!res) return; // logged out or changed account meanwhile
        this.isBusy = false;
        if (!res.ok) {
            if (this.closed) return;
            window.showToast(res.msg, 'error');
            this.render();
            return;
        }
        const { round } = res;
        window.authSystem.setServerBalance(res.balance);
        if (!round.open) window.fairnessEngine.recordBet(this.rules.title, round.amount, round.payout / round.amount, round.payout);
        if (this.closed) return;
        if (action === 'start' && round.picks.length > (body.choice === null ? 0 : 1)) window.showToast('Aapka pichhla round abhi chalu hai.', 'info');
        this.takeOver(round);
        this.render();
        if (round.open) {
            if (round.picks.length) window.soundSystem.tick();
            return;
        }
        window.soundSystem[round.lost ? 'lose' : 'win']();
        window.showToast(round.lost ? 'Is baar nahi. Bet gayi.' : `₹${round.payout.toLocaleString()} mile (${this.x(round.multiplier)})`, round.lost ? 'error' : 'success');
        if (this.roundOver) this.roundOver(round);
    }

    openFair() {
        window.seedPanel.open({
            game: this.game, title: this.rules.title, columns: ['Bet', 'Steps', 'Mila'],
            cells: r => [`₹${r.amount.toLocaleString()}`, `${r.picks.length}${r.lost ? ' (haar)' : ''}`, `₹${r.payout.toLocaleString()}`],
            verify: (seeds, r, sha256) => {
                const again = STEP_GAMES.play(this.game, { ...seeds, nonce: r.nonce }, r.option, r.picks, sha256);
                return again.lost === r.lost && again.multiplier === r.multiplier && STEP_GAMES.payout(r.amount, again.multiplier) === r.payout;
            }
        });
    }

    destroy() {
        this.closed = true;
        if (this.isPlaying) window.showToast(`Aapka ${this.rules.title} round save hai. Wapas aakar wahin se khel sakte hain.`, 'info');
    }
}

window.StepGame = StepGame;
