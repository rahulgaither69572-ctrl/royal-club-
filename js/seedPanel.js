// The "provably fair" dialog of games that use the player's seeds on the server (server/fairness.js)
window.seedPanel = {
    // view: { game, title, columns, cells(round), verify(seeds, round, sha256) }
    async open(view) {
        if (!window.authSystem.currentUser) {
            switchAuthTab('login');
            openModal('modal-auth');
            return;
        }
        this.view = view;
        document.getElementById('lf-title').textContent = `${view.title}: provably fair`;
        await this.load(() => window.authSystem.request(`fair?game=${view.game}`));
    },

    async rotate() {
        const clientSeed = document.getElementById('lf-new-client').value.trim();
        const btn = document.getElementById('lf-rotate-btn');
        btn.disabled = true;
        await this.load(() => window.authSystem.request('fair/rotate', { clientSeed, game: this.view.game }));
        btn.disabled = false;
    },

    async load(request) {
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
            const { columns, cells } = this.view;
            set('lf-old-seed', old.serverSeed);
            set('lf-old-hash', old.serverHash);
            set('lf-old-client', old.clientSeed);
            document.getElementById('lf-head').innerHTML = ['Round', ...columns, 'Jaanch'].map(c => `<th>${c}</th>`).join('');
            document.getElementById('lf-rounds').innerHTML = old.rounds.length === 0
                ? `<tr><td colspan="${columns.length + 2}">In seeds se is game ka koi round nahi khela gaya.</td></tr>`
                : old.rounds.map(r => `<tr><td>${r.nonce}</td>${cells(r).map(c => `<td>${c}</td>`).join('')}<td>${this.verify(old, r)
                    ? '<span class="payout-win">Sahi</span>' : '<span class="payout-loss">Galat</span>'}</td></tr>`).join('');
        }
        openModal('modal-limbo-fair');
    },

    // Recomputes one round in this browser, without trusting the server's numbers
    verify(seeds, round) {
        const sha256 = text => window.fairnessEngine.sha256(text);
        return sha256(seeds.serverSeed) === seeds.serverHash && this.view.verify(seeds, round, sha256);
    }
};
