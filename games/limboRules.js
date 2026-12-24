// Limbo rules. The server uses this file to play a round, the browser to show the odds and to verify rounds.
// Multipliers are whole hundredths (200 = 2.00x), so no rounding error can decide a round.
const LIMBO = {
    MIN_TARGET: 101,
    MAX_TARGET: 100000,
    RTP: 99, // percent

    // The text whose SHA-256 decides a round
    roundText: (serverSeed, clientSeed, nonce) => `${serverSeed}:${clientSeed}:${nonce}:limbo:0`,

    // Turns that hash into a multiplier: at least t hundredths with a chance of exactly 99 / t
    resultFromHash(hash) {
        const number = parseInt(hash.slice(0, 13), 16) / 2 ** 52; // 0 up to, but not including, 1
        return Math.min(LIMBO.MAX_TARGET, Math.max(100, Math.floor(LIMBO.RTP / (1 - number))));
    },

    winChance: target => LIMBO.RTP * 100 / target, // percent
    payout: (amount, target) => Math.floor(amount * target / 100)
};

if (typeof module !== 'undefined') module.exports = { LIMBO };
