// What admins can set: for each game open or closed and the largest bet, and the settings of the whole club. Kept in
// memory, because one server runs everything, and in the database.
const { ApiError } = require('./http');

// bets: smallest and largest possible bet. A free game has none: closing it only takes it out of the lobby
const game = (title, bets = [10, 5000]) => ({ title, bets });
const GAMES = {
    teen_patti: game('3 Patti'), // the boot
    rummy: game('Rummy', [1, 10]), // chips per point
    crash: game('Crash'),
    limbo: game('Limbo'),
    dice: game('Dice'),
    coin_flip: game('Coin Flip', [50, 5000]),
    mines: game('Mines'),
    sky_builder: game('Sky Builder'),
    chicken_road: game('Chicken Road'),
    tower_rush: game('Tower Rush'),
    balloon: game('Balloon Mania'),
    gem_temple: game('Gem Temple'),
    dragon_tiger: game('Dragon vs Tiger'),
    andar_bahar: game('Andar Bahar'),
    aviator: game('Aviator'),
    fortune_gems: game('Fortune Gems'),
    wheelout: game('Wheel Out'),
    scratch: game('Scratch & Win'),
    color: game('Win Go'),
    k3: game('K3 Lotre'),
    '5d': game('5D Lotre'),
    trx: game('TRX Win Go'),
    tappy_bird: game('Tappy Bird', null),
    aim_and_win: game('Aim & Win', null)
};

const CLUB = {
    maintenance: false,   // no new bets anywhere; open rounds can be finished
    notice: '',           // shown at the top of the lobby
    contact: '',          // for players who cannot log in
    register: true,
    spin: true,
    signupChips: 10000,
    referralChips: 2000,  // extra for a new player with a referral code
    chipsPerDay: 10000    // free chips a player can take in a day
};
const MOST_CHIPS = 100000;

// All settings, checked
function readClub(body) {
    const club = {};
    for (const [name, usual] of Object.entries(CLUB)) {
        const value = typeof usual === 'string' && typeof body[name] === 'string' ? body[name].trim() : body[name];
        if (typeof value !== typeof usual) throw new ApiError(400, 'Galat request.');
        if (typeof value === 'number' && !(Number.isInteger(value) && value >= 0 && value <= MOST_CHIPS)) {
            throw new ApiError(400, `Chips 0 se ₹${MOST_CHIPS.toLocaleString('en-IN')} ke beech poore number mein dalein.`);
        }
        if (typeof value === 'string' && value.length > 300) throw new ApiError(400, 'Notice aur contact 300 characters tak rakhein.');
        club[name] = value;
    }
    return club;
}

function createSettings(db) {
    const changed = new Map(); // game -> { open, maxBet }
    let club = { ...CLUB };
    let loading = null;

    const get = name => changed.get(name) || { open: true, maxBet: GAMES[name].bets ? GAMES[name].bets[1] : 0 };
    return {
        get,
        load() {
            loading = loading || Promise.all([db.query('SELECT * FROM game_settings'), db.query('SELECT value FROM club_settings')]).then(([{ rows }, saved]) => {
                club = { ...CLUB, ...saved.rows[0]?.value };
                rows.filter(r => Object.hasOwn(GAMES, r.game)).forEach(r => changed.set(r.game, { open: r.open, maxBet: Number(r.max_bet) }));
            }).catch(err => {
                loading = null;
                throw err;
            });
            return loading;
        },
        // Why a bet is not allowed, or null
        refusal(name, amount) {
            if (club.maintenance) return 'Maintenance chal raha hai. Thodi der baad khelein.';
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
        club: () => club,
        async setClub(body, log) {
            const next = readClub(body);
            await db.tx(async tx => {
                await tx.query('INSERT INTO club_settings (id, value) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET value = excluded.value', [JSON.stringify(next)]);
                await log(tx, Object.fromEntries(Object.entries(next).filter(([name, value]) => value !== club[name])));
            });
            club = next;
        },
        list: () => Object.entries(GAMES).map(([name, g]) => ({ game: name, title: g.title, bets: g.bets, ...get(name) }))
    };
}

module.exports = { GAMES, createSettings };
