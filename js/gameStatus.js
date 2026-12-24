// Which games an admin has closed or limited (server/settings.js). The server checks every bet itself; this only shows it.
window.gameStatus = {
    games: {},

    async load() {
        const res = await window.authSystem.request('games');
        if (res.ok) this.games = Object.fromEntries(res.games.map(g => [g.game, g]));
    },

    // Games with bets can still be opened to finish a round; they refuse new bets
    canEnter(name) {
        const game = this.games[name.replaceAll('-', '_')];
        return !game || game.open || !!game.bets;
    }
};
