// Rules of Crash and Aviator, used by the server to run rounds and by the browser to draw and verify them.
// Multipliers are whole hundredths (200 = 2.00x). A round reaches t hundredths with a chance of RTP / t.
const { CRASH, AVIATOR } = (() => {
    const rules = ({ GAME, RTP, GROWTH, MAX, TIMING }) => ({
        GAME,
        RTP, // percent
        GROWTH, // per millisecond
        MAX,
        TIMING,
        MIN_AUTO: 101,
        MIN_BET: 10,
        MAX_BET: 5000,
        multiplierAt: ms => Math.min(MAX, Math.floor(100 * Math.exp(GROWTH * Math.max(0, ms)) + 1e-9)),
        msUntil: multiplier => Math.log(multiplier / 100) / GROWTH,
        // sha256 is passed in because the browser and the server have different ones
        resultFromSeed(seed, sha256) {
            const number = parseInt(sha256(`${seed}:${GAME}`).slice(0, 13), 16) / 2 ** 52; // 0 up to, but not including, 1
            return Math.min(MAX, Math.max(100, Math.floor(RTP / (1 - number))));
        },
        payout: (amount, multiplier) => Math.floor(amount * multiplier / 100)
    });
    return {
        CRASH: rules({ GAME: 'crash', RTP: 99, GROWTH: 0.00006, MAX: 100000, TIMING: { bet: 7000, end: 4000 } }), // 2x after 11.6 seconds
        AVIATOR: rules({ GAME: 'aviator', RTP: 97, GROWTH: 0.000165, MAX: 10000, TIMING: { bet: 5000, end: 3000 } }) // 2x after 4.2 seconds
    };
})();

if (typeof module !== 'undefined') module.exports = { CRASH, AVIATOR };
