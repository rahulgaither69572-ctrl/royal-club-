// Fortune Gems screen: a 3x3 slot with 5 lines
class FortuneGemsGame extends InstantGame {
    constructor() {
        super('fortune_gems');
        this.betAmount = 50;
        this.grid = [3, 2, 1, 4, 6, 4, 0, 3, 2];
        this.winning = new Set();
    }

    async spin() {
        this.winning.clear();
        const res = await this.play();
        if (!res) return;
        window.soundSystem[res.payout > 0 ? 'win' : 'lose']();
        if (res.payout > 0) window.showToast(`₹${res.payout.toLocaleString()} mile!`, 'success');
    }

    // Columns stop one after another; the symbols before that are only for show
    async show(res) {
        for (let tick = 1; tick <= 16; tick++) {
            await this.wait(75);
            if (this.closed) return;
            this.grid = res.grid.map((symbol, i) => (tick >= 8 + i % 3 * 4 ? symbol : this.rules.draw(Math.random)));
            window.soundSystem.tick();
            this.render();
        }
        this.rules.wins(res.grid).forEach(w => w.line.forEach(i => this.winning.add(i)));
    }

    render() {
        document.getElementById('fg-slot-reels').innerHTML = this.grid.map((symbol, i) =>
            `<div class="slot-reel-cell ${this.winning.has(i) ? 'slot-win-cell' : ''}">${this.rules.symbols[symbol].icon}</div>`).join('');
        const btn = document.getElementById('fg-spin-btn');
        btn.disabled = this.isBusy;
        btn.textContent = this.label('SPIN');
    }
}

window.FortuneGemsGame = FortuneGemsGame;
