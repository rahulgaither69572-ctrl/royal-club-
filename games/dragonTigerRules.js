// Dragon vs Tiger rules, used by the server to play and by the browser to verify. One card each from full decks;
// ace is low. A tie pays 9x and gives half of the Dragon and Tiger bets back.
const DRAGON_TIGER = {
    GAME: 'dragon_tiger',
    TIMING: { bet: 12000, end: 6000 },
    SIDES: ['dragon', 'tie', 'tiger'],
    MIN_BET: 10,
    MAX_BET: 5000, // per round, all sides together

    // sha256 is passed in because the browser and the server have different ones. A card is 0 to 51: suit * 13 + rank
    resultFromSeed(seed, sha256) {
        const hash = sha256(`${seed}:dragon_tiger`);
        const card = at => Math.floor(parseInt(hash.slice(at, at + 13), 16) / 2 ** 52 * 52);
        return { dragon: card(0), tiger: card(13) };
    },
    winner({ dragon, tiger }) {
        const diff = dragon % 13 - tiger % 13;
        return diff > 0 ? 'dragon' : diff < 0 ? 'tiger' : 'tie';
    },
    isSide: side => DRAGON_TIGER.SIDES.includes(side),
    // Prize in hundredths of the bet
    multiplier(side, result) {
        const winner = DRAGON_TIGER.winner(result);
        if (side === winner) return side === 'tie' ? 900 : 200;
        return winner === 'tie' ? 50 : 0;
    }
};

if (typeof module !== 'undefined') module.exports = { DRAGON_TIGER };
