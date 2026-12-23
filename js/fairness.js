// Seeded, verifiable RNG (commit-reveal) and the player's bet history
//
// Every round uses SHA-256(serverSeed:clientSeed:nonce:game:index). The hash of the server
// seed is shown while it is in use; the seed itself is revealed once the player rotates it,
// so past rounds can be recomputed. There is no backend, so both seeds live in this browser.
class FairnessEngine {
    constructor() {
        this.STATE_KEY = 'gp_fair_state';
        this.lastRoundHash = '';
        this.demoBets = [];
        this.feedTab = 'mine';

        let saved = null;
        try { saved = JSON.parse(localStorage.getItem(this.STATE_KEY)); } catch (e) { /* corrupt state: start fresh */ }
        if (saved && saved.serverSeed && saved.clientSeed) {
            this.state = saved;
        } else {
            this.state = { serverSeed: this.randomHex(32), clientSeed: this.randomHex(8), nonce: 1, previous: null, rounds: [] };
            this.saveState();
        }
        for (let i = 0; i < 8; i++) this.demoBets.push(this.makeDemoBet());
    }

    saveState() {
        localStorage.setItem(this.STATE_KEY, JSON.stringify(this.state));
    }

    randomHex(bytes) {
        const buf = crypto.getRandomValues(new Uint8Array(bytes));
        return Array.from(buf, b => b.toString(16).padStart(2, '0')).join('');
    }

    get clientSeed() { return this.state.clientSeed; }
    get nonce() { return this.state.nonce; }
    get serverSeedHash() { return this.sha256(this.state.serverSeed); }

    // Synchronous SHA-256 (crypto.subtle is async and unavailable on file://)
    sha256(text) {
        const K = FairnessEngine.K;
        const src = new TextEncoder().encode(text);
        const len = (((src.length + 8) >> 6) + 1) * 64;
        const data = new Uint8Array(len);
        data.set(src);
        data[src.length] = 0x80;
        const view = new DataView(data.buffer);
        view.setUint32(len - 4, src.length * 8);
        const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
        const w = new Int32Array(64);
        const rot = (x, n) => (x >>> n) | (x << (32 - n));

        for (let off = 0; off < len; off += 64) {
            for (let i = 0; i < 16; i++) w[i] = view.getInt32(off + i * 4);
            for (let i = 16; i < 64; i++) {
                const a = w[i - 15], b = w[i - 2];
                w[i] = w[i - 16] + (rot(a, 7) ^ rot(a, 18) ^ (a >>> 3)) + w[i - 7] + (rot(b, 17) ^ rot(b, 19) ^ (b >>> 10));
            }
            let [a, b, c, d, e, f, g, hh] = h;
            for (let i = 0; i < 64; i++) {
                const t1 = (hh + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
                const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
                hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
            }
            [a, b, c, d, e, f, g, hh].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
        }
        return h.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
    }

    roundHash(serverSeed, clientSeed, nonce, game, index = 0) {
        return this.sha256(`${serverSeed}:${clientSeed}:${nonce}:${game}:${index}`);
    }

    hashToFloat(hash) {
        return parseInt(hash.slice(0, 8), 16) / 0x100000000;
    }

    // Starts a round: uses one nonce and returns a function producing floats in [0, 1)
    round(game) {
        const { serverSeed, clientSeed, nonce } = this.state;
        this.lastRoundHash = this.roundHash(serverSeed, clientSeed, nonce, game);
        this.state.rounds.unshift({ nonce, game, hash: this.lastRoundHash });
        this.state.rounds.length = Math.min(this.state.rounds.length, 6);
        this.state.nonce++;
        this.saveState();
        let index = 0;
        return () => this.hashToFloat(this.roundHash(serverSeed, clientSeed, nonce, game, index++));
    }

    nextFloat(game = 'game') {
        return this.round(game)();
    }

    shuffle(list, game) {
        const rng = this.round(game);
        for (let i = list.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [list[i], list[j]] = [list[j], list[i]];
        }
        return list;
    }

    // Reveals the current server seed and starts a new pair
    rotateSeeds() {
        const s = this.state;
        this.state = {
            serverSeed: this.randomHex(32),
            clientSeed: this.randomHex(8),
            nonce: 1,
            previous: { serverSeed: s.serverSeed, serverHash: this.sha256(s.serverSeed), clientSeed: s.clientSeed, rounds: s.rounds },
            rounds: []
        };
        this.saveState();
    }

    // ---------- Bet history ----------
    historyKey() {
        return 'gp_bets_' + (window.appState ? window.appState.playerId : 'GUEST');
    }

    getMyBets() {
        try { return JSON.parse(localStorage.getItem(this.historyKey())) || []; } catch (e) { return []; }
    }

    recordBet(game, bet, mult, payout) {
        const bets = this.getMyBets();
        bets.unshift({ game, bet, mult: payout > 0 ? +mult.toFixed(2) : 0, payout: Math.floor(payout) });
        localStorage.setItem(this.historyKey(), JSON.stringify(bets.slice(0, 30)));
        this.renderLiveFeed();
    }

    makeDemoBet() {
        const pick = list => list[Math.floor(Math.random() * list.length)];
        const bet = pick([50, 100, 200, 500, 1000, 2000]);
        const mult = Math.random() > 0.5 ? +(1.2 + Math.random() * 5).toFixed(2) : 0;
        return {
            game: pick(['Aviator', 'Mines', 'Dragon vs Tiger', 'Fortune Gems', 'Limbo', '3 Patti', 'Chicken Road', 'Wheel Out']),
            player: `Bot ${Math.floor(10 + Math.random() * 89)}`,
            bet, mult, payout: Math.floor(bet * mult)
        };
    }

    simulateBotBet() {
        this.demoBets.unshift(this.makeDemoBet());
        this.demoBets.length = 8;
        if (this.feedTab === 'demo') this.renderLiveFeed();
    }

    setFeedTab(tab) {
        this.feedTab = tab;
        document.querySelectorAll('.feed-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
        this.renderLiveFeed();
    }

    renderLiveFeed() {
        const tbody = document.getElementById('live-bets-tbody');
        if (!tbody) return;
        const mine = this.feedTab === 'mine';
        const rows = mine ? this.getMyBets().slice(0, 8) : this.demoBets;
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="feed-empty">No bets yet. Play any game and your results will appear here.</td></tr>';
            return;
        }
        tbody.innerHTML = rows.map(row => {
            const net = row.payout - row.bet;
            return `
                <tr>
                    <td><strong>${row.game}</strong></td>
                    <td class="feed-player">${mine ? 'You' : row.player}</td>
                    <td>₹${row.bet.toLocaleString()}</td>
                    <td>${row.bet > 0 ? `${row.mult.toFixed(2)}x` : '–'}</td>
                    <td class="${net > 0 ? 'payout-win' : 'payout-loss'}">${net >= 0 ? '+' : '−'}₹${Math.abs(net).toLocaleString()}</td>
                </tr>
            `;
        }).join('');
    }
}

FairnessEngine.K = (() => {
    // First 32 bits of the fractional parts of the cube roots of the first 64 primes
    const out = [];
    for (let n = 2; out.length < 64; n++) {
        let prime = true;
        for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
        if (prime) out.push(((Math.cbrt(n) % 1) * 0x100000000) | 0);
    }
    return out;
})();

window.fairnessEngine = new FairnessEngine();
