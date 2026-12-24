// Limbo screen. The server plays each round (server/fairness.js); this file shows it and verifies old rounds.
class LimboGame {
    constructor() {
        this.betAmount = 100;
        this.target = 200; // hundredths, like everywhere in Limbo
        this.isPlaying = false;
        this.history = [];
    }

    init() {
        document.getElementById('limbo-presets').innerHTML = [150, 200, 300, 500, 1000, 10000].map(t =>
            `<button type="button" data-target="${t}" onclick="window.limboGame.pickTarget(${t})">${t / 100}x</button>`).join('');
        this.showResult(100, '');
        this.render();
        this.renderHistory();
    }

    setBet(amount) {
        if (this.isPlaying) return;
        this.betAmount = amount;
        this.render();
    }

    setTarget(text) {
        const value = Math.round(parseFloat(text) * 100);
        this.target = Math.min(LIMBO.MAX_TARGET, Math.max(LIMBO.MIN_TARGET, value || LIMBO.MIN_TARGET));
        this.render();
    }

    // Puts the target that will really be used into the box
    showTarget() {
        document.getElementById('limbo-target-input').value = (this.target / 100).toFixed(2);
    }

    pickTarget(target) {
        if (this.isPlaying) return;
        this.target = target;
        window.soundSystem.click();
        this.showTarget();
        this.render();
    }

    async play() {
        if (this.isPlaying) return;
        const auth = window.authSystem;
        if (!auth.currentUser) {
            switchAuthTab('login');
            openModal('modal-auth');
            return;
        }
        this.showTarget();
        this.isPlaying = true;
        this.render();
        const res = await auth.placeBet('games/limbo', { target: this.target, amount: this.betAmount });
        this.isPlaying = false;
        if (!res) return; // logged out or changed account meanwhile
        if (res.ok) {
            window.fairnessEngine.recordBet('Limbo', res.amount, res.target / 100, res.payout);
            auth.setServerBalance(res.balance);
        }
        if (this.closed) return;
        this.render();
        if (!res.ok) {
            window.showToast(res.msg, 'error');
            return;
        }
        const won = res.payout > 0;
        this.showResult(res.result, won ? `Jeet! ₹${res.payout.toLocaleString()} mile.` : `Target ${(res.target / 100).toFixed(2)}x tak nahi pahuncha.`, won ? 'won' : 'lost');
        this.history.unshift({ result: res.result, won });
        this.history.length = Math.min(this.history.length, 10);
        this.renderHistory();
        window.soundSystem[won ? 'win' : 'lose']();
    }

    showResult(result, text, cls = '') {
        const el = document.getElementById('limbo-result-number');
        el.textContent = `${(result / 100).toFixed(2)}x`;
        el.className = `limbo-result ${cls}`;
        document.getElementById('limbo-outcome').textContent = text;
    }

    render() {
        document.getElementById('limbo-win-chance').textContent = `${LIMBO.winChance(this.target).toFixed(2)}%`;
        document.getElementById('limbo-payout').textContent = `₹${LIMBO.payout(this.betAmount, this.target).toLocaleString()}`;
        document.querySelectorAll('#limbo-presets button').forEach(b => {
            b.classList.toggle('active', Number(b.dataset.target) === this.target);
            b.disabled = this.isPlaying;
        });
        document.getElementById('limbo-target-input').disabled = this.isPlaying;
        const btn = document.getElementById('limbo-roll-btn');
        btn.disabled = this.isPlaying;
        btn.textContent = window.authSystem.currentUser ? `Bet ₹${this.betAmount.toLocaleString()}` : 'Log in to play';
    }

    renderHistory() {
        document.getElementById('limbo-history').innerHTML = this.history.map(h =>
            `<span class="aviator-badge ${h.won ? 'badge-high' : 'badge-low'}" title="${h.won ? 'Won' : 'Lost'}">${(h.result / 100).toFixed(2)}x</span>`).join('');
    }

    // ---------- Provably fair ----------
    async openFair() {
        if (!window.authSystem.currentUser) {
            switchAuthTab('login');
            openModal('modal-auth');
            return;
        }
        await this.loadFair(() => window.authSystem.request('fair'));
    }

    async rotateSeeds() {
        const clientSeed = document.getElementById('lf-new-client').value.trim();
        const btn = document.getElementById('lf-rotate-btn');
        btn.disabled = true;
        await this.loadFair(() => window.authSystem.request('fair/rotate', { clientSeed }));
        btn.disabled = false;
    }

    async loadFair(request) {
        const fair = await request();
        if (!fair.ok) {
            window.showToast(fair.msg, 'error');
            return;
        }
        const set = (id, text) => { document.getElementById(id).textContent = text; };
        set('lf-hash', fair.serverHash);
        set('lf-client', fair.clientSeed);
        set('lf-played', fair.played);
        set('lf-next', fair.nextServerHash);
        document.getElementById('lf-new-client').value = window.fairnessEngine.randomHex(8);

        const old = fair.previous;
        document.getElementById('lf-previous').hidden = !old;
        if (old) {
            set('lf-old-seed', old.serverSeed);
            set('lf-old-hash', old.serverHash);
            set('lf-old-client', old.clientSeed);
            document.getElementById('lf-rounds').innerHTML = old.rounds.length === 0
                ? '<tr><td colspan="4">In seeds se koi round nahi khela gaya.</td></tr>'
                : old.rounds.map(r => `<tr><td>${r.nonce}</td><td>${(r.target / 100).toFixed(2)}x</td><td>${(r.result / 100).toFixed(2)}x</td><td>${this.verify(old, r)
                    ? '<span class="payout-win">Sahi</span>' : '<span class="payout-loss">Galat</span>'}</td></tr>`).join('');
        }
        openModal('modal-limbo-fair');
    }

    // Recomputes one round in this browser, without trusting the server's numbers
    verify(seeds, round) {
        const sha256 = text => window.fairnessEngine.sha256(text);
        return sha256(seeds.serverSeed) === seeds.serverHash
            && LIMBO.resultFromHash(sha256(LIMBO.roundText(seeds.serverSeed, seeds.clientSeed, round.nonce))) === round.result;
    }

    destroy() {
        this.closed = true;
    }
}

window.LimboGame = LimboGame;
