// Sky Builder screen. The server decides every floor (server/skyBuilder.js); the crane is only a picture of it.
class SkyBuilderGame {
    constructor() {
        this.betAmount = 100;
        this.boost = false;
        this.auto = false;
        this.round = null;          // last round from the server, also after it is over
        this.isBusy = false;
        this.pendingBalance = null; // shown once the floor has landed
        this.lists = { players: [], mine: [], top: [] };
        this.tab = 'players';
        this.animations = [];
    }

    init() {
        this.drawTower();
        this.nextBlock();
        this.message('Bet chunein aur BUILD dabayein.');
        this.render();
        if (window.authSystem.currentUser) this.load();
    }

    get open() { return !!this.round && this.round.open; }

    // Picks up a round that was left open
    async load() {
        const res = await window.authSystem.request('games/sky-builder');
        if (this.closed || !res.ok) return;
        this.lists = res;
        this.renderList();
        if (!res.round || this.isBusy || this.round) return;
        this.takeOver(res.round);
        this.message('Aapka pichhla round yahin se chalu hai.');
        this.render();
    }

    takeOver(round) {
        this.round = round;
        this.betAmount = round.amount;
        this.boost = round.boost;
        document.getElementById('sb-amount').value = round.amount;
        this.drawTower();
    }

    // ---------- Bet ----------
    setAmount(value) {
        if (this.open || this.isBusy) return;
        const most = Math.min(SKY_BUILDER.MAX_BET, Math.max(SKY_BUILDER.MIN_BET, value === 'max' ? window.appState.wallet : Math.round(Number(value)) || 0));
        this.betAmount = most;
        document.getElementById('sb-amount').value = most;
        this.render();
    }

    change(step) { this.setAmount(this.betAmount + step); }

    toggle(option) {
        if (option === 'boost' && (this.open || this.isBusy)) return;
        this[option] = !this[option];
        window.soundSystem.click();
        this.render();
        if (option === 'auto' && this.auto && this.open && !this.isBusy) this.build();
    }

    get autoTarget() {
        const value = Math.round(parseFloat(document.getElementById('sb-auto-target').value) * SKY_BUILDER.UNIT);
        return Math.min(SKY_BUILDER.MAX, Math.max(1.01 * SKY_BUILDER.UNIT, value || 2 * SKY_BUILDER.UNIT));
    }

    // The bonus costs 10 bets, so it needs a second press
    buyBonus() {
        if (this.open || this.isBusy) return;
        if (window.authSystem.currentUser && !this.confirming) {
            this.confirming = setTimeout(() => { this.confirming = null; if (!this.closed) this.render(); }, 4000);
            this.render();
            return;
        }
        clearTimeout(this.confirming);
        this.confirming = null;
        this.start(true);
    }

    // ---------- Playing ----------
    build() {
        if (this.isBusy) return;
        if (this.open) this.play('games/sky-builder/build', { id: this.round.id, floors: this.round.floors.length });
        else this.start(false);
    }

    start(bonus) {
        if (!window.authSystem.currentUser) {
            switchAuthTab('login');
            openModal('modal-auth');
            return;
        }
        this.round = null;
        this.drawTower();
        document.getElementById('sb-block').style.visibility = ''; // it fell in the last round
        this.nextBlock();
        this.play('games/sky-builder/start', { amount: this.betAmount, boost: this.boost, bonus });
    }

    cashOut() {
        if (this.open && !this.isBusy) this.play('games/sky-builder/cash-out', { id: this.round.id });
    }

    async play(path, body) {
        const auth = window.authSystem;
        const before = this.round;
        this.isBusy = true;
        this.message('');
        this.render();
        const res = await auth.placeBet(path, body);
        if (!res) return; // logged out or changed account meanwhile
        if (!res.ok) {
            this.isBusy = false;
            this.auto = false;
            if (this.closed) return;
            window.showToast(res.msg, 'error');
            this.render();
            return;
        }
        const { round } = res;
        if (!round.open) window.fairnessEngine.recordBet('Sky Builder', round.cost, round.payout / round.cost, round.payout);
        this.pendingBalance = res.balance;
        if (this.closed) return this.showBalance();

        const seen = before ? before.floors.length : 0;
        if (!before && round.floors.length > 1) {
            this.takeOver(round);
            window.showToast('Aapka pichhla round abhi chalu hai.', 'info');
        } else {
            this.round = round;
            for (const floor of round.floors.slice(seen)) {
                await this.dropFloor(floor);
                if (this.closed) return; // destroy() has shown the balance
            }
        }
        this.showBalance();
        this.isBusy = false;
        this.afterMove();
    }

    afterMove() {
        const { round } = this;
        if (!round.open) {
            const won = round.payout > 0;
            this.message(won ? `₹${round.payout.toLocaleString()} mile (${this.x(round.total)})` : 'Tower gir gaya!', won ? 'won' : 'lost');
            window.soundSystem[won ? 'win' : 'lose']();
            this.render();
            this.load();
            return;
        }
        this.render();
        if (this.auto) {
            const done = round.total >= this.autoTarget;
            setTimeout(() => {
                if (this.closed || !this.auto || this.isBusy || !this.open) return;
                if (done) this.cashOut(); else this.build();
            }, 350);
        }
    }

    // ---------- Scene ----------
    x(total) { return `${(Math.floor(total / 100) / 100).toFixed(2)}x`; }
    get calm() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

    blockHTML(kind, i) {
        return `<svg viewBox="0 0 120 100" aria-hidden="true"><use href="#sb-art-${kind === 'floor' || kind === 'triple' ? `floor${i % 3}` : kind}"/></svg>`;
    }

    // One element per storey; a triple floor is three storeys
    storeys(floor, from) {
        return (floor.kind === 'triple' ? floor.factors : [null]).map((f, i) => {
            const el = document.createElement('div');
            el.className = `sb-floor sb-kind-${floor.kind}`;
            el.innerHTML = this.blockHTML(floor.kind, from + i);
            return el;
        });
    }

    drawTower() {
        const tower = document.getElementById('sb-tower');
        tower.replaceChildren();
        const floors = this.round ? this.round.floors.filter(f => f.kind !== 'fall') : [];
        floors.forEach(f => tower.append(...this.storeys(f, tower.children.length)));
        this.moveCamera();
    }

    // Keeps the top of the tower in view
    moveCamera() {
        const high = Math.max(0, document.getElementById('sb-tower').children.length - 1);
        document.getElementById('sb-world').style.setProperty('--sb-high', high);
    }

    nextBlock() {
        const block = document.getElementById('sb-block');
        block.className = 'sb-block';
        block.innerHTML = this.blockHTML('floor', document.getElementById('sb-tower').children.length);
    }

    async animate(el, frames, options) {
        const a = el.animate(frames, { ...options, duration: this.calm ? 1 : options.duration });
        this.animations = [a];
        await a.finished.catch(() => {}); // cancelled when the game is closed
    }

    async dropFloor(floor) {
        const tower = document.getElementById('sb-tower');
        const block = document.getElementById('sb-block');
        block.className = `sb-block sb-kind-${floor.kind}`;
        block.innerHTML = this.blockHTML(floor.kind === 'fall' ? 'floor' : floor.kind, tower.children.length);
        const top = tower.lastElementChild || document.getElementById('sb-base');
        const start = block.getBoundingClientRect();
        const end = top.getBoundingClientRect();
        const down = end.top - start.bottom;
        const across = end.left + end.width / 2 - start.left - start.width / 2;

        if (floor.kind === 'fall') {
            const side = Math.random() < 0.5 ? -1 : 1;
            await this.animate(block, [
                { transform: 'none' }, { transform: `translate(${across + side * end.width * 0.55}px, ${down}px)`, offset: 0.45 },
                { transform: `translate(${across + side * end.width * 1.6}px, ${down + 420}px) rotate(${side * 160}deg)` }
            ], { duration: 1000, easing: 'ease-in' });
            if (this.closed) return;
            block.style.visibility = 'hidden';
            const last = [...tower.children].slice(-3);
            await Promise.all(last.map((el, i) => this.animate(el, [{ transform: 'none' }, { transform: `translate(${-side * (120 + i * 60)}px, 380px) rotate(${-side * (70 + i * 30)}deg)` }],
                { duration: 700, easing: 'ease-in', fill: 'forwards' })));
        } else {
            await this.animate(block, [{ transform: 'none' }, { transform: `translate(${across}px, ${down}px)` }], { duration: 420, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' });
            if (this.closed) return;
            window.soundSystem.chip();
            tower.append(...this.storeys(floor, tower.children.length));
            this.moveCamera();
            const names = { triple: 'Teen floor ek saath! ', gold: 'Golden floor! ', gift: 'Gift floor! ', bonus: 'Bonus! ' };
            this.message(`${names[floor.kind] || ''}${floor.factors.map(f => `×${f / 100}`).join(' ')}`, names[floor.kind] ? 'won' : '');
            this.nextBlock();
            this.renderTotal();
            await new Promise(resolve => setTimeout(resolve, this.calm ? 50 : 300));
        }
    }

    // ---------- Screen ----------
    message(text, cls = '') {
        const el = document.getElementById('sb-message');
        el.textContent = text;
        el.className = `sb-message ${cls}`;
    }

    showBalance() {
        if (this.pendingBalance !== null) window.authSystem.setServerBalance(this.pendingBalance);
        this.pendingBalance = null;
    }

    renderTotal() {
        const { round } = this;
        const el = document.getElementById('sb-total');
        el.textContent = round ? this.x(round.total) : '1.00x';
        el.classList.toggle('lost', !!round && round.total === 0);
        const step = round && round.open ? SKY_BUILDER.nextStep(round) : 1;
        const every = SKY_BUILDER.GIFT_EVERY;
        document.getElementById('sb-meter-fill').style.height = `${(step - 1) % every / (every - 1) * 100}%`;
        document.getElementById('sb-meter').setAttribute('aria-label', `Gift floor tak ${every - 1 - (step - 1) % every} floor baaki`);
        const chance = SKY_BUILDER.chance(step, this.boost, !!round && round.open && round.bonus);
        document.getElementById('sb-chance').textContent = `Agla floor tikne ka chance: ${(chance * 100).toFixed(1)}%`;
    }

    render() {
        const { open, isBusy, round } = this;
        const loggedIn = !!window.authSystem.currentUser;
        this.renderTotal();
        const rupees = n => `₹${n.toLocaleString()}`;
        const build = document.getElementById('sb-build');
        build.disabled = isBusy;
        build.textContent = !loggedIn ? 'LOG IN' : open ? 'BUILD' : `BUILD ${rupees(this.betAmount)}`;
        const cash = document.getElementById('sb-cash');
        cash.hidden = !open;
        cash.disabled = isBusy;
        if (open) cash.textContent = `CASH OUT ${rupees(SKY_BUILDER.payout(round.amount, round.total))}`;
        document.querySelectorAll('.sb-bet button, .sb-bet input').forEach(el => { el.disabled = open || isBusy; });
        const press = (id, on, off) => {
            const el = document.getElementById(id);
            el.classList.toggle('active', on);
            el.setAttribute('aria-pressed', on);
            el.disabled = off;
        };
        press('sb-boost', this.boost, open || isBusy);
        press('sb-auto', this.auto, false);
        const bonus = document.getElementById('sb-bonus');
        bonus.disabled = open || isBusy;
        bonus.lastElementChild.textContent = this.confirming ? 'Pakka? Dabayein' : rupees(SKY_BUILDER.cost(this.betAmount, true));
    }

    showTab(tab) {
        this.tab = tab;
        window.soundSystem.click();
        this.renderList();
    }

    renderList() {
        document.querySelectorAll('.sb-tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === this.tab));
        const rows = this.lists[this.tab] || [];
        document.getElementById('sb-list').replaceChildren(...rows.map(r => {
            const tr = document.createElement('tr');
            [r.name, `₹${r.cost.toLocaleString()}`, `₹${r.payout.toLocaleString()}`, new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })].forEach((text, i) => {
                const td = document.createElement('td');
                td.textContent = text;
                if (i === 2 && r.payout > r.cost) td.className = 'payout-win';
                tr.append(td);
            });
            return tr;
        }));
        document.getElementById('sb-empty').hidden = rows.length > 0;
    }

    openFair() {
        window.seedPanel.open({
            game: 'sky_builder', title: 'Sky Builder', columns: ['Bet', 'Floors', 'Mila'],
            cells: r => [`₹${r.cost.toLocaleString()}`, r.floors.map(f => (f.kind === 'fall' ? 'gira' : f.factors.map(x => `×${x / 100}`).join(' '))).join(', '), `₹${r.payout.toLocaleString()}`],
            // Builds the same number of floors again and compares every one
            verify: (seeds, r, sha256) => {
                let again = { ...r, floors: [], total: SKY_BUILDER.UNIT };
                while (again.floors.length < r.floors.length) again = SKY_BUILDER.build(again, seeds.serverSeed, seeds.clientSeed, sha256);
                const same = (a, b) => a.kind === b.kind && a.total === b.total && a.factors.join() === b.factors.join();
                return again.floors.every((f, i) => same(f, r.floors[i])) && SKY_BUILDER.payout(r.amount, again.total) === r.payout;
            }
        });
    }

    destroy() {
        if (this.open) window.showToast('Aapka Sky Builder round save hai. Wapas aakar wahin se khel sakte hain.', 'info');
        this.closed = true;
        this.auto = false;
        clearTimeout(this.confirming);
        this.animations.forEach(a => a.cancel());
        document.getElementById('sb-block').style.visibility = '';
        this.showBalance();
    }
}

window.SkyBuilderGame = SkyBuilderGame;
