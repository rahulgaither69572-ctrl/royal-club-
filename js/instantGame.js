// What the screens of the one-step games share (rules: games/instantRules.js, played in server/app.js)
class InstantGame {
    // A screen defines render() and async show(result), which plays the animation
    constructor(game) {
        this.game = game;
        this.rules = INSTANT_GAMES[game];
        this.betAmount = 100;
        this.isBusy = false;
        this.pendingBalance = null; // shown together with the result
    }

    init() { this.render(); }

    setBet(amount) {
        if (this.isBusy) {
            if (amount !== this.betAmount) window.showToast('Pehle yeh round poora hone dein.', 'warning');
            return;
        }
        this.betAmount = amount;
        this.render();
    }

    label(text) { return window.authSystem.currentUser ? `${text} (₹${this.betAmount.toLocaleString()})` : 'LOG IN TO PLAY'; }

    checkLogin() {
        if (window.authSystem.currentUser) return true;
        switchAuthTab('login');
        openModal('modal-auth');
        return false;
    }

    // Returns the result once it has been shown, or null
    async play(bet = { amount: this.betAmount }) {
        if (this.isBusy || !this.checkLogin()) return null;
        this.isBusy = true;
        this.render();
        window.soundSystem.chip();
        const res = await window.authSystem.placeBet(`games/play/${this.game}`, bet);
        if (!res) return null; // logged out or changed account meanwhile
        if (!res.ok) {
            this.isBusy = false;
            if (this.closed) return null;
            window.showToast(res.msg, 'error');
            this.render();
            return null;
        }
        window.fairnessEngine.recordBet(this.rules.title, res.amount, res.payout / res.amount, res.payout);
        this.pendingBalance = res.balance;
        if (!this.closed) await this.show(res);
        if (this.closed) {
            this.showBalance();
            return null;
        }
        this.showBalance();
        this.isBusy = false;
        this.render();
        return res;
    }

    wait(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

    showBalance() {
        if (this.pendingBalance !== null) window.authSystem.setServerBalance(this.pendingBalance);
        this.pendingBalance = null;
    }

    openFair() {
        window.seedPanel.open({
            game: this.game, title: this.rules.title, columns: ['Bet', 'Mila'],
            cells: r => [`₹${r.amount.toLocaleString()}`, `₹${r.payout.toLocaleString()}`],
            verify: (seeds, r, sha256) => {
                const again = INSTANT_GAMES.play(this.game, { ...seeds, nonce: r.nonce }, r, sha256);
                return Object.keys(again).every(key => JSON.stringify(again[key]) === JSON.stringify(r[key]));
            }
        });
    }

    destroy() {
        this.closed = true;
        this.showBalance();
    }
}

window.InstantGame = InstantGame;
