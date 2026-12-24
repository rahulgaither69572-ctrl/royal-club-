// What admins can set for each game: open or closed, and the largest bet. Kept in memory, because one server runs
// everything, and in the database.

// server: results come from the server, so closing the game and its limit cannot be got around. The other games still
// run in the browser: closing them only takes them out of the lobby. bets: smallest and largest possible bet
const game = (title, server, bets = [10, 5000]) => ({ title, server, bets });
const GAMES = {
    teen_patti: game('3 Patti', true), // the boot
    rummy: game('Rummy', true, [1, 10]), // chips per point
    crash: game('Crash', true),
    limbo: game('Limbo', true),
    dice: game('Dice', true),
    coin_flip: game('Coin Flip', true, [50, 5000]),
    mines: game('Mines', true),
    sky_builder: game('Sky Builder', true),
    chicken_road: game('Chicken Road', true),
    tower_rush: game('Tower Rush', true),
    balloon: game('Balloon Mania', true),
    gem_temple: game('Gem Temple', true),
    dragon_tiger: game('Dragon vs Tiger', false),
    andar_bahar: game('Andar Bahar', false),
    aviator: game('Aviator', false),
    fortune_gems: game('Fortune Gems', false),
    wheelout: game('Wheel Out', false),
    scratch: game('Scratch & Win', false),
    color: game('Win Go', false),
    k3: game('K3 Lotre', false),
    '5d': game('5D Lotre', false),
    trx: game('TRX Win Go', false),
    tappy_bird: game('Tappy Bird', false),
    aim_and_win: game('Aim & Win', false)
};

function createSettings(db) {
    const changed = new Map(); // game -> { open, maxBet }
    let loading = null;

    const get = name => changed.get(name) || { open: true, maxBet: GAMES[name].bets[1] };
    return {
        get,
        load() {
            loading = loading || db.query('SELECT * FROM game_settings').then(({ rows }) => {
                rows.filter(r => Object.hasOwn(GAMES, r.game)).forEach(r => changed.set(r.game, { open: r.open, maxBet: Number(r.max_bet) }));
            }).catch(err => {
                loading = null;
                throw err;
            });
            return loading;
        },
        // Why a bet is not allowed, or null
        refusal(name, amount) {
            const { open, maxBet } = get(name);
            if (!open) return 'Yeh game abhi band hai.';
            return amount > maxBet ? `Is game mein abhi sabse badi bet ₹${maxBet.toLocaleString('en-IN')} hai.` : null;
        },
        // log(tx) writes the admin log in the same transaction
        async set(name, { open, maxBet }, log) {
            await db.tx(async tx => {
                await tx.query(`INSERT INTO game_settings (game, open, max_bet) VALUES ($1, $2, $3)
                    ON CONFLICT (game) DO UPDATE SET open = excluded.open, max_bet = excluded.max_bet`, [name, open, maxBet]);
                await log(tx);
            });
            changed.set(name, { open, maxBet });
        },
        list: () => Object.entries(GAMES).map(([name, g]) => ({ game: name, title: g.title, server: g.server, bets: g.bets, ...get(name) }))
    };
}

module.exports = { GAMES, createSettings };
