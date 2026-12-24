// Reports for admins, from the ledger. Days are UTC. A round counts on the day it ended; open rounds are not included.
const { ApiError, text } = require('./http');

const MAX_DAYS = 366;
const TOP = 10;
const DAY_MS = 86400000;

function readRange(query) {
    const [from, to] = [text(query.from), text(query.to)];
    const [start, end] = [from, to].map(d => (/^\d{4}-\d\d-\d\d$/.test(d) ? Date.parse(`${d}T00:00:00Z`) : NaN));
    // The second check refuses days like 30 February, which some engines move to March
    if (![start, end].every(Number.isFinite) || new Date(start).toISOString().slice(0, 10) !== from || new Date(end).toISOString().slice(0, 10) !== to) {
        throw new ApiError(400, 'Sahi taareekh chunein.');
    }
    if (end < start) throw new ApiError(400, 'Shuru ki taareekh aakhri taareekh se pehle honi chahiye.');
    if (end - start >= MAX_DAYS * DAY_MS) throw new ApiError(400, `Ek baar mein ${MAX_DAYS} din tak dekh sakte hain.`);
    return { from, to, start, end };
}

const within = column => `${column} >= $1::date::timestamp AT TIME ZONE 'UTC' AND ${column} < ($2::date + 1)::timestamp AT TIME ZONE 'UTC'`;
const day = column => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
// Every chip of the rounds that ended in the range. Chips given back are not part of what was bet
const PLAYED = `FROM hands h JOIN ledger l ON l.hand_id = h.id WHERE h.status = 'done' AND ${within('h.ended_at')}`;
const BET = "-coalesce(sum(l.amount) FILTER (WHERE l.reason NOT LIKE '%\\_win'), 0) AS bet";
const WON = "coalesce(sum(l.amount) FILTER (WHERE l.reason LIKE '%\\_win'), 0) AS won";

const played = r => ({ rounds: Number(r.rounds), players: Number(r.players), bet: Number(r.bet), won: Number(r.won), house: Number(r.bet) - Number(r.won) });

function createReports(db) {
    const rows = async (sql, { from, to }) => (await db.query(sql, [from, to])).rows;

    const games = async range => (await rows(
        `SELECT h.game, count(DISTINCT h.id) AS rounds, count(DISTINCT l.user_id) AS players, ${BET}, ${WON} ${PLAYED} GROUP BY h.game`, range))
        .map(r => ({ game: r.game, ...played(r) })).sort((a, b) => b.house - a.house || b.bet - a.bet);

    // One row for every day, also when nothing happened
    async function days(range) {
        const [play, given, joined] = await Promise.all([
            rows(`SELECT ${day('h.ended_at')} AS day, count(DISTINCT h.id) AS rounds, count(DISTINCT l.user_id) AS players, ${BET}, ${WON} ${PLAYED} GROUP BY 1`, range),
            rows(`SELECT ${day('l.created_at')} AS day, sum(l.amount) AS given FROM ledger l WHERE l.hand_id IS NULL AND ${within('l.created_at')} GROUP BY 1`, range),
            rows(`SELECT ${day('u.created_at')} AS day, count(*) AS joined FROM users u WHERE ${within('u.created_at')} GROUP BY 1`, range)
        ]);
        const of = (list, date) => list.find(r => r.day === date);
        const all = [];
        for (let at = range.start; at <= range.end; at += DAY_MS) {
            const date = new Date(at).toISOString().slice(0, 10);
            all.push({
                day: date, joined: Number(of(joined, date)?.joined || 0),
                ...played(of(play, date) || { rounds: 0, players: 0, bet: 0, won: 0 }), given: Number(of(given, date)?.given || 0)
            });
        }
        return all;
    }

    // Best result first
    const players = async range => (await rows(
        `SELECT u.player_id, u.username, count(DISTINCT h.id) AS rounds, 1 AS players, ${BET}, ${WON}
         ${PLAYED.replace(' WHERE ', ' JOIN users u ON u.id = l.user_id WHERE ')} GROUP BY u.id ORDER BY sum(l.amount) DESC, u.id`, range))
        .map(r => ({ playerId: r.player_id, username: r.username, rounds: Number(r.rounds), bet: Number(r.bet), won: Number(r.won), net: Number(r.won) - Number(r.bet) }));

    // Chips outside of games: bonuses, and what admins added or removed
    const given = async range => (await rows(
        `SELECT l.reason, count(*) AS times, sum(l.amount) AS chips FROM ledger l WHERE l.hand_id IS NULL AND ${within('l.created_at')} GROUP BY l.reason ORDER BY chips DESC`, range))
        .map(r => ({ reason: r.reason, times: Number(r.times), chips: Number(r.chips) }));

    async function summary(range) {
        const total = played((await rows(`SELECT count(DISTINCT h.id) AS rounds, count(DISTINCT l.user_id) AS players, ${BET}, ${WON} ${PLAYED}`, range))[0]);
        const [byGame, byDay, byPlayer, bonus] = await Promise.all([games(range), days(range), players(range), given(range)]);
        return {
            total, games: byGame, days: byDay, given: bonus,
            winners: byPlayer.filter(p => p.net > 0).slice(0, TOP),
            losers: byPlayer.filter(p => p.net < 0).slice(-TOP).reverse()
        };
    }

    // Column name -> field
    const FILES = {
        days: [days, { 'Date (UTC)': 'day', 'New players': 'joined', Rounds: 'rounds', 'Active players': 'players', Bet: 'bet', Won: 'won', 'House profit': 'house', 'Chips given outside games': 'given' }],
        games: [games, { Game: 'game', Rounds: 'rounds', Players: 'players', Bet: 'bet', Won: 'won', 'House profit': 'house' }],
        players: [players, { 'Player ID': 'playerId', Name: 'username', Rounds: 'rounds', Bet: 'bet', Won: 'won', 'Net result': 'net' }]
    };
    function cell(value) {
        if (typeof value === 'number') return String(value);
        // A spreadsheet would run text that starts like this as a formula
        const safe = /^[\s=+\-@]/.test(value) ? `'${value}` : value;
        return `"${safe.replaceAll('"', '""')}"`;
    }
    async function csv(name, range) {
        if (!Object.hasOwn(FILES, name)) throw new ApiError(404, 'Yeh report nahi mili.');
        const [load, columns] = FILES[name];
        const lines = (await load(range)).map(row => Object.values(columns).map(field => cell(row[field])).join(','));
        // The first character tells Excel that the text is UTF-8
        return `\ufeff${[Object.keys(columns).map(cell).join(','), ...lines].join('\r\n')}\r\n`;
    }

    return { summary, days, csv };
}

module.exports = { createReports, readRange };
