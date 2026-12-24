// Which games an admin has closed or limited (server/settings.js). The server checks every bet itself; this only shows it.
window.gameStatus = {
    games: {},

    async load() {
        const res = await window.authSystem.request('games');
        if (!res.ok) return;
        this.games = Object.fromEntries(res.games.map(g => [g.game, g]));
        document.querySelectorAll('.game-card').forEach(card => {
            const g = LOBBY_GAMES[card.dataset.index];
            const closed = this.isClosed(g.view);
            card.classList.toggle('closed', closed);
            card.querySelector('.game-tag').textContent = closed ? 'Abhi band' : g.tag;
        });
    },

    of(view) { return this.games[view.replace('game-', '').replaceAll('-', '_')]; },
    isClosed(view) { return this.of(view)?.open === false; },
    // Games on the server can still be opened to finish a round; they refuse new bets
    canEnter(view) { return !this.isClosed(view) || this.of(view).server; }
};
