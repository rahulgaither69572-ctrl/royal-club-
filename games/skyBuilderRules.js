// Sky Builder rules: every floor either stands and raises the multiplier, or brings the tower down. The server uses
// this file to play, the browser to show the chances and to verify rounds.
const SKY_BUILDER = (() => {
    const RTP = 0.97;
    const UNIT = 10000; // multipliers are whole ten-thousandths: 10000 = 1x. Factors are hundredths: 120 = 1.2x
    const FLOOR = [[105, 25], [110, 25], [120, 25], [130, 15], [150, 10]];
    const GOLD = [[150, 50], [200, 30], [300, 13], [500, 5], [1000, 2]];
    const GIFT = [[120, 30], [130, 25], [150, 25], [200, 15], [300, 5]];
    const START = [[300, 230], [500, 300], [800, 220], [1500, 170], [3000, 60], [7000, 20]]; // bought bonus, times the bet
    const GIFT_EVERY = 8;
    // Shares of the special floors among the floors that stand
    const KINDS = { normal: [['floor', 94], ['triple', 3], ['gold', 3]], boost: [['floor', 88], ['triple', 6], ['gold', 6]] };

    const mean = (list, value) => list.reduce((sum, [v, w]) => sum + value(v) * w, 0) / list.reduce((sum, [, w]) => sum + w, 0);
    const average = list => mean(list, v => v / 100);
    const WORTH = { floor: average(FLOOR), triple: average(FLOOR) ** 3, gold: average(GOLD), gift: average(GIFT) };

    function pick(options, number) {
        let left = Math.floor(number * options.reduce((sum, o) => sum + o[1], 0));
        return options.find(o => (left -= o[1]) < 0)[0];
    }
    const isGift = step => step % GIFT_EVERY === 0;
    const kinds = boost => KINDS[boost ? 'boost' : 'normal'];

    return {
        UNIT, GIFT_EVERY, START, RTP,
        MIN_BET: 10,
        MAX_BET: 5000,
        BONUS_PRICE: 10,       // times the bet
        MAX: 5000 * UNIT,      // the tower is finished and paid at 5000x
        cost: (amount, bonus) => (bonus ? amount * 10 : amount),
        payout: (amount, total) => Math.floor(amount * total / UNIT),

        // The chance that a floor stands is 1 / (its average factor). So on average another floor neither gains nor
        // loses, and the return is 97% whenever the player stops. The 3% is taken once: on the first floor, or in the bonus price.
        chance(step, boost, bonus) {
            const worth = isGift(step) ? WORTH.gift : mean(kinds(boost), kind => WORTH[kind]);
            return (step === 1 && !bonus ? RTP : 1) / worth;
        },

        // Plays one floor. Step 0 is the start of a bought bonus. Returns { kind, factors }, kind 'fall' has none
        floor(serverSeed, clientSeed, nonce, step, boost, bonus, sha256) {
            const hash = sha256(`${serverSeed}:${clientSeed}:${nonce}:sky-builder:${step}`);
            const n = [0, 12, 24, 36, 48].map(at => parseInt(hash.slice(at, at + 12), 16) / 2 ** 48);
            if (step === 0) return { kind: 'bonus', factors: [pick(START, n[2])] };
            if (n[0] >= this.chance(step, boost, bonus)) return { kind: 'fall', factors: [] };
            const kind = isGift(step) ? 'gift' : pick(kinds(boost), n[1]);
            if (kind === 'triple') return { kind, factors: [n[2], n[3], n[4]].map(x => pick(FLOOR, x)) };
            return { kind, factors: [pick({ floor: FLOOR, gold: GOLD, gift: GIFT }[kind], n[2])] };
        },

        // Adds a floor to a round { boost, bonus, floors, total, ... } and returns the new round
        build(round, serverSeed, clientSeed, sha256) {
            const step = round.floors.length + (round.bonus ? 0 : 1);
            const floor = this.floor(serverSeed, clientSeed, round.nonce, step, round.boost, round.bonus, sha256);
            const total = floor.kind === 'fall' ? 0 : Math.min(this.MAX, floor.factors.reduce((t, f) => Math.floor(t * f / 100), round.total));
            return { ...round, floors: [...round.floors, { ...floor, total }], total };
        },
        // Number of the next floor to build
        nextStep: round => round.floors.length + (round.bonus ? 0 : 1)
    };
})();

if (typeof module !== 'undefined') module.exports = { SKY_BUILDER };
