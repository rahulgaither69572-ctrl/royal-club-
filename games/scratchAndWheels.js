// Scratch & Win and Wheel Out screens
class ScratchGame extends InstantGame {
    constructor() {
        super('scratch');
        this.tiles = null; // prizes of the bought ticket
        this.open = [];
    }

    async buyTicket() {
        if (this.isBusy) return;
        this.tiles = null;
        this.open = [];
        const res = await this.play();
        if (!res) return;
        window.soundSystem[res.payout > 0 ? 'win' : 'lose']();
        window.showToast(res.payout > 0 ? `3 match! ₹${res.payout.toLocaleString()} mile!` : 'Is baar 3 match nahi hue.', res.payout > 0 ? 'success' : 'info');
    }

    // The ticket is already settled on the server; the player only uncovers it
    show(res) {
        this.tiles = res.tiles;
        this.render();
        return new Promise(resolve => { this.finish = resolve; });
    }

    scratchTile(i) {
        if (!this.isBusy || !this.tiles) {
            window.showToast('Pehle ticket kharidein.', 'info');
            return;
        }
        if (this.open.includes(i)) return;
        this.open.push(i);
        window.soundSystem.cardFlip();
        this.render();
        if (this.open.length === 9) this.finish();
    }

    scratchAll() {
        if (!this.isBusy || !this.tiles) return;
        this.open = this.tiles.map((_, i) => i);
        window.soundSystem.cardFlip();
        this.render();
        this.finish();
    }

    render() {
        const won = this.open.length === 9 ? this.rules.winner(this.tiles) : null;
        document.getElementById('scratch-ticket-grid').innerHTML = Array.from({ length: 9 }, (_, i) => {
            const open = this.open.includes(i);
            const prize = open && this.rules.prizes[this.tiles[i]].multiplier / 100 * this.betAmount;
            return `<button class="scratch-cell ${open ? 'scratched' : ''} ${open && this.tiles[i] === won ? 'scratch-win-cell' : ''}" onclick="window.scratchGame.scratchTile(${i})">${open
                ? `<span class="scratch-prize">₹${prize.toLocaleString()}</span>` : 'Scratch'}</button>`;
        }).join('');
        const buy = document.getElementById('scratch-buy-btn');
        buy.disabled = this.isBusy;
        buy.textContent = this.label('BUY TICKET');
        document.getElementById('scratch-all-btn').disabled = !this.isBusy || !this.tiles;
    }
}

class WheelOutGame extends InstantGame {
    constructor() {
        super('wheelout');
        this.rotation = 0;
    }

    init() {
        const colors = ['#262c31', '#31507a', '#3b434a', '#2f7a5f', '#4d5a8c', '#c98a3a', '#2b3137', '#9c4353', '#6b4a7d', '#dcb15c'];
        window.renderLabeledWheelSVG('wheelout-disc', this.rules.slices.map((s, i) => (
            { label: `${s.multiplier / 100}x`, color: colors[i], textColor: [5, 9].includes(i) ? '#000' : undefined })));
        const wheel = document.getElementById('wheelout-disc');
        wheel.style.transition = 'none';
        wheel.style.transform = 'rotate(0deg)';
        this.setResult('Bet chunein aur wheel ghumayein.');
        this.render();
    }

    setResult(text, cls = '') {
        const el = document.getElementById('wheelout-result');
        el.textContent = text;
        el.className = cls;
    }

    async spin() {
        const res = await this.play();
        if (!res) return;
        const profit = res.payout > res.amount;
        const slice = `${this.rules.slices[res.slice].multiplier / 100}x`;
        const text = res.payout > 0 ? `${slice}: ₹${res.payout.toLocaleString()} ${profit ? 'mile!' : 'wapas aaye.'}` : '0x: is baar nahi.';
        this.setResult(text, profit ? 'payout-win' : 'payout-loss');
        window.soundSystem[profit ? 'win' : 'lose']();
    }

    // Turns the middle of the slice (or a little beside it) under the pointer at the top
    async show(res) {
        this.setResult('Wheel ghoom raha hai...');
        const angle = 360 / this.rules.slices.length;
        const target = 360 - (res.slice + 0.5) * angle + (Math.random() - 0.5) * angle * 0.4;
        this.rotation += 2160 + ((target - this.rotation) % 360 + 360) % 360;
        const wheel = document.getElementById('wheelout-disc');
        wheel.style.transition = 'transform 4s cubic-bezier(0.12, 0.9, 0.22, 1)';
        wheel.style.transform = `rotate(${this.rotation}deg)`;
        await this.wait(4150);
    }

    render() {
        const btn = document.getElementById('wheelout-spin-btn');
        btn.disabled = this.isBusy;
        btn.textContent = this.label('SPIN WHEEL');
    }
}

window.ScratchGame = ScratchGame;
window.WheelOutGame = WheelOutGame;
