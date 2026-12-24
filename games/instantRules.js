// Rules of the games that are over in one step: Andar Bahar, Fortune Gems, Wheel Out and Scratch & Win. The server uses
// this file to play, the browser to show the result and to verify rounds. Multipliers are whole hundredths.
const INSTANT_GAMES = (() => {
    const { randomFor, MIN_BET, MAX_BET } = typeof module !== 'undefined' ? require('./stepRules').STEP_GAMES : STEP_GAMES;
    const isAmount = amount => Number.isInteger(amount) && amount >= MIN_BET && amount <= MAX_BET;
    const amountOnly = ({ amount }) => (isAmount(amount) ? { amount } : null);
    const isSide = amount => amount === 0 || isAmount(amount);

    // Index of a list of weights
    function pick(random, weights) {
        let r = random() * weights.reduce((a, b) => a + b, 0);
        for (let i = 0; i < weights.length; i++) {
            r -= weights[i];
            if (r < 0) return i;
        }
        return weights.length - 1;
    }

    // parse(body): the checked bet, with the whole stake in `amount`, or null. play(random, bet): the result with its payout
    const games = {
        // A card is 0 to 51: suit * 13 + rank. The suits are ♠ ♥ ♣ ♦
        andar_bahar: {
            title: 'Andar Bahar',
            // joker is the card the player saw before betting
            parse({ andar, bahar, joker }) {
                const ok = isSide(andar) && isSide(bahar) && isAmount(andar + bahar) && Number.isInteger(joker) && joker >= 0 && joker < 52;
                return ok ? { andar, bahar, joker, amount: andar + bahar } : null;
            },
            joker: random => Math.floor(random() * 52),
            // A black joker starts on Andar, a red one on Bahar. The first side wins a little more often and pays 1.9x
            firstSide: joker => (Math.floor(joker / 13) % 2 === 0 ? 'andar' : 'bahar'),
            multiplier: (side, joker) => (side === games.andar_bahar.firstSide(joker) ? 190 : 200),
            play(random, bet) {
                const joker = this.joker(random);
                const deck = Array.from({ length: 52 }, (_, i) => i).filter(c => c !== joker);
                const cards = []; // dealt in turn, beginning with the first side
                do {
                    cards.push(deck.splice(Math.floor(random() * deck.length), 1)[0]);
                } while (cards.at(-1) % 13 !== joker % 13);
                const first = this.firstSide(joker);
                const winner = cards.length % 2 === 1 ? first : first === 'andar' ? 'bahar' : 'andar';
                return { joker, cards, winner, payout: Math.floor(bet[winner] * this.multiplier(winner, joker) / 100) };
            }
        },
        fortune_gems: {
            title: 'Fortune Gems',
            WILD: 6,
            symbols: [['🟡', 200, 33], ['🔷', 300, 27], ['🟢', 400, 19], ['💎', 500, 13], ['👑', 1500, 5], ['7️⃣', 2500, 2], ['🦅', 5000, 1]]
                .map(([icon, multiplier, weight]) => ({ icon, multiplier, weight })),
            lines: [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 4, 8], [2, 4, 6]],
            // What three symbols on a line pay
            lineMultiplier(three) {
                const plain = three.filter(s => s !== this.WILD);
                return plain.every(s => s === plain[0]) ? this.symbols[plain.length ? plain[0] : this.WILD].multiplier : 0;
            },
            wins(grid) {
                return this.lines.map(line => ({ line, multiplier: this.lineMultiplier(line.map(i => grid[i])) })).filter(w => w.multiplier > 0);
            },
            draw: random => pick(random, games.fortune_gems.symbols.map(s => s.weight)),
            parse: amountOnly,
            play(random, { amount }) {
                const grid = Array.from({ length: 9 }, () => this.draw(random));
                return { grid, payout: Math.floor(amount * this.wins(grid).reduce((sum, w) => sum + w.multiplier, 0) / 100) };
            }
        },
        wheelout: {
            title: 'Wheel Out',
            // Multiplier and weight of each slice; the weights total 1000 and give exactly 97%
            slices: [[0, 200], [200, 130], [50, 200], [500, 20], [150, 140], [1000, 8], [0, 199], [2500, 2], [120, 100], [5000, 1]]
                .map(([multiplier, weight]) => ({ multiplier, weight })),
            parse: amountOnly,
            play(random, { amount }) {
                const slice = pick(random, this.slices.map(s => s.weight));
                return { slice, payout: Math.floor(amount * this.slices[slice].multiplier / 100) };
            }
        },
        scratch: {
            title: 'Scratch & Win',
            WIN_CHANCE: 0.38,
            // Multiplier and share of the winning tickets
            prizes: [[200, 90036], [500, 8240], [1000, 1500], [5000, 200], [25000, 20], [100000, 4]]
                .map(([multiplier, weight]) => ({ multiplier, weight })),
            // Three equal prizes win; every other prize is on the ticket at most twice
            winner: tiles => { const i = tiles.findIndex(p => tiles.filter(q => q === p).length >= 3); return i < 0 ? null : tiles[i]; },
            parse: amountOnly,
            play(random, { amount }) {
                const won = random() < this.WIN_CHANCE ? pick(random, this.prizes.map(p => p.weight)) : null;
                const tiles = won === null ? [] : [won, won, won];
                while (tiles.length < 9) {
                    const prize = Math.floor(random() * this.prizes.length);
                    if (prize !== won && tiles.filter(p => p === prize).length < 2) tiles.push(prize);
                }
                for (let i = 8; i > 0; i--) {
                    const j = Math.floor(random() * (i + 1));
                    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
                }
                return { tiles, payout: won === null ? 0 : amount * this.prizes[won].multiplier / 100 };
            }
        }
    };

    return {
        ...games,
        has: game => Object.hasOwn(games, game),
        random: randomFor,
        // seeds: { serverSeed, clientSeed, nonce }
        play: (game, seeds, bet, sha256) => games[game].play(randomFor(game, seeds, sha256), bet)
    };
})();

if (typeof module !== 'undefined') module.exports = { INSTANT_GAMES };
