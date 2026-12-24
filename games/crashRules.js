// Crash rules, used by the server to run rounds and by the browser to draw and verify them.
// Multipliers are whole hundredths (200 = 2.00x). A round reaches a multiplier with the same chance as in Limbo.
const CRASH = (() => {
    const { resultFromHash, MIN_TARGET, MAX_TARGET } = typeof module !== 'undefined' ? require('./limboRules').LIMBO : LIMBO;
    const GROWTH = 0.00006; // per millisecond: 2x after 11.6 seconds, 10x after 38
    return {
        GROWTH,
        MIN_AUTO: MIN_TARGET,
        MAX: MAX_TARGET,
        MIN_BET: 10,
        MAX_BET: 5000,
        multiplierAt: ms => Math.min(MAX_TARGET, Math.floor(100 * Math.exp(GROWTH * Math.max(0, ms)) + 1e-9)),
        msUntil: multiplier => Math.log(multiplier / 100) / GROWTH,
        // sha256 is passed in because the browser and the server have different ones
        resultFromSeed: (seed, sha256) => resultFromHash(sha256(`${seed}:crash`)),
        payout: (amount, multiplier) => Math.floor(amount * multiplier / 100)
    };
})();

if (typeof module !== 'undefined') module.exports = { CRASH };
