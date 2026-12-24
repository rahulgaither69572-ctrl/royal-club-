// HTTP API and static files
const crypto = require('crypto');
const path = require('path');
const express = require('express');
const { hashPassword, verifyPassword } = require('./passwords');
const { createBank } = require('./bank');
const coinFlip = require('./coinFlip');
const fairness = require('./fairness');
const { LIMBO } = require('../games/limboRules');
const { GEM_TEMPLE } = require('../games/gemTempleRules');
const { SKY_BUILDER } = require('../games/skyBuilderRules');
const { createSkyBuilder } = require('./skyBuilder');
const { STEP_GAMES } = require('../games/stepRules');
const { INSTANT_GAMES } = require('../games/instantRules');
const { createStepGames } = require('./stepGames');
const { GAMES, createSettings } = require('./settings');
const { createAdmin } = require('./admin');
const { addRewards } = require('./rewards');
const { ApiError, createLimiter, text, isUuid } = require('./http');
const { COOKIE, hashToken, readToken, findUser } = require('./sessions');

const ROOT = path.join(__dirname, '..');
const SESSION_DAYS = 30;
const START_CHIPS = 10000;
const REFERRAL_CHIPS = 2000;

// Email in lower case, or mobile as +<digits>. Returns null when it is neither.
function parseContact(value) {
    const raw = text(value).trim().toLowerCase();
    if (raw.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(raw)) return raw;
    const mobile = raw.replace(/[\s()-]/g, '');
    return /^\+[1-9]\d{7,14}$/.test(mobile) ? mobile : null;
}

function vipLevel(wins) {
    if (wins >= 100000) return 'VIP 5 👑';
    if (wins >= 50000) return 'VIP 4';
    if (wins >= 20000) return 'VIP 3';
    if (wins >= 5000) return 'VIP 2';
    return 'VIP 1';
}

const publicUser = row => ({
    playerId: row.player_id,
    username: row.username,
    mobile: row.contact,
    wallet: Number(row.balance),
    totalWins: Number(row.total_wins),
    vipLevel: vipLevel(Number(row.total_wins)),
    createdAt: row.created_at
});

function createApp(db, { secureCookies = process.env.NODE_ENV === 'production', trustProxy = process.env.TRUST_PROXY } = {}) {
    const app = express();
    app.disable('x-powered-by');
    // Number of proxies in front of the server, so that req.ip is the player's address
    if (trustProxy) app.set('trust proxy', Number(trustProxy));

    app.use((req, res, next) => {
        res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
        next();
    });

    const loginByIp = createLimiter(50, 15 * 60000);
    const loginByAccount = createLimiter(10, 15 * 60000);
    const registerByIp = createLimiter(20, 60 * 60000);
    const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/' };

    async function startSession(res, userId) {
        const token = crypto.randomBytes(32).toString('base64url');
        const expires = new Date(Date.now() + SESSION_DAYS * 86400000);
        await db.query('DELETE FROM sessions WHERE expires_at < now()');
        await db.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [hashToken(token), userId, expires.toISOString()]);
        res.cookie(COOKIE, token, { ...cookieOptions, expires });
    }

    async function requireUser(req, res, next) {
        req.user = await findUser(db, req.headers.cookie);
        if (!req.user) throw new ApiError(401, 'Pehle login karein.');
        next();
    }

    const api = express.Router();
    api.use((req, res, next) => {
        res.set('Cache-Control', 'no-store');
        // Browsers cannot send JSON to another site without its permission, which blocks forged requests
        if (req.method !== 'GET' && !req.is('application/json')) throw new ApiError(415, 'JSON request chahiye.');
        next();
    });
    api.use(express.json({ limit: '10kb' }));

    api.post('/register', async (req, res) => {
        const body = req.body || {};
        const username = text(body.username).normalize('NFKC').trim();
        const contact = parseContact(body.mobile);
        const password = text(body.password);
        const referral = text(body.referral).trim().toUpperCase();

        if (!/^[\p{L}\p{M}\p{N} ._-]{3,20}$/u.test(username)) {
            throw new ApiError(400, 'Username 3-20 letters ka ho, sirf letters, numbers, space, . _ - ke saath.');
        }
        if (/^rc-\d+$/i.test(username)) throw new ApiError(400, 'Username Player ID jaisa nahi ho sakta.');
        if (!contact) throw new ApiError(400, 'Valid email, ya country code ke saath mobile number dalein (jaise +44 7700 900123).');
        if (password.length < 8 || password.length > 128) throw new ApiError(400, 'Password 8 se 128 characters ka rakhein.');
        registerByIp.hit(req.ip);

        let referrer = null;
        if (referral) {
            referrer = (await db.query("SELECT id FROM users WHERE player_id = $1 AND status = 'active'", [referral])).rows[0];
            if (!referrer) throw new ApiError(400, 'Yeh referral code nahi mila. Nahi hai to khaali chhod dein.');
        }

        const passwordHash = await hashPassword(password);
        const chips = START_CHIPS + (referrer ? REFERRAL_CHIPS : 0);
        let user;
        for (let attempt = 0; !user; attempt++) {
            const playerId = `RC-${crypto.randomInt(100000, 1000000)}`;
            try {
                user = await db.tx(async tx => {
                    const { rows } = await tx.query(
                        `INSERT INTO users (player_id, username, contact, password_hash, balance, referred_by)
                         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
                        [playerId, username, contact, passwordHash, chips, referrer ? referrer.id : null]);
                    await tx.query("INSERT INTO ledger (user_id, amount, balance_after, reason) VALUES ($1, $2, $2, 'signup')", [rows[0].id, chips]);
                    return rows[0];
                });
            } catch (err) {
                if (err.code !== '23505') throw err; // 23505: unique value already used
                if (err.constraint !== 'users_player_id_key') {
                    throw new ApiError(409, 'Yeh username ya contact pehle se registered hai. Login karein.');
                }
                if (attempt >= 10) throw err;
            }
        }
        await startSession(res, user.id);
        res.status(201).json({ user: publicUser(user), bonusApplied: !!referrer });
    });

    let dummyHash;
    api.post('/login', async (req, res) => {
        const body = req.body || {};
        const identifier = text(body.identifier).normalize('NFKC').trim().toLowerCase().slice(0, 254);
        const password = text(body.password);
        if (!identifier || !password || password.length > 128) throw new ApiError(400, 'Player ID aur password dono dalein.');
        loginByIp.hit(req.ip);

        const { rows } = await db.query(
            'SELECT * FROM users WHERE lower(player_id) = $1 OR lower(username) = $1 OR contact = $2 LIMIT 1',
            [identifier, parseContact(identifier) || identifier]);
        const user = rows[0];
        const key = user ? `user:${user.id}` : `name:${identifier}`;
        loginByAccount.hit(key);

        // Do the same work and give the same answer whether or not the account exists
        dummyHash = dummyHash || hashPassword(crypto.randomUUID());
        const valid = await verifyPassword(password, user ? user.password_hash : await dummyHash);
        if (!user || !valid) throw new ApiError(401, 'Player ID ya password galat hai.');
        if (user.status !== 'active') throw new ApiError(403, 'Yeh account block hai. Support se baat karein.');

        loginByAccount.clear(key);
        await startSession(res, user.id);
        res.json({ user: publicUser(user) });
    });

    // A new password with a one-time code from an admin (server/admin.js). Every session of the account ends
    api.post('/reset-password', async (req, res) => {
        const body = req.body || {};
        const playerId = text(body.playerId).trim().toUpperCase();
        const code = text(body.code).trim().toLowerCase();
        const password = text(body.password);
        if (password.length < 8 || password.length > 128) throw new ApiError(400, 'Password 8 se 128 characters ka rakhein.');
        loginByIp.hit(req.ip);
        const passwordHash = await hashPassword(password);
        const user = await db.tx(async tx => {
            // Players are always locked before their other rows
            const current = (await tx.query("SELECT id FROM users WHERE player_id = $1 AND status = 'active' FOR UPDATE", [playerId])).rows[0];
            const used = current && (await tx.query(
                'DELETE FROM password_resets WHERE user_id = $1 AND code_hash = $2 AND expires_at > now() RETURNING admin_id', [current.id, hashToken(code)])).rows[0];
            if (!used) throw new ApiError(400, 'Player ID ya reset code galat hai, ya code purana ho gaya hai. Support se naya code lein.');
            await tx.query('DELETE FROM sessions WHERE user_id = $1', [current.id]);
            await tx.query("INSERT INTO admin_log (admin_id, action, user_id) VALUES ($1, 'reset_used', $2)", [used.admin_id, current.id]);
            return (await tx.query('UPDATE users SET password_hash = $2 WHERE id = $1 RETURNING *', [current.id, passwordHash])).rows[0];
        });
        const { realtime } = req.app.locals;
        if (realtime) await realtime.kick(String(user.id), 'password');
        loginByAccount.clear(`user:${user.id}`);
        await startSession(res, user.id);
        const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [user.id]); // leaving a game may have paid chips
        res.json({ user: publicUser(rows[0]) });
    });

    api.post('/logout', async (req, res) => {
        const token = readToken(req.headers.cookie);
        if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
        res.clearCookie(COOKIE, cookieOptions);
        res.json({ ok: true });
    });

    api.get('/me', requireUser, (req, res) => res.json({ user: publicUser(req.user) }));

    const bank = createBank(db);
    const settings = app.locals.settings = createSettings(db);
    api.use('/games', async (req, res, next) => {
        await settings.load();
        next();
    });
    const checkGame = (game, amount) => {
        const refusal = settings.refusal(game, amount);
        if (refusal) throw new ApiError(403, refusal);
    };
    api.get('/games', (req, res) => res.json({ games: settings.list() }));

    api.post('/games/coin-flip', requireUser, async (req, res) => {
        const { id, side, amount } = req.body || {};
        if (!isUuid(id) || !coinFlip.isValidBet(side, amount)) throw new ApiError(400, 'Galat bet.');
        checkGame('coin_flip', amount);
        const played = await bank.playInstant(id, 'coin_flip', req.user.id, amount, () => coinFlip.flip(side, amount));
        if (!played) throw new ApiError(400, 'Itne chips nahi hain.');
        const { detail, balance } = played;
        res.json({ side: detail.side, amount: detail.amount, result: detail.result, payout: detail.payout, balance });
    });

    // target is in hundredths: 200 means 2.00x
    api.post('/games/limbo', requireUser, async (req, res) => {
        const { id, target, amount } = req.body || {};
        if (!isUuid(id) || !Number.isInteger(amount) || amount < 10 || amount > 5000
            || !Number.isInteger(target) || target < LIMBO.MIN_TARGET || target > LIMBO.MAX_TARGET) throw new ApiError(400, 'Galat bet.');
        checkGame('limbo', amount);
        // Payouts are whole chips, so a tiny bet on a tiny target could win nothing at all
        if (LIMBO.payout(amount, target) <= amount) throw new ApiError(400, 'Is target par jeet 1 chip se kam hai. Target ya bet badhayein.');
        const played = await bank.playInstant(id, 'limbo', req.user.id, amount, async tx => {
            const round = await fairness.playRound(tx, req.user.id, (...seeds) => ({ result: LIMBO.resultFromHash(fairness.sha256(LIMBO.roundText(...seeds))) }));
            return { ...round, target, amount, payout: round.result >= target ? LIMBO.payout(amount, target) : 0 };
        });
        if (!played) throw new ApiError(400, 'Itne chips nahi hain.');
        const { detail, balance } = played;
        res.json({ target: detail.target, amount: detail.amount, result: detail.result, payout: detail.payout, nonce: detail.nonce, balance });
    });

    api.post('/games/gem-temple', requireUser, async (req, res) => {
        const { id, amount, extra } = req.body || {};
        if (!isUuid(id) || typeof extra !== 'boolean' || !Number.isInteger(amount) || amount % GEM_TEMPLE.MIN_BET !== 0
            || amount < GEM_TEMPLE.MIN_BET || amount > GEM_TEMPLE.MAX_BET) throw new ApiError(400, 'Galat bet.');
        checkGame('gem_temple', amount);
        const cost = GEM_TEMPLE.cost(amount, extra);
        const played = await bank.playInstant(id, 'gem_temple', req.user.id, cost, tx => fairness.playRound(tx, req.user.id,
            (...seeds) => ({ amount, extra, cost, ...GEM_TEMPLE.play(...seeds, amount, extra, fairness.sha256) })));
        if (!played) throw new ApiError(400, 'Itne chips nahi hain.');
        const { seed, player, ...spin } = played.detail;
        res.json({ ...spin, balance: played.balance });
    });

    const isAmount = amount => Number.isInteger(amount) && amount >= STEP_GAMES.MIN_BET && amount <= STEP_GAMES.MAX_BET;
    api.post('/games/dice', requireUser, async (req, res) => {
        const { id, amount, target, over } = req.body || {};
        if (!isUuid(id) || !isAmount(amount) || typeof over !== 'boolean' || !Number.isInteger(target) || target < 2 || target > 98) throw new ApiError(400, 'Galat bet.');
        checkGame('dice', amount);
        const prize = STEP_GAMES.payout(amount, STEP_GAMES.dice.multiplier(target, over));
        if (prize <= amount) throw new ApiError(400, 'Itne bade chance par jeet 1 chip se kam hai. Chance kam ya bet zyada karein.');
        const played = await bank.playInstant(id, 'dice', req.user.id, amount, tx => fairness.playRound(tx, req.user.id, (serverSeed, clientSeed, nonce) => {
            const result = STEP_GAMES.dice.roll({ serverSeed, clientSeed, nonce }, fairness.sha256);
            return { amount, target, over, result, payout: STEP_GAMES.dice.wins(result, target, over) ? prize : 0 };
        }));
        if (!played) throw new ApiError(400, 'Itne chips nahi hain.');
        const { seed, player, ...roll } = played.detail;
        res.json({ ...roll, balance: played.balance });
    });

    // Andar Bahar, Fortune Gems, Wheel Out and Scratch & Win
    api.post('/games/play/:game', requireUser, async (req, res) => {
        const { game } = req.params;
        if (!INSTANT_GAMES.has(game)) throw new ApiError(404, 'Yeh game nahi mila.');
        const { id } = req.body || {};
        const bet = isUuid(id) && INSTANT_GAMES[game].parse(req.body);
        if (!bet) throw new ApiError(400, 'Galat bet.');
        checkGame(game, bet.amount);
        const played = await bank.playInstant(id, game, req.user.id, bet.amount, tx => fairness.playRound(tx, req.user.id, (serverSeed, clientSeed, nonce) => {
            const result = INSTANT_GAMES.play(game, { serverSeed, clientSeed, nonce }, bet, fairness.sha256);
            // In Andar Bahar the bet belongs to the joker that was shown. Throwing here undoes everything
            if (bet.joker !== undefined && bet.joker !== result.joker) throw new ApiError(409, 'Joker badal gaya hai. Naya joker dekhkar dobara Deal karein.');
            return { ...bet, ...result };
        }));
        if (!played) throw new ApiError(400, 'Itne chips nahi hain.');
        const { seed, player, ...round } = played.detail;
        res.json({ ...round, balance: played.balance });
    });
    // The joker of the player's next round. It says nothing about the cards after it
    api.get('/games/andar-bahar', requireUser, async (req, res) => {
        res.json(await withPlayerLock(req.user.id, tx => fairness.peek(tx, req.user.id, (serverSeed, clientSeed, nonce) => (
            { joker: INSTANT_GAMES.andar_bahar.joker(INSTANT_GAMES.random('andar_bahar', { serverSeed, clientSeed, nonce }, fairness.sha256)) }))));
    });

    // Mines, Chicken Road, Tower Rush and Balloon Mania
    const steps = createStepGames(db, bank);
    api.use('/games/rounds/:game', requireUser, (req, res, next) => {
        if (!STEP_GAMES.has(req.params.game)) throw new ApiError(404, 'Yeh game nahi mila.');
        next();
    });
    api.get('/games/rounds/:game', async (req, res) => res.json({ round: await steps.open(req.user.id, req.params.game) }));
    api.post('/games/rounds/:game/start', async (req, res) => {
        const { game } = req.params;
        const { id, amount, option, choice } = req.body || {};
        if (!isUuid(id) || !isAmount(amount) || !STEP_GAMES[game].isOption(option)
            || (choice !== null && !STEP_GAMES[game].isChoice(choice, [], option))) throw new ApiError(400, 'Galat bet.');
        checkGame(game, amount);
        const played = await steps.start(req.user.id, game, { id, amount, option, choice });
        if (!played) throw new ApiError(400, 'Itne chips nahi hain.');
        res.json(played);
    });
    api.post('/games/rounds/:game/step', async (req, res) => {
        const { id, steps: seen, choice } = req.body || {};
        const played = isUuid(id) && Number.isInteger(seen) ? await steps.step(req.user.id, req.params.game, { id, steps: seen, choice }) : null;
        if (played === undefined) throw new ApiError(400, 'Yeh nahi chun sakte.');
        if (!played) throw new ApiError(404, 'Yeh round nahi mila.');
        res.json(played);
    });
    api.post('/games/rounds/:game/cash-out', async (req, res) => {
        const { id } = req.body || {};
        const played = isUuid(id) && await steps.cashOut(req.user.id, req.params.game, id);
        if (!played) throw new ApiError(404, 'Yeh round nahi mila.');
        res.json(played);
    });

    const sky = createSkyBuilder(db, bank);
    api.get('/games/sky-builder', requireUser, async (req, res) => res.json(await sky.overview(req.user.id)));
    api.post('/games/sky-builder/start', requireUser, async (req, res) => {
        const { id, amount, boost, bonus } = req.body || {};
        if (!isUuid(id) || typeof boost !== 'boolean' || typeof bonus !== 'boolean' || !Number.isInteger(amount)
            || amount < SKY_BUILDER.MIN_BET || amount > SKY_BUILDER.MAX_BET) throw new ApiError(400, 'Galat bet.');
        checkGame('sky_builder', amount);
        const played = await sky.start(req.user.id, { id, amount, boost, bonus });
        if (!played) throw new ApiError(400, 'Itne chips nahi hain.');
        res.json(played);
    });
    api.post('/games/sky-builder/build', requireUser, async (req, res) => {
        const { id, floors } = req.body || {};
        const played = isUuid(id) && Number.isInteger(floors) && await sky.build(req.user.id, id, floors);
        if (!played) throw new ApiError(404, 'Yeh round nahi mila.');
        res.json(played);
    });
    api.post('/games/sky-builder/cash-out', requireUser, async (req, res) => {
        const { id } = req.body || {};
        const played = isUuid(id) && await sky.cashOut(req.user.id, id);
        if (!played) throw new ApiError(404, 'Yeh round nahi mila.');
        res.json(played);
    });

    // Games that use the player's seeds. A pair of seeds is shared by all of them
    const seedGame = value => (['gem_temple', 'sky_builder', 'dice'].includes(value) || STEP_GAMES.has(value) || INSTANT_GAMES.has(value) ? value : 'limbo');
    const withPlayerLock = (userId, fn) => db.tx(async tx => {
        await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
        return fn(tx);
    });
    api.get('/fair', requireUser, async (req, res) => {
        res.json(await withPlayerLock(req.user.id, tx => fairness.describe(tx, req.user.id, seedGame(req.query.game))));
    });
    api.post('/fair/rotate', requireUser, async (req, res) => {
        const { clientSeed } = req.body || {};
        if (!fairness.isValidClientSeed(clientSeed)) throw new ApiError(400, 'Client seed 1-64 letters, numbers, _ ya - ka ho.');
        res.json(await withPlayerLock(req.user.id, async tx => {
            const open = await fairness.rotate(tx, req.user.id, clientSeed);
            if (open) throw new ApiError(409, `Pehle apna chalu ${GAMES[open].title} round poora karein, phir seeds badlein.`);
            return fairness.describe(tx, req.user.id, seedGame(req.body.game));
        }));
    });

    addRewards(api, db, bank, requireUser);

    const admin = createAdmin(db, { secureCookies, settings });
    app.locals.openAdminSetup = admin.openSetup;
    api.use('/admin', admin.router);

    api.use((req, res) => res.status(404).json({ error: 'Not found' }));
    api.use((err, req, res, next) => {
        if (res.headersSent) return next(err);
        const status = err.status || 500;
        if (status >= 500) console.error(err);
        const message = err instanceof ApiError ? err.message : status < 500 ? 'Galat request.' : 'Server mein dikkat hai. Thodi der baad try karein.';
        res.status(status).json({ error: message });
    });
    app.use('/api', api);

    // Only these files are public. Never serve the whole folder: it holds server code and data.
    app.use('/js', express.static(path.join(ROOT, 'js')));
    app.use('/games', express.static(path.join(ROOT, 'games')));
    app.use('/admin', (req, res, next) => {
        res.set({
            'Content-Security-Policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; form-action 'self'",
            'X-Robots-Tag': 'noindex'
        });
        next();
    }, express.static(path.join(ROOT, 'admin')));
    app.get('/style.css', (req, res) => res.sendFile('style.css', { root: ROOT }));
    app.get(['/', '/index.html'], (req, res) => res.sendFile('index.html', { root: ROOT }));
    return app;
}

module.exports = { createApp };
