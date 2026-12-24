// Gem Temple rules: a 3x3 slot with 5 lines, a multiplier reel and a prize wheel. The server uses this file to
// play a spin, the browser to show the paytable and to verify spins.
const GEM_TEMPLE = (() => {
    // Each cell is drawn on its own. pays: times the bet, for three on a line. Weights give a return of 97%.
    const SYMBOLS = {
        wild: { weight: 5, pays: 200 },
        ruby: { weight: 7, pays: 5 },
        sapphire: { weight: 10, pays: 3 },
        emerald: { weight: 13, pays: 2 },
        a: { weight: 14, pays: 1.2 },
        k: { weight: 16, pays: 0.8 },
        q: { weight: 17, pays: 0.6 },
        j: { weight: 18, pays: 0.4 }
    };
    // The special reel. 'wheel' counts as 1x and turns the wheel. Extra bet has no 1x and more of the rest.
    const SPECIAL = {
        normal: [[1, 535], [2, 205], [3, 150], [5, 75], [10, 15], [15, 8], ['wheel', 12]],
        extra: [[2, 520], [3, 293], [5, 130], [10, 25], [15, 12], ['wheel', 20]]
    };
    const WHEEL = [[3, 300], [5, 260], [8, 180], [10, 120], [20, 80], [50, 40], [100, 14], [200, 5], [1000, 1]]; // times the bet
    // Cells are numbered 0-8, row by row
    const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 4, 8], [6, 4, 2]];

    function pick(options, number) {
        let left = Math.floor(number * options.reduce((sum, o) => sum + o[1], 0));
        return options.find(o => (left -= o[1]) < 0)[0];
    }
    const cells = Object.entries(SYMBOLS).map(([name, s]) => [name, s.weight]);

    return {
        SYMBOLS, SPECIAL, WHEEL, LINES,
        MIN_BET: 10, // bets are multiples of this, so every prize is a whole number of chips
        MAX_BET: 5000,
        cost: (amount, extra) => (extra ? amount * 1.5 : amount),

        // The winning lines of a grid: [{ cells, pays }]
        wins: grid => LINES.map(line => {
            const plain = line.map(i => grid[i]).filter(s => s !== 'wild');
            return plain.every(s => s === plain[0]) ? { cells: line, pays: SYMBOLS[plain[0] || 'wild'].pays } : null;
        }).filter(Boolean),

        // sha256 is passed in because the browser and the server have different ones
        play(serverSeed, clientSeed, nonce, amount, extra, sha256) {
            const numbers = [0, 1, 2].flatMap(i => {
                const hash = sha256(`${serverSeed}:${clientSeed}:${nonce}:gem-temple:${i}`);
                return [0, 13, 26, 39].map(at => parseInt(hash.slice(at, at + 13), 16) / 2 ** 52);
            });
            const grid = numbers.slice(0, 9).map(n => pick(cells, n));
            const special = pick(SPECIAL[extra ? 'extra' : 'normal'], numbers[9]);
            const wheel = special === 'wheel' ? pick(WHEEL, numbers[10]) : 0;
            const pays = this.wins(grid).reduce((sum, w) => sum + w.pays, 0) * (special === 'wheel' ? 1 : special);
            return { grid, special, wheel, payout: Math.round(amount * (pays + wheel)) };
        }
    };
})();

if (typeof module !== 'undefined') module.exports = { GEM_TEMPLE };
