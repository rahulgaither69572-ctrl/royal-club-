// Andar Bahar screen. The joker comes from the server before the bet, the rest of the deal after it.
class AndarBaharGame extends InstantGame {
    constructor() {
        super('andar_bahar');
        this.betAmount = 50; // the chip added by one press
        this.joker = null;
        this.bets = { andar: 0, bahar: 0 };
        this.dealt = [];     // cards on the table so far
        this.over = false;   // the last round is still on the table
        this.status = '';
        this.history = [];
    }

    setBet(amount) { this.betAmount = amount; }

    init() {
        super.init();
        this.newRound();
    }

    // Bets that were already placed stay when only the joker is new
    async newRound(keepBets = false) {
        this.over = false;
        this.dealt = [];
        this.joker = null;
        if (!keepBets) this.bets = { andar: 0, bahar: 0 };
        this.status = window.authSystem.currentUser ? 'Joker aa raha hai...' : 'Khelne ke liye login karein.';
        this.render();
        if (!window.authSystem.currentUser) return;
        const res = await window.authSystem.request('games/andar-bahar');
        if (this.closed) return;
        if (res.ok) {
            this.joker = res.joker;
            this.status = `Joker ${this.name(this.joker)}. Pehla card ${this.rules.firstSide(this.joker).toUpperCase()} par. Bet lagayein!`;
        } else this.status = 'Joker nahi mila. "Naya round" dabayein.';
        this.render();
    }

    placeBet(side) {
        if (!this.checkLogin() || this.isBusy) return;
        if (this.over || this.joker === null) {
            window.showToast('Pehle "Naya round" dabakar joker dekhein.', 'warning');
            return;
        }
        const total = this.bets.andar + this.bets.bahar + this.betAmount;
        if (total > STEP_GAMES.MAX_BET) window.showToast(`Ek round mein kul ₹${STEP_GAMES.MAX_BET.toLocaleString()} tak laga sakte hain.`, 'warning');
        else if (total > window.appState.wallet) window.showToast('Itne chips nahi hain.', 'error');
        else {
            this.bets[side] += this.betAmount;
            window.soundSystem.chip();
            this.render();
        }
    }

    clearBets() {
        if (this.isBusy || this.over) return;
        this.bets = { andar: 0, bahar: 0 };
        this.render();
    }

    async deal() {
        if (!this.checkLogin() || this.isBusy) return;
        if (this.over || this.joker === null) return this.newRound();
        if (this.bets.andar + this.bets.bahar === 0) {
            window.showToast('Pehle Andar ya Bahar par bet lagayein.', 'warning');
            return;
        }
        const res = await this.play({ ...this.bets, joker: this.joker });
        // The joker changes when another game was played or the seeds were changed meanwhile
        if (!res && !this.closed && !this.isBusy) this.newRound(true);
    }

    async show(res) {
        this.status = 'Cards bant rahe hain...';
        for (const card of res.cards) {
            await this.wait(320);
            if (this.closed) return;
            this.dealt.push(card);
            window.soundSystem.cardFlip();
            this.render();
        }
        this.over = true;
        this.history.push(res.winner);
        if (this.history.length > 15) this.history.shift();
        const won = res.payout > 0;
        this.status = `${res.winner.toUpperCase()} jeeta! ${won ? `Aapko ₹${res.payout.toLocaleString()} mile.` : 'Is baar nahi.'}`;
        window.soundSystem[won ? 'win' : 'lose']();
    }

    name(card) { return `${'A 2 3 4 5 6 7 8 9 10 J Q K'.split(' ')[card % 13]}${'♠♥♣♦'[Math.floor(card / 13)]}`; }
    color(card) { return Math.floor(card / 13) % 2 ? 'card-red' : 'card-black'; }

    render() {
        const { joker } = this;
        const jokerEl = document.getElementById('ab-joker-card');
        jokerEl.className = `game-card-view ${joker === null ? 'card-back' : `card-front ${this.color(joker)}`}`;
        const corner = joker === null ? '' : `<span>${this.name(joker).slice(0, -1)}</span><span>${this.name(joker).slice(-1)}</span>`;
        jokerEl.innerHTML = joker === null ? '<div class="card-pattern">?</div>'
            : `<div class="card-corner top-left">${corner}</div><div class="card-center">${this.name(joker).slice(-1)}</div><div class="card-corner bottom-right">${corner}</div>`;

        const first = joker === null ? 'andar' : this.rules.firstSide(joker);
        ['andar', 'bahar'].forEach(side => {
            const pile = document.getElementById(`ab-${side}-cards`);
            pile.innerHTML = this.dealt.map((card, i) => {
                if ((i % 2 === 0) !== (side === first)) return '';
                const name = this.name(card);
                return `<div class="mini-card ${this.color(card)} ${card % 13 === joker % 13 ? 'match-glow' : ''} ${i === this.dealt.length - 1 && !this.over ? 'dealing-anim' : ''}">
                    <span class="mini-val">${name.slice(0, -1)}</span><span class="mini-suit">${name.slice(-1)}</span></div>`;
            }).join('');
            pile.scrollLeft = pile.scrollWidth;
            document.getElementById(`ab-title-${side}`).textContent = joker === null ? side.toUpperCase() : `${side.toUpperCase()} (${(this.rules.multiplier(side, joker) / 100).toFixed(2)}x)`;
            document.getElementById(`ab-mybet-${side}`).textContent = `₹${this.bets[side].toLocaleString()}`;
        });
        document.getElementById('ab-status-text').textContent = this.status;
        const btn = document.getElementById('ab-deal-btn');
        btn.disabled = this.isBusy;
        btn.textContent = !window.authSystem.currentUser ? 'Log in' : this.isBusy ? 'Bant rahe hain...' : this.over || joker === null ? 'Naya round' : 'Deal Cards';
        const trend = document.getElementById('ab-history');
        trend.innerHTML = this.history.map(side => `<span class="hist-badge badge-${side}">${side[0].toUpperCase()}</span>`).join('');
        trend.scrollLeft = trend.scrollWidth;
    }
}

window.AndarBaharGame = AndarBaharGame;
