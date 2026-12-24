// Gem Temple screen. The server plays each spin (server/app.js, games/gemTempleRules.js); this file shows it.
class GemTempleGame {
    constructor() {
        this.betAmount = 100;
        this.extra = false;
        this.fast = false;
        this.autoLeft = 0;
        this.isSpinning = false;
        this.pendingBalance = null; // shown once the reels have stopped
        this.wheelAngle = 0;
        this.animations = [];
    }

    init() {
        this.renderWheel();
        this.renderPaytable();
        this.setReels(['ruby', 'k', 'sapphire', 'wild', 'wild', 'wild', 'q', 'emerald', 'a'], 3);
        this.message('Spin dabayein. 5 lines: 3 rows aur 2 diagonals.');
        this.render();
    }

    setBet(amount) {
        if (this.isSpinning) return;
        this.betAmount = amount;
        this.render();
    }

    toggle(option) {
        if (option === 'extra' && this.isSpinning) return;
        this[option] = !this[option];
        window.soundSystem.click();
        this.render();
    }

    toggleAuto() {
        this.autoLeft = this.autoLeft ? 0 : 10;
        window.soundSystem.click();
        this.render();
        if (this.autoLeft && !this.isSpinning) this.spin();
    }

    async spin() {
        if (this.isSpinning) return;
        const auth = window.authSystem;
        if (!auth.currentUser) {
            this.autoLeft = 0;
            this.render();
            switchAuthTab('login');
            openModal('modal-auth');
            return;
        }
        this.isSpinning = true;
        if (this.autoLeft) this.autoLeft--;
        this.clearWins();
        this.message(this.autoLeft ? `Auto spin: ${this.autoLeft} baaki` : 'Good luck!');
        this.render();
        window.soundSystem.chip();

        const res = await auth.placeBet('games/gem-temple', { amount: this.betAmount, extra: this.extra });
        if (!res) return; // logged out or changed account meanwhile
        if (!res.ok) {
            this.isSpinning = false;
            this.autoLeft = 0;
            if (this.closed) return;
            this.message('');
            window.showToast(res.msg, 'error');
            this.render();
            return;
        }
        window.fairnessEngine.recordBet('Gem Temple', res.cost, res.payout / res.cost, res.payout);
        this.pendingBalance = res.balance;
        if (this.closed) return this.showBalance();

        await this.turnReels(res.grid, res.special);
        if (this.closed) return; // destroy() has shown the balance
        const wins = GEM_TEMPLE.wins(res.grid);
        const factor = res.special === 'wheel' ? 1 : res.special;
        if (wins.length) this.showWins(wins);
        if (wins.length || res.wheel) document.getElementById('gt-special').classList.add('lit');
        if (res.wheel) {
            this.message('Lucky wheel!');
            await this.turnWheel(res.wheel);
            if (this.closed) return;
        }

        this.showBalance();
        document.getElementById('gt-win').textContent = `₹${res.payout.toLocaleString()}`;
        if (res.payout > 0) {
            const parts = [];
            if (wins.length) parts.push(`${wins.length} line${factor > 1 ? ` × ${factor}` : ''}`);
            if (res.wheel) parts.push(`wheel ${res.wheel}x`);
            this.message(`₹${res.payout.toLocaleString()} mile (${parts.join(' + ')})`, 'won');
            window.soundSystem.win();
        } else {
            this.message('Is baar nahi.');
            window.soundSystem.lose();
        }
        this.isSpinning = false;
        this.render();
        if (this.autoLeft) {
            await this.pause(this.fast ? 400 : 1000);
            if (this.autoLeft && !this.closed) this.spin();
        }
    }

    pause(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
    get calm() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

    // ---------- Reels ----------
    symbol(name) {
        const label = { wild: 'Wild', ruby: 'Ruby', sapphire: 'Sapphire', emerald: 'Emerald' }[name] || name.toUpperCase();
        return `<div class="gt-cell gt-${name}"><svg viewBox="0 0 100 100" role="img" aria-label="${label}"><use href="#gt-${name}"/></svg></div>`;
    }

    multiplier(value) {
        return `<div class="gt-cell gt-x gt-x${value}">${value === 'wheel' ? '<span class="gt-wheel-word">WHEEL</span>' : `<span>${value}x</span>`}</div>`;
    }

    // Each reel shows three cells. The special reel only counts in the middle; its neighbours are decoration
    faces(grid, special) {
        const others = GEM_TEMPLE.SPECIAL[this.extra ? 'extra' : 'normal'].map(o => o[0]).filter(v => v !== special);
        const other = () => this.multiplier(others[Math.floor(Math.random() * others.length)]);
        return [
            ...[0, 1, 2].map(col => [0, 1, 2].map(row => this.symbol(grid[row * 3 + col]))),
            [other(), this.multiplier(special), other()]
        ];
    }

    get strips() { return [...document.querySelectorAll('#gt-reels .gt-strip')]; }

    setReels(grid, special) {
        this.shown = this.faces(grid, special);
        this.strips.forEach((strip, i) => { strip.innerHTML = this.shown[i].join(''); });
    }

    async turnReels(grid, special) {
        const names = Object.keys(GEM_TEMPLE.SYMBOLS);
        const multipliers = GEM_TEMPLE.SPECIAL[this.extra ? 'extra' : 'normal'].map(o => o[0]);
        const random = list => list[Math.floor(Math.random() * list.length)];
        const before = this.shown;
        const after = this.faces(grid, special);
        const speed = this.calm ? 0 : this.fast ? 0.35 : 1;
        this.animations = this.strips.map((strip, i) => {
            const passing = 12 + i * 5;
            const middle = Array.from({ length: passing }, () => (i < 3 ? this.symbol(random(names)) : this.multiplier(random(multipliers))));
            strip.innerHTML = [...after[i], ...middle, ...before[i]].join('');
            // From the old three cells at the bottom of the strip to the new ones at the top
            return strip.animate([{ transform: `translateY(${-100 * (passing + 3) / 3}%)` }, { transform: 'translateY(0)' }],
                { duration: Math.max(1, (900 + i * 350) * speed), easing: 'cubic-bezier(0.15, 0.6, 0.3, 1)' });
        });
        await Promise.all(this.animations.map((a, i) => a.finished.then(() => {
            this.strips[i].innerHTML = after[i].join('');
            if (!this.closed) window.soundSystem.tick();
        }, () => {}))); // cancelled when the game is closed
        this.shown = after;
    }

    showWins(wins) {
        const winning = new Set(wins.flatMap(w => w.cells));
        document.getElementById('gt-reels').classList.add('has-win');
        this.strips.slice(0, 3).forEach((strip, col) => [...strip.children].forEach((cell, row) => cell.classList.toggle('win', winning.has(row * 3 + col))));
    }

    clearWins() {
        document.getElementById('gt-reels').classList.remove('has-win');
        document.getElementById('gt-special').classList.remove('lit');
        document.getElementById('gt-win').textContent = '₹0';
    }

    // ---------- Wheel ----------
    renderWheel() {
        const prizes = GEM_TEMPLE.WHEEL.map(w => w[0]);
        const step = 360 / prizes.length;
        const colors = ['#1d5f9e', '#6d4524', '#7a2a93', '#27633f'];
        // Small and large prizes alternate round the wheel
        this.segments = prizes.map((_, i) => prizes[i * 4 % prizes.length]);
        const wheel = document.getElementById('gt-wheel');
        const color = i => (i === this.segments.length - 1 ? '#9c2f35' : colors[i % 4]);
        wheel.style.background = `conic-gradient(from ${-step / 2}deg, ${this.segments.map((_, i) => `${color(i)} ${i * step}deg ${(i + 1) * step}deg`).join(', ')})`;
        wheel.innerHTML = this.segments.map((p, i) => `<span style="transform: rotate(${i * step}deg)"><b>${p}x</b></span>`).join('');
        wheel.style.transform = '';
    }

    async turnWheel(prize) {
        const step = 360 / this.segments.length;
        const target = (360 - this.segments.indexOf(prize) * step) % 360;
        const from = this.wheelAngle;
        this.wheelAngle = from + 1440 + (target - from % 360 + 360) % 360;
        const wheel = document.getElementById('gt-wheel');
        const box = wheel.parentElement;
        box.classList.add('active');
        const turn = wheel.animate([{ transform: `rotate(${from}deg)` }, { transform: `rotate(${this.wheelAngle}deg)` }],
            { duration: this.calm ? 1 : 3500, easing: 'cubic-bezier(0.15, 0.7, 0.2, 1)', fill: 'forwards' });
        this.animations = [turn];
        await turn.finished.catch(() => {});
        wheel.style.transform = `rotate(${this.wheelAngle}deg)`;
        turn.cancel();
        if (!this.closed) await this.pause(this.calm ? 100 : 700);
        box.classList.remove('active');
    }

    // ---------- Screen ----------
    message(text, cls = '') {
        const el = document.getElementById('gt-message');
        el.textContent = text;
        el.className = `gt-message ${cls}`;
    }

    showBalance() {
        if (this.pendingBalance !== null) window.authSystem.setServerBalance(this.pendingBalance);
        this.pendingBalance = null;
    }

    render() {
        const cost = GEM_TEMPLE.cost(this.betAmount, this.extra);
        document.getElementById('gt-cost').textContent = `₹${cost.toLocaleString()}`;
        const btn = document.getElementById('gt-spin');
        btn.disabled = this.isSpinning;
        btn.textContent = window.authSystem.currentUser ? 'SPIN' : 'LOG IN';
        const press = (id, on) => {
            const el = document.getElementById(id);
            el.classList.toggle('active', on);
            el.setAttribute('aria-pressed', on);
            return el;
        };
        press('gt-extra', this.extra).disabled = this.isSpinning;
        press('gt-fast', this.fast);
        press('gt-auto', this.autoLeft > 0).textContent = this.autoLeft ? `Stop (${this.autoLeft})` : 'Auto 10';
    }

    renderPaytable() {
        document.getElementById('gt-paytable').innerHTML = Object.entries(GEM_TEMPLE.SYMBOLS).map(([name, s]) =>
            `<div>${this.symbol(name)}<b>${s.pays}x</b></div>`).join('');
    }

    openFair() {
        window.seedPanel.open({
            game: 'gem_temple', title: 'Gem Temple', columns: ['Bet', 'Reel', 'Mila'],
            cells: r => [`₹${r.cost.toLocaleString()}`, r.special === 'wheel' ? `Wheel ${r.wheel}x` : `${r.special}x`, `₹${r.payout.toLocaleString()}`],
            verify: (seeds, r, sha256) => {
                const spin = GEM_TEMPLE.play(seeds.serverSeed, seeds.clientSeed, r.nonce, r.amount, r.extra, sha256);
                return spin.payout === r.payout && spin.special === r.special && spin.wheel === r.wheel && spin.grid.join() === r.grid.join();
            }
        });
    }

    destroy() {
        this.closed = true;
        this.autoLeft = 0;
        this.animations.forEach(a => a.cancel());
        this.clearWins();
        this.showBalance();
    }
}

window.GemTempleGame = GemTempleGame;
