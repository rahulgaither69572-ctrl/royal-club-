// Rules of Dice and of the games played step by step: Mines, Chicken Road, Tower Rush and Balloon Mania. The server
// uses this file to play, the browser to show the odds and to verify rounds. Multipliers are whole hundredths.
const STEP_GAMES = (() => {
    const MAX = 1000000; // 10,000x: the round is then finished and paid
    const LANES = 8;
    const FLOORS = 8;
    const ROAD_MAX = { easy: 6.5, medium: 22, hard: 100 };
    const DOORS = { easy: [4, 1], normal: [3, 1], hard: [3, 2] }; // doors, bombs
    const nothing = choice => choice === 0; // a step without a choice

    // layout(random, option, steps): what is hidden from the player. hit(layout, picks, option): did the last step lose
    // multiplier(steps, option, layout): what the player has after that many good steps
    const games = {
        mines: {
            title: 'Mines',
            isOption: o => Number.isInteger(o) && o >= 1 && o <= 24, // number of mines
            isChoice: (choice, picks) => Number.isInteger(choice) && choice >= 0 && choice < 25 && !picks.includes(choice),
            steps: mines => 25 - mines,
            layout(random, mines) {
                const tiles = Array.from({ length: 25 }, (_, i) => i);
                for (let i = 24; i > 0; i--) {
                    const j = Math.floor(random() * (i + 1));
                    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
                }
                return tiles.slice(0, mines);
            },
            hit: (mines, picks) => mines.includes(picks.at(-1)),
            // 98% on average, wherever the player stops
            multiplier(steps, mines) {
                let m = 98;
                for (let i = 0; i < steps; i++) m *= (25 - i) / (25 - mines - i);
                return Math.round(m);
            }
        },
        chicken_road: {
            title: 'Chicken Road',
            isOption: o => Object.hasOwn(ROAD_MAX, o),
            isChoice: nothing,
            steps: () => LANES,
            // Chosen so that crossing all lanes pays the advertised maximum
            safe: option => (0.97 / ROAD_MAX[option]) ** (1 / LANES),
            layout: (random, option) => Array.from({ length: LANES }, () => random() >= games.chicken_road.safe(option)),
            hit: (cars, picks) => cars[picks.length - 1],
            multiplier: (steps, option) => Math.round(97 / games.chicken_road.safe(option) ** steps)
        },
        tower_rush: {
            title: 'Tower Rush',
            isOption: o => Object.hasOwn(DOORS, o),
            isChoice: (choice, picks, option) => Number.isInteger(choice) && choice >= 0 && choice < DOORS[option][0],
            steps: () => FLOORS,
            doors: option => DOORS[option][0],
            layout: (random, option) => Array.from({ length: FLOORS }, () => {
                const [doors, count] = DOORS[option];
                const bombs = [];
                while (bombs.length < count) {
                    const door = Math.floor(random() * doors);
                    if (!bombs.includes(door)) bombs.push(door);
                }
                return bombs;
            }),
            hit: (floors, picks) => floors[picks.length - 1].includes(picks.at(-1)),
            multiplier: (steps, option) => Math.round(97 * (DOORS[option][0] / (DOORS[option][0] - DOORS[option][1])) ** steps)
        },
        balloon: {
            title: 'Balloon Mania',
            isOption: o => o === 0,
            isChoice: nothing,
            steps: () => Infinity,
            // The balloon gets past x with a chance of 0.97 / x. Every pump adds 0.14x to 0.22x
            layout(random, option, steps) {
                const burst = 97 / (1 - random());
                const sizes = [100];
                for (let i = 0; i < steps; i++) sizes.push(sizes[i] + 14 + Math.floor(random() * 9));
                return { burst, sizes };
            },
            hit: ({ burst, sizes }, picks) => sizes[picks.length] >= burst,
            multiplier: (steps, option, { sizes }) => sizes[steps]
        }
    };

    // sha256 is passed in because the browser and the server have different ones
    function randomFor(game, seeds, sha256) {
        let index = 0;
        return () => parseInt(sha256(`${seeds.serverSeed}:${seeds.clientSeed}:${seeds.nonce}:${game}:${index++}`).slice(0, 13), 16) / 2 ** 52;
    }

    return {
        ...games,
        MAX,
        randomFor,
        MIN_BET: 10,
        MAX_BET: 5000,
        has: game => Object.hasOwn(games, game),
        multiplier: (game, steps, option, layout) => (steps === 0 ? 100 : Math.min(MAX, games[game].multiplier(steps, option, layout))),
        payout: (amount, multiplier) => Math.floor(amount * multiplier / 100),

        // State after the given steps: { lost, multiplier, finished, layout }. seeds: { serverSeed, clientSeed, nonce }
        play(game, seeds, option, picks, sha256) {
            const rules = games[game];
            const layout = rules.layout(randomFor(game, seeds, sha256), option, picks.length);
            const lost = picks.length > 0 && rules.hit(layout, picks, option);
            const multiplier = lost ? 0 : this.multiplier(game, picks.length, option, layout);
            return { lost, multiplier, finished: lost || picks.length >= rules.steps(option) || multiplier >= MAX, layout };
        },

        dice: {
            // Win on 0 to target-1, or on target to 99 when rolling over. Pays 98.5% on average
            chance: (target, over) => (over ? 100 - target : target),
            multiplier: (target, over) => Math.round(9850 / (over ? 100 - target : target)),
            roll: (seeds, sha256) => Math.floor(randomFor('dice', seeds, sha256)() * 100),
            wins: (result, target, over) => (over ? result >= target : result < target)
        }
    };
})();

if (typeof module !== 'undefined') module.exports = { STEP_GAMES };
