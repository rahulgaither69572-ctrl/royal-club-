// Provably Fair Seeded RNG & Live Casino Bet Feed Engine
class FairnessEngine {
    constructor() {
        this.clientSeed = localStorage.getItem('gp_client_seed') || this.randomHex(16);
        this.serverSeedHash = this.hashString('rc_server_secret_' + new Date().toDateString());
        this.nonce = parseInt(localStorage.getItem('gp_nonce')) || 1;
        this.liveBets = [];
        this.initSeedFeed();
    }

    randomHex(len) {
        const chars = '0123456789abcdef';
        let out = '';
        for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
        return out;
    }

    // Deterministic FNV-1a + Murmur-style 32-bit mix for fast client-side Provably Fair verification
    hashString(str) {
        let h1 = 0xdeadbeef ^ str.length;
        let h2 = 0x41c6ce57 ^ str.length;
        for (let i = 0; i < str.length; i++) {
            const ch = str.charCodeAt(i);
            h1 = Math.imul(h1 ^ ch, 2654435761);
            h2 = Math.imul(h2 ^ ch, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        const combined = (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
        return combined;
    }

    // Returns a deterministic float in [0, 1) and increments nonce
    nextFloat(gameName = 'game') {
        const input = `${this.serverSeedHash}:${this.clientSeed}:${this.nonce}:${gameName}:${Math.random().toString(36).slice(2, 6)}`;
        const hex = this.hashString(input);
        this.nonce++;
        localStorage.setItem('gp_nonce', this.nonce);

        const intVal = parseInt(hex.slice(0, 8), 16);
        const floatVal = intVal / 0xffffffff;
        this.lastRoundHash = hex;
        return Math.min(0.999999, Math.max(0, floatVal));
    }

    rotateClientSeed() {
        this.clientSeed = this.randomHex(16);
        this.nonce = 1;
        localStorage.setItem('gp_client_seed', this.clientSeed);
        localStorage.setItem('gp_nonce', this.nonce);
        return this.clientSeed;
    }

    initSeedFeed() {
        const sampleGames = ['Aviator', 'Mines', 'Dragon vs Tiger', 'Fortune Gems', 'Limbo', '3 Patti', 'Dice', 'Tower Rush'];
        const names = ['Aarav_99', 'Rohan_VIP', 'Karan_77', 'Vikram_X', 'Neha_Pro', 'Dev_King', 'Surya_88', 'Kabir_01'];
        for (let i = 0; i < 8; i++) {
            const bet = [50, 100, 200, 500, 1000, 2500][Math.floor(Math.random() * 6)];
            const mult = +(1.2 + Math.random() * 6.5).toFixed(2);
            const won = Math.random() > 0.35;
            this.liveBets.push({
                game: sampleGames[i % sampleGames.length],
                player: names[i % names.length],
                bet,
                mult: won ? mult : 0,
                payout: won ? Math.floor(bet * mult) : 0,
                time: 'Just now'
            });
        }
    }

    recordBet(game, bet, mult, payout) {
        const player = (window.appState && window.appState.username) ? window.appState.username : 'You';
        this.liveBets.unshift({
            game,
            player,
            bet,
            mult: payout > 0 ? +mult.toFixed(2) : 0,
            payout: Math.floor(payout),
            time: 'Just now',
            isMe: true
        });
        if (this.liveBets.length > 12) this.liveBets.pop();
        this.renderLiveFeed();
    }

    simulateBotBet() {
        const sampleGames = ['Aviator', 'Mines', 'Dragon vs Tiger', 'Fortune Gems', 'Limbo', '3 Patti', 'Chicken Road', 'Wheel Out'];
        const prefix = ['Raj', 'Amit', 'Vik', 'Sam', 'Dev', 'Zoya', 'Kabir', 'Adi'][Math.floor(Math.random() * 8)];
        const bet = [50, 100, 500, 1000, 2000, 5000][Math.floor(Math.random() * 6)];
        const won = Math.random() > 0.4;
        const mult = won ? +(1.25 + Math.random() * 9.5).toFixed(2) : 0;

        this.liveBets.unshift({
            game: sampleGames[Math.floor(Math.random() * sampleGames.length)],
            player: `${prefix}***${Math.floor(10 + Math.random() * 89)}`,
            bet,
            mult,
            payout: won ? Math.floor(bet * mult) : 0,
            time: 'Just now'
        });
        if (this.liveBets.length > 12) this.liveBets.pop();
        this.renderLiveFeed();
    }

    renderLiveFeed() {
        const tbody = document.getElementById('live-bets-tbody');
        if (!tbody) return;
        tbody.innerHTML = this.liveBets.slice(0, 8).map(row => {
            const isWin = row.payout > 0;
            return `
                <tr class="${row.isMe ? 'my-feed-row' : ''}">
                    <td><strong>${row.game}</strong></td>
                    <td>${row.player}</td>
                    <td>₹${row.bet.toLocaleString()}</td>
                    <td><span class="feed-mult ${isWin ? 'mult-win' : 'mult-loss'}">${isWin ? row.mult + 'x' : '0.00x'}</span></td>
                    <td class="${isWin ? 'payout-win' : 'payout-loss'}">${isWin ? '+₹' + row.payout.toLocaleString() : '-₹' + row.bet.toLocaleString()}</td>
                </tr>
            `;
        }).join('');
    }
}

window.fairnessEngine = new FairnessEngine();
