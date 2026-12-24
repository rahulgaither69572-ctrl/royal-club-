// SHA-256 for checking results of the server in the browser, and the player's bet history
class FairnessEngine {
    randomHex(bytes) {
        const buf = crypto.getRandomValues(new Uint8Array(bytes));
        return Array.from(buf, b => b.toString(16).padStart(2, '0')).join('');
    }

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

    renderLiveFeed() {
        const tbody = document.getElementById('live-bets-tbody');
        if (!tbody) return;
        const rows = this.getMyBets().slice(0, 8);
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="feed-empty">No bets yet. Play any game and your results will appear here.</td></tr>';
            return;
        }
        tbody.innerHTML = rows.map(row => {
            const net = row.payout - row.bet;
            return `
                <tr>
                    <td><strong>${row.game}</strong></td>
                    <td class="feed-player">You</td>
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
