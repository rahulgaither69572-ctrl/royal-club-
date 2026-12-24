// Admin API. It shows players, chips and finished games. On purpose it has no way to see the cards or seeds of a
// running game, or to change a result.
const crypto = require('crypto');
const express = require('express');
const { hashPassword, verifyPassword } = require('./passwords');
const { hashToken } = require('./sessions');
const { GAMES } = require('./settings');
const { ApiError, createLimiter, text, isUuid } = require('./http');

const COOKIE = 'rc_admin';
const SESSION_HOURS = 8;
const MAX_CHIPS = 10000000; // per adjustment
const PAGE = 50;
const TABLE_GAMES = "('teen_patti', 'rummy')";

function createAdmin(db, { secureCookies, settings }) {
    const router = express.Router();
    const loginByIp = createLimiter(10, 15 * 60000);
    const loginByAccount = createLimiter(30, 15 * 60000);
    const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: secureCookies, path: '/api/admin' };
    let setupCode = null;

    const log = (tx, adminId, action, userId = null, detail = {}) => tx.query(
        'INSERT INTO admin_log (admin_id, action, user_id, detail) VALUES ($1, $2, $3, $4)', [adminId, action, userId, JSON.stringify(detail)]);

    async function startSession(res, adminId, action) {
        const token = crypto.randomBytes(32).toString('base64url');
        const expires = new Date(Date.now() + SESSION_HOURS * 3600000);
        await db.tx(async tx => {
            await tx.query('DELETE FROM admin_sessions WHERE expires_at < now()');
            await tx.query('INSERT INTO admin_sessions VALUES ($1, $2, $3)', [hashToken(token), adminId, expires.toISOString()]);
            await log(tx, adminId, action);
        });
        res.cookie(COOKIE, token, { ...cookieOptions, expires });
    }

    const readToken = req => (/(?:^|;\s*)rc_admin=([\w-]+)/.exec(req.headers.cookie || '') || [])[1];
    async function findAdmin(req) {
        const token = readToken(req);
        if (!token) return null;
        const { rows } = await db.query(
            'SELECT a.id, a.username FROM admin_sessions s JOIN admins a ON a.id = s.admin_id WHERE s.token_hash = $1 AND s.expires_at > now()', [hashToken(token)]);
        return rows[0] || null;
    }

    // ---------- Login ----------
    const readName = body => text(body.username).trim().toLowerCase();

    router.get('/session', async (req, res) => {
        const admin = await findAdmin(req);
        res.json({ username: admin && admin.username, setup: !!setupCode });
    });

    // Creates an admin with the one-time code from the server's terminal, or gives an existing one a new password
    router.post('/setup', async (req, res) => {
        const body = req.body || {};
        loginByIp.hit(req.ip);
        const matches = setupCode && crypto.timingSafeEqual(Buffer.from(hashToken(text(body.code).trim())), Buffer.from(hashToken(setupCode)));
        if (!matches) throw new ApiError(403, 'Setup code galat hai. Server ki terminal window mein dekhein.');
        const username = readName(body);
        const password = text(body.password);
        if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw new ApiError(400, 'Username 3-30 characters ka ho: a-z, 0-9, . _ -');
        if (password.length < 12 || password.length > 128) throw new ApiError(400, 'Admin password 12 se 128 characters ka rakhein.');
        const code = setupCode;
        setupCode = null; // works once, also for two requests at the same time
        try {
            const hash = await hashPassword(password);
            const id = await db.tx(async tx => {
                const { rows } = await tx.query(
                    `INSERT INTO admins (username, password_hash) VALUES ($1, $2)
                     ON CONFLICT (username) DO UPDATE SET password_hash = excluded.password_hash RETURNING id`, [username, hash]);
                await tx.query('DELETE FROM admin_sessions WHERE admin_id = $1', [rows[0].id]);
                return rows[0].id;
            });
            await startSession(res, id, 'setup');
        } catch (err) {
            setupCode = code;
            throw err;
        }
        res.json({ username });
    });

    let dummyHash;
    router.post('/login', async (req, res) => {
        const body = req.body || {};
        const username = readName(body).slice(0, 30);
        const password = text(body.password).slice(0, 129);
        loginByIp.hit(req.ip);
        loginByAccount.hit(username);
        const admin = (await db.query('SELECT * FROM admins WHERE username = $1', [username])).rows[0];
        // The same work and answer whether or not the account exists
        dummyHash = dummyHash || hashPassword(crypto.randomUUID());
        const valid = await verifyPassword(password, admin ? admin.password_hash : await dummyHash);
        if (!admin || !valid) {
            if (admin) await log(db, admin.id, 'login_failed');
            throw new ApiError(401, 'Username ya password galat hai.');
        }
        loginByIp.clear(req.ip);
        loginByAccount.clear(username);
        await startSession(res, admin.id, 'login');
        res.json({ username });
    });

    router.post('/logout', async (req, res) => {
        const token = readToken(req);
        if (token) await db.query('DELETE FROM admin_sessions WHERE token_hash = $1', [hashToken(token)]);
        res.clearCookie(COOKIE, cookieOptions);
        res.json({ ok: true });
    });

    // Everything below needs an admin
    router.use(async (req, res, next) => {
        req.admin = await findAdmin(req);
        if (!req.admin) throw new ApiError(401, 'Admin login karein.');
        next();
    });

    // ---------- Reading ----------
    const before = req => {
        const id = Number(req.query.before);
        return Number.isSafeInteger(id) && id > 0 ? id : Number.MAX_SAFE_INTEGER;
    };
    // Rows are read one more than shown, to know whether there is another page
    const page = (rows, map) => ({ rows: rows.slice(0, PAGE).map(map), next: rows.length > PAGE ? Number(rows[PAGE - 1].id) : null });

    router.get('/dashboard', async (req, res) => {
        const users = (await db.query(
            `SELECT count(*) AS total, count(*) FILTER (WHERE created_at > now() - interval '1 day') AS fresh,
                    count(*) FILTER (WHERE status = 'blocked') AS blocked, coalesce(sum(balance), 0) AS chips FROM users`)).rows[0];
        const games = (await db.query(
            `SELECT h.game, count(DISTINCT h.id) AS rounds, count(DISTINCT l.user_id) AS players, -coalesce(sum(l.amount), 0) AS house
             FROM hands h LEFT JOIN ledger l ON l.hand_id = h.id
             WHERE h.status = 'done' AND h.created_at > now() - interval '1 day' GROUP BY h.game ORDER BY rounds DESC`)).rows;
        const { realtime } = req.app.locals;
        res.json({
            users: { total: Number(users.total), fresh: Number(users.fresh), blocked: Number(users.blocked), chips: Number(users.chips) },
            games: games.map(g => ({ game: g.game, rounds: Number(g.rounds), players: Number(g.players), house: Number(g.house) })),
            live: realtime ? realtime.overview() : { online: 0, tables: [] }
        });
    });

    const brief = u => ({
        playerId: u.player_id, username: u.username, status: u.status, balance: Number(u.balance), createdAt: u.created_at
    });

    router.get('/users', async (req, res) => {
        const like = `%${text(req.query.q).trim().slice(0, 100).replace(/[\\%_]/g, '\\$&')}%`;
        const { rows } = await db.query(
            `SELECT * FROM users WHERE id < $1 AND (player_id ILIKE $2 OR username ILIKE $2 OR contact ILIKE $2)
             AND ($3 = false OR status = 'blocked') ORDER BY id DESC LIMIT ${PAGE + 1}`, [before(req), like, req.query.blocked === '1']);
        res.json(page(rows, brief));
    });

    async function findPlayer(tx, playerId, lock = '') {
        const user = (await tx.query(`SELECT * FROM users WHERE player_id = $1 ${lock}`, [playerId])).rows[0];
        if (!user) throw new ApiError(404, 'Yeh player nahi mila.');
        return user;
    }

    router.get('/users/:playerId', async (req, res) => {
        const user = await findPlayer(db, req.params.playerId);
        const referrer = user.referred_by && (await db.query('SELECT player_id FROM users WHERE id = $1', [user.referred_by])).rows[0];
        const { rows } = await db.query(
            `SELECT h.id, h.game, h.status, h.created_at, sum(l.amount) AS net FROM hands h JOIN ledger l ON l.hand_id = h.id
             WHERE l.user_id = $1 GROUP BY h.id ORDER BY h.created_at DESC LIMIT ${PAGE}`, [user.id]);
        res.json({
            ...brief(user), contact: user.contact, totalWins: Number(user.total_wins), referredBy: referrer ? referrer.player_id : null,
            hands: rows.map(h => ({ id: h.id, game: h.game, status: h.status, at: h.created_at, net: Number(h.net) }))
        });
    });

    router.get('/users/:playerId/ledger', async (req, res) => {
        const user = await findPlayer(db, req.params.playerId);
        const { rows } = await db.query(`SELECT * FROM ledger WHERE user_id = $1 AND id < $2 ORDER BY id DESC LIMIT ${PAGE + 1}`, [user.id, before(req)]);
        res.json(page(rows, l => ({ at: l.created_at, reason: l.reason, amount: Number(l.amount), balance: Number(l.balance_after), hand: l.hand_id })));
    });

    router.get('/hands/:id', async (req, res) => {
        const hand = isUuid(req.params.id) && (await db.query('SELECT * FROM hands WHERE id = $1', [req.params.id])).rows[0];
        if (!hand) throw new ApiError(404, 'Yeh hand nahi mila.');
        const { rows } = await db.query(
            'SELECT l.*, u.player_id, u.username FROM ledger l JOIN users u ON u.id = l.user_id WHERE l.hand_id = $1 ORDER BY l.id', [hand.id]);
        res.json({
            id: hand.id, game: hand.game, status: hand.status, stake: Number(hand.boot), at: hand.created_at, endedAt: hand.ended_at,
            detail: hand.status === 'open' ? null : hand.detail,
            chips: rows.map(l => ({ playerId: l.player_id, username: l.username, reason: l.reason, amount: Number(l.amount) }))
        });
    });

    // Players who keep meeting at the same tables. A hint to look closer, not proof of cheating.
    router.get('/suspicious', async (req, res) => {
        const { rows } = await db.query(
            `WITH played AS (
                 SELECT l.hand_id, l.user_id, sum(l.amount) AS net FROM ledger l JOIN hands h ON h.id = l.hand_id
                 WHERE h.game IN ${TABLE_GAMES} AND h.status = 'done' AND h.created_at > now() - interval '30 days'
                 GROUP BY l.hand_id, l.user_id),
             totals AS (SELECT user_id, count(*) AS hands FROM played GROUP BY user_id),
             pairs AS (
                 SELECT a.user_id AS a, b.user_id AS b, count(*) AS together, sum(a.net) AS net_a, sum(b.net) AS net_b
                 FROM played a JOIN played b ON b.hand_id = a.hand_id AND a.user_id < b.user_id
                 GROUP BY a.user_id, b.user_id HAVING count(*) >= 5)
             SELECT p.*, ua.player_id AS id_a, ua.username AS name_a, ub.player_id AS id_b, ub.username AS name_b,
                    100 * p.together / least(ta.hands, tb.hands) AS share,
                    coalesce(ua.referred_by = ub.id, false) OR coalesce(ub.referred_by = ua.id, false) AS referred
             FROM pairs p JOIN users ua ON ua.id = p.a JOIN users ub ON ub.id = p.b
             JOIN totals ta ON ta.user_id = p.a JOIN totals tb ON tb.user_id = p.b
             ORDER BY share DESC, together DESC LIMIT ${PAGE}`);
        res.json({
            rows: rows.map(r => ({
                players: [{ playerId: r.id_a, username: r.name_a, net: Number(r.net_a) }, { playerId: r.id_b, username: r.name_b, net: Number(r.net_b) }],
                together: Number(r.together), share: Math.floor(Number(r.share)), referred: r.referred
            }))
        });
    });

    router.get('/log', async (req, res) => {
        const { rows } = await db.query(
            `SELECT g.*, a.username AS admin, u.player_id FROM admin_log g JOIN admins a ON a.id = g.admin_id LEFT JOIN users u ON u.id = g.user_id
             WHERE g.id < $1 ORDER BY g.id DESC LIMIT ${PAGE + 1}`, [before(req)]);
        res.json(page(rows, g => ({ at: g.created_at, admin: g.admin, action: g.action, playerId: g.player_id, detail: g.detail })));
    });

    // ---------- Changing ----------
    function readReason(body) {
        const reason = text(body.reason).trim();
        if (reason.length < 3 || reason.length > 200) throw new ApiError(400, 'Reason likhein (3 se 200 characters).');
        return reason;
    }

    router.get('/games', async (req, res) => {
        await settings.load();
        res.json({ games: settings.list() });
    });
    router.post('/games/:game', async (req, res) => {
        const body = req.body || {};
        const { game } = req.params;
        if (!Object.hasOwn(GAMES, game)) throw new ApiError(404, 'Yeh game nahi mila.');
        const reason = readReason(body);
        const { open } = body;
        const maxBet = GAMES[game].bets ? body.maxBet : 0;
        const [least, most] = GAMES[game].bets || [0, 0];
        if (typeof open !== 'boolean' || !Number.isInteger(maxBet) || maxBet < least || maxBet > most) {
            throw new ApiError(400, `Sabse badi bet ₹${least} se ₹${most.toLocaleString('en-IN')} ke beech rakhein.`);
        }
        await settings.load();
        await settings.set(game, { open, maxBet }, tx => log(tx, req.admin.id, 'game', null, { game: GAMES[game].title, open, maxBet, reason }));
        res.json({ games: settings.list() });
    });

    router.post('/users/:playerId/status', async (req, res) => {
        const body = req.body || {};
        const reason = readReason(body);
        if (typeof body.blocked !== 'boolean') throw new ApiError(400, 'Galat request.');
        const status = body.blocked ? 'blocked' : 'active';
        const user = await db.tx(async tx => {
            const current = await findPlayer(tx, req.params.playerId, 'FOR UPDATE');
            if (current.status === status) return current;
            if (body.blocked) await tx.query('DELETE FROM sessions WHERE user_id = $1', [current.id]);
            await log(tx, req.admin.id, body.blocked ? 'block' : 'unblock', current.id, { reason });
            return (await tx.query('UPDATE users SET status = $2 WHERE id = $1 RETURNING *', [current.id, status])).rows[0];
        });
        const { realtime } = req.app.locals;
        if (body.blocked && realtime) await realtime.kick(String(user.id));
        res.json(brief(user));
    });

    router.post('/users/:playerId/chips', async (req, res) => {
        const body = req.body || {};
        const reason = readReason(body);
        const { id, amount } = body;
        if (!isUuid(id) || !Number.isInteger(amount) || amount === 0 || Math.abs(amount) > MAX_CHIPS) {
            throw new ApiError(400, `Chips 1 se ${MAX_CHIPS.toLocaleString('en-IN')} ke beech poore number mein dalein.`);
        }
        const user = await db.tx(async tx => {
            const current = await findPlayer(tx, req.params.playerId, 'FOR UPDATE');
            // The same request sent again changes nothing
            if ((await tx.query('SELECT 1 FROM ledger WHERE user_id = $1 AND request_id = $2', [current.id, id])).rows.length) return current;
            if (amount < 0) {
                if (Number(current.balance) + amount < 0) throw new ApiError(400, 'Player ke paas itne chips nahi hain.');
                // 3 Patti relies on the chips a player had when the hand started
                const playing = await tx.query("SELECT 1 FROM ledger l JOIN hands h ON h.id = l.hand_id WHERE l.user_id = $1 AND h.status = 'open' AND h.game IN " + TABLE_GAMES + ' LIMIT 1', [current.id]);
                if (playing.rows.length) throw new ApiError(409, 'Player abhi ek hand khel raha hai. Hand khatam hone par chips kam karein.');
            }
            const updated = (await tx.query('UPDATE users SET balance = balance + $2 WHERE id = $1 RETURNING *', [current.id, amount])).rows[0];
            await tx.query("INSERT INTO ledger (user_id, amount, balance_after, reason, request_id) VALUES ($1, $2, $3, 'admin', $4)",
                [current.id, amount, updated.balance, id]);
            await log(tx, req.admin.id, 'chips', current.id, { amount, balance: Number(updated.balance), reason });
            return updated;
        });
        res.json(brief(user));
    });

    return {
        router,
        // Returns a one-time code for creating an admin: when there is none yet, or when asked for (a forgotten password)
        async openSetup(always) {
            const { rows } = await db.query('SELECT 1 FROM admins LIMIT 1');
            if (always || !rows.length) setupCode = crypto.randomBytes(9).toString('base64url');
            return setupCode;
        }
    };
}

module.exports = { createAdmin };
