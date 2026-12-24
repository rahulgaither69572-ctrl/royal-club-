// Rummy hand rules. The server uses this file to judge a hand, the browser to give hints.
// A card is { id, suit, name, rank, points } with rank 1 (ace) to 13 (king).

// Finds the arrangement with the least deadwood. `penalty(pure, seq)` is added to the cost
// depending on whether a pure sequence and two sequences were made.
function solveRummyHand(cards, isWild, penalty, pureOnly = false) {
    const wild = cards.map(isWild);
    const melds = [];
    const seen = new Set();

    const addMeld = (indexes, pure, seq) => {
        if (indexes.every(i => wild[i])) return;
        if (pureOnly && !pure) return;
        const mask = indexes.reduce((m, i) => m | (1 << i), 0);
        const key = `${mask}|${pure}|${seq}`;
        if (seen.has(key)) return;
        seen.add(key);
        melds.push({ mask, pure, seq, indexes });
    };

    // Sequences of 3-5 cards (longer ones split into these), at most 2 jokers each. Ace is low or high.
    const buildRun = (suit, rank, left, used, jokers) => {
        if (left === 0) {
            addMeld(used, jokers === 0 ? 1 : 0, 1);
            return;
        }
        const natural = rank === 14 ? 1 : rank;
        cards.forEach((c, i) => {
            if (used.includes(i)) return;
            if (c.suit === suit && c.rank === natural) buildRun(suit, rank + 1, left - 1, [...used, i], jokers);
            else if (wild[i] && jokers < 2 && !pureOnly) buildRun(suit, rank + 1, left - 1, [...used, i], jokers + 1);
        });
    };
    for (const suit of ['♠', '♥', '♣', '♦']) {
        for (let len = 3; len <= 5; len++) {
            for (let start = 1; start + len - 1 <= 14; start++) buildRun(suit, start, len, [], 0);
        }
    }

    // Sets of 3-4 cards: same rank, different suits, jokers may fill up to 3
    const wildIdx = cards.map((_, i) => i).filter(i => wild[i]);
    const buildSet = (rank, from, used, suits) => {
        if (used.length >= 3) addMeld(used, 0, 0);
        if (used.length === 2) wildIdx.forEach(w => addMeld([...used, w], 0, 0));
        if (used.length === 1) wildIdx.forEach((w, a) => wildIdx.slice(a + 1).forEach(v => addMeld([...used, w, v], 0, 0)));
        for (let i = from; i < cards.length && used.length < 4; i++) {
            if (!wild[i] && cards[i].rank === rank && !suits.includes(cards[i].suit)) {
                buildSet(rank, i + 1, [...used, i], suits + cards[i].suit);
            }
        }
    };
    if (!pureOnly) for (let rank = 1; rank <= 13; rank++) buildSet(rank, 0, [], '');

    const meldsByCard = cards.map((_, i) => melds.filter(m => (m.mask >> i) & 1));
    const memo = new Map();
    const search = (mask, pure, seq) => {
        let anchor = -1;
        for (let i = 0; i < cards.length; i++) {
            if ((mask >> i) & 1 && !wild[i]) { anchor = i; break; }
        }
        if (anchor < 0) return { cost: penalty(pure, seq), meld: null, next: null };
        const key = mask * 6 + pure * 3 + seq;
        if (memo.has(key)) return memo.get(key);

        const skipped = search(mask & ~(1 << anchor), pure, seq);
        let best = { cost: skipped.cost + cards[anchor].points, meld: null, next: skipped };
        for (const m of meldsByCard[anchor]) {
            if ((m.mask & mask) !== m.mask) continue;
            const rest = search(mask & ~m.mask, pure | m.pure, Math.min(2, seq + m.seq));
            if (rest.cost < best.cost) best = { cost: rest.cost, meld: m, next: rest };
        }
        memo.set(key, best);
        return best;
    };

    const result = search((1 << cards.length) - 1, 0, 0);
    const found = [];
    for (let node = result; node; node = node.next) if (node.meld) found.push(node.meld);
    return { cost: result.cost, melds: found };
}

// Official count: without a pure sequence every card counts; with only one sequence,
// only pure sequences are excused. Capped at 80. Cards of the joker's rank are wild.
function analyzeRummyHand(cards, joker) {
    const isWild = c => c.rank === joker.rank;
    const full = solveRummyHand(cards, isWild, (pure, seq) => (pure && seq >= 2 ? 0 : Infinity));
    if (full.cost !== Infinity) {
        return { hasPureSeq: true, hasTwoSeqs: true, points: Math.min(80, full.cost), isValid: full.cost === 0, melds: full.melds };
    }
    const single = solveRummyHand(cards, isWild, pure => (pure ? 0 : Infinity), true);
    if (single.cost !== Infinity) {
        return { hasPureSeq: true, hasTwoSeqs: false, points: Math.min(80, single.cost), isValid: false, melds: single.melds };
    }
    const total = cards.reduce((s, c) => s + (isWild(c) ? 0 : c.points), 0);
    return { hasPureSeq: false, hasTwoSeqs: false, points: Math.min(80, total), isValid: false, melds: [] };
}

if (typeof module !== 'undefined') module.exports = { analyzeRummyHand };
