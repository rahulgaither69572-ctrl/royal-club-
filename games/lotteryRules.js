// Rules of Win Go, TRX Win Go, K3 and 5D, used by the server to play and by the browser to show and verify results.
// Prizes are whole hundredths of the bet. sha256 is passed in because the browser and the server have different ones.
const LOTTERIES = (() => {
    const number = (hash, i) => parseInt(hash.slice(i * 12, i * 12 + 12), 16) / 2 ** 48; // i up to 4
    const isOwn = sides => side => Object.hasOwn(sides, side);
    // sides: name of a bet -> its prize for a result
    const lottery = (GAME, ROOM, seconds, sides, fromHash) => ({
        GAME,
        ROOM,
        TIMING: { bet: (seconds - 5) * 1000, end: 5000 }, // the result is shown for the last 5 seconds
        MIN_BET: 10,
        MAX_BET: 5000, // per round, all sides together
        sides: Object.keys(sides),
        isSide: isOwn(sides),
        multiplier: (side, result) => sides[side](result),
        resultFromSeed: (seed, sha256) => fromHash(sha256(`${seed}:${ROOM}`))
    });
    const EVEN_CHANCE = 190; // big, small, odd and even win half of the time, so they return 95%
    const when = (condition, prize) => (condition ? prize : 0);

    // ---------- Numbers 0 to 9 with colours ----------
    const colors = n => (n === 0 ? ['red', 'violet'] : n === 5 ? ['green', 'violet'] : [n % 2 ? 'green' : 'red']);
    const numberSides = {
        green: r => when(colors(r.number).includes('green'), r.number === 5 ? 150 : 200),
        red: r => when(colors(r.number).includes('red'), r.number === 0 ? 150 : 200),
        violet: r => when(colors(r.number).includes('violet'), 450),
        big: r => when(r.number >= 5, EVEN_CHANCE),
        small: r => when(r.number < 5, EVEN_CHANCE)
    };
    for (let n = 0; n < 10; n++) numberSides[n] = r => when(r.number === n, 900);

    // ---------- Three dice ----------
    const total = list => list.reduce((a, b) => a + b, 0);
    const sumPrizes = { 3: 20700, 4: 6900, 5: 3400, 6: 2000, 7: 1380, 8: 980, 9: 820, 10: 760, 11: 760, 12: 820, 13: 980, 14: 1380, 15: 2000, 16: 3400, 17: 6900, 18: 20700 };
    const diceSides = {
        big: r => when(total(r.dice) >= 11, EVEN_CHANCE),
        small: r => when(total(r.dice) < 11, EVEN_CHANCE),
        odd: r => when(total(r.dice) % 2 === 1, EVEN_CHANCE),
        even: r => when(total(r.dice) % 2 === 0, EVEN_CHANCE),
        triple: r => when(r.dice.every(d => d === r.dice[0]), 3400)
    };
    for (const [sum, prize] of Object.entries(sumPrizes)) diceSides[`sum${sum}`] = r => when(total(r.dice) === Number(sum), prize);

    // ---------- Five digits: A to E, and their sum ----------
    const digitSides = {};
    ['A', 'B', 'C', 'D', 'E', 'SUM'].forEach((place, i) => {
        const value = r => (place === 'SUM' ? total(r.digits) : r.digits[i]);
        const middle = place === 'SUM' ? 23 : 5;
        digitSides[`${place}:big`] = r => when(value(r) >= middle, EVEN_CHANCE);
        digitSides[`${place}:small`] = r => when(value(r) < middle, EVEN_CHANCE);
        digitSides[`${place}:odd`] = r => when(value(r) % 2 === 1, EVEN_CHANCE);
        digitSides[`${place}:even`] = r => when(value(r) % 2 === 0, EVEN_CHANCE);
        if (place !== 'SUM') for (let n = 0; n < 10; n++) digitSides[`${place}:${n}`] = r => when(value(r) === n, 900);
    });

    const winGo = seconds => lottery('color', `color_${seconds}`, seconds, numberSides, hash => ({ number: Math.floor(number(hash, 0) * 10) }));
    const list = [
        ...[30, 60, 180, 300].map(winGo),
        // The number is the last digit 0 to 9 in the hash of the round (letters are skipped)
        lottery('trx', 'trx', 60, numberSides, hash => ({ number: Number((/\d(?=\D*$)/.exec(hash) || '0')[0]), hash })),
        lottery('k3', 'k3', 60, diceSides, hash => ({ dice: [0, 1, 2].map(i => Math.floor(number(hash, i) * 6) + 1) })),
        lottery('5d', '5d', 60, digitSides, hash => ({ digits: [0, 1, 2, 3, 4].map(i => Math.floor(number(hash, i) * 10)) }))
    ];
    return { rooms: Object.fromEntries(list.map(l => [l.ROOM, l])), colors, total };
})();

if (typeof module !== 'undefined') module.exports = { LOTTERIES };
