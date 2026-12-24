// Coin Flip screen. The server flips the coin and moves the chips (server/coinFlip.js).
class CoinFlipGame {
    constructor() {
        this.betAmount = 100;
        this.side = 'heads';
        this.isFlipping = false;
        this.angle = 0;
        this.history = [];
        this.pendingBalance = null; // shown once the coin has landed
    }

    init() {
        this.render();
        this.renderHistory();
    }

    setBet(amount) {
        if (this.isFlipping) return;
        this.betAmount = amount;
        this.render();
    }

    choose(side) {
        if (this.isFlipping) return;
        this.side = side;
        window.soundSystem.click();
        this.render();
    }

    async flip() {
        if (this.isFlipping) return;
        const auth = window.authSystem;
        if (!auth.currentUser) {
            switchAuthTab('login');
            openModal('modal-auth');
            return;
        }
        this.isFlipping = true;
        this.render();
        this.setResult('Sikka hawa mein hai...');
        window.soundSystem.chip();

        const res = await auth.placeBet('games/coin-flip', { side: this.side, amount: this.betAmount });
        if (!res) return; // logged out or changed account meanwhile
        if (!res.ok) {
            this.isFlipping = false;
            if (this.closed) return;
            this.setResult('');
            window.showToast(res.msg, 'error');
            this.render();
            return;
        }

        window.fairnessEngine.recordBet('Coin Flip', res.amount, res.payout / res.amount, res.payout);
        this.pendingBalance = res.balance;
        if (this.closed) return this.showBalance();
        await this.spinTo(res.result);
        if (this.closed) return; // destroy() has shown the balance
        this.showBalance();
        const won = res.payout > 0;
        this.history.unshift({ result: res.result, won });
        this.history.length = Math.min(this.history.length, 10);
        const name = res.result === 'heads' ? 'Heads' : 'Tails';
        this.setResult(won ? `${name}! Aapko ₹${res.payout.toLocaleString()} mile.` : `${name} aaya. Is baar nahi.`, won ? 'won' : 'lost');
        window.soundSystem[won ? 'win' : 'lose']();
        this.isFlipping = false;
        this.render();
        this.renderHistory();
    }

    // Turns the coin at least five times and stops on the given side
    async spinTo(result) {
        const coin = document.getElementById('coin-flip-coin');
        const target = result === 'heads' ? 0 : 180;
        this.angle += 1800 + (target - this.angle % 360 + 360) % 360;
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        coin.style.transition = calm ? 'none' : '';
        coin.style.transform = `rotateY(${this.angle}deg)`;
        await new Promise(resolve => setTimeout(resolve, calm ? 100 : 1700));
    }

    showBalance() {
        if (this.pendingBalance !== null) window.authSystem.setServerBalance(this.pendingBalance);
        this.pendingBalance = null;
    }

    setResult(text, cls = '') {
        const el = document.getElementById('coin-flip-result');
        el.textContent = text;
        el.className = `coin-flip-result ${cls}`;
    }

    render() {
        ['heads', 'tails'].forEach(side => {
            const btn = document.getElementById(`coin-pick-${side}`);
            btn.classList.toggle('active', this.side === side);
            btn.setAttribute('aria-pressed', this.side === side);
            btn.disabled = this.isFlipping;
        });
        const btn = document.getElementById('coin-flip-btn');
        btn.disabled = this.isFlipping;
        btn.textContent = window.authSystem.currentUser
            ? `Flip (₹${this.betAmount.toLocaleString()} on ${this.side === 'heads' ? 'Heads' : 'Tails'})` : 'Log in to play';
    }

    renderHistory() {
        document.getElementById('coin-flip-history').innerHTML = this.history.map(h =>
            `<span class="aviator-badge ${h.won ? 'badge-high' : 'badge-low'}" title="${h.won ? 'Won' : 'Lost'}">${h.result === 'heads' ? 'H' : 'T'}</span>`).join('');
    }

    destroy() {
        this.closed = true;
        this.showBalance();
        const coin = document.getElementById('coin-flip-coin');
        coin.style.transition = 'none';
        coin.style.transform = '';
        this.setResult('');
    }
}

window.CoinFlipGame = CoinFlipGame;
