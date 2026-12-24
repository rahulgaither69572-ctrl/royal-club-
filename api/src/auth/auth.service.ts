// Player accounts and sessions
import crypto from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { CookieOptions, Response } from 'express';
import { DB, OPTIONS, REALTIME, SETTINGS } from '../common/tokens';
import type { ServerOptions } from '../common/tokens';
import { RateLimits } from '../common/rate-limits';
import type { Limiter } from '../common/rate-limits';
import { ApiError, COOKIE, hashPassword, hashToken, readToken, text, verifyPassword } from '../domain';
import type { Db, Realtime, Row, Settings } from '../domain';

const SESSION_DAYS = 30;

// Email in lower case, or mobile as +<digits>. Returns null when it is neither.
function parseContact(value: unknown): string | null {
    const raw = text(value).trim().toLowerCase();
    if (raw.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(raw)) return raw;
    const mobile = raw.replace(/[\s()-]/g, '');
    return /^\+[1-9]\d{7,14}$/.test(mobile) ? mobile : null;
}

function vipLevel(wins: number) {
    if (wins >= 100000) return 'VIP 5 👑';
    if (wins >= 50000) return 'VIP 4';
    if (wins >= 20000) return 'VIP 3';
    if (wins >= 5000) return 'VIP 2';
    return 'VIP 1';
}

export const publicUser = (row: Row) => ({
    playerId: row.player_id,
    username: row.username,
    mobile: row.contact,
    wallet: Number(row.balance),
    totalWins: Number(row.total_wins),
    vipLevel: vipLevel(Number(row.total_wins)),
    createdAt: row.created_at
});

function checkPassword(password: string) {
    if (password.length < 8 || password.length > 128) throw new ApiError(400, 'Password 8 se 128 characters ka rakhein.');
}

@Injectable()
export class AuthService {
    private readonly cookieOptions: CookieOptions;
    private readonly loginByIp: Limiter;
    private readonly loginByAccount: Limiter;
    private readonly registerByIp: Limiter;
    private dummyHash?: Promise<string>;

    constructor(@Inject(DB) private readonly db: Db, @Inject(OPTIONS) options: ServerOptions, @Inject(REALTIME) private readonly realtime: Realtime,
        @Inject(SETTINGS) private readonly settings: Settings, @Inject(RateLimits) limits: RateLimits) {
        this.cookieOptions = { httpOnly: true, sameSite: 'lax', secure: options.secureCookies, path: '/' };
        this.loginByIp = limits.create('login-ip', 50, 15 * 60000);
        this.loginByAccount = limits.create('login-account', 10, 15 * 60000);
        this.registerByIp = limits.create('register-ip', 20, 60 * 60000);
    }

    private async startSession(res: Response, userId: string) {
        const token = crypto.randomBytes(32).toString('base64url');
        const expires = new Date(Date.now() + SESSION_DAYS * 86400000);
        await this.db.query('DELETE FROM sessions WHERE expires_at < now()');
        await this.db.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [hashToken(token), userId, expires.toISOString()]);
        res.cookie(COOKIE, token, { ...this.cookieOptions, expires });
    }

    async register(body: Row, ip: string, res: Response) {
        const { register, signupChips, referralChips } = this.settings.club();
        if (!register) throw new ApiError(403, 'Naye accounts abhi band hain. Thodi der baad try karein.');
        const username = text(body.username).normalize('NFKC').trim();
        const contact = parseContact(body.mobile);
        const password = text(body.password);
        const referral = text(body.referral).trim().toUpperCase();

        if (!/^[\p{L}\p{M}\p{N} ._-]{3,20}$/u.test(username)) {
            throw new ApiError(400, 'Username 3-20 letters ka ho, sirf letters, numbers, space, . _ - ke saath.');
        }
        if (/^rc-\d+$/i.test(username)) throw new ApiError(400, 'Username Player ID jaisa nahi ho sakta.');
        if (!contact) throw new ApiError(400, 'Valid email, ya country code ke saath mobile number dalein (jaise +44 7700 900123).');
        checkPassword(password);
        await this.registerByIp.hit(ip);

        let referrer: Row | null = null;
        if (referral) {
            referrer = (await this.db.query("SELECT id FROM users WHERE player_id = $1 AND status = 'active'", [referral])).rows[0];
            if (!referrer) throw new ApiError(400, 'Yeh referral code nahi mila. Nahi hai to khaali chhod dein.');
        }

        const passwordHash = await hashPassword(password);
        const chips = signupChips + (referrer ? referralChips : 0);
        let user: Row | undefined;
        for (let attempt = 0; !user; attempt++) {
            const playerId = `RC-${crypto.randomInt(100000, 1000000)}`;
            try {
                user = await this.db.tx(async tx => {
                    const { rows } = await tx.query(
                        `INSERT INTO users (player_id, username, contact, password_hash, balance, referred_by)
                         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
                        [playerId, username, contact, passwordHash, chips, referrer ? referrer.id : null]);
                    await tx.query("INSERT INTO ledger (user_id, amount, balance_after, reason) VALUES ($1, $2, $2, 'signup')", [rows[0].id, chips]);
                    return rows[0];
                });
            } catch (err: any) {
                if (err.code !== '23505') throw err; // 23505: unique value already used
                if (err.constraint !== 'users_player_id_key') {
                    throw new ApiError(409, 'Yeh username ya contact pehle se registered hai. Login karein.');
                }
                if (attempt >= 10) throw err;
            }
        }
        await this.startSession(res, user.id);
        return { user: publicUser(user), bonus: referrer ? referralChips : 0 };
    }

    async login(body: Row, ip: string, res: Response) {
        const identifier = text(body.identifier).normalize('NFKC').trim().toLowerCase().slice(0, 254);
        const password = text(body.password);
        if (!identifier || !password || password.length > 128) throw new ApiError(400, 'Player ID aur password dono dalein.');
        await this.loginByIp.hit(ip);

        const { rows } = await this.db.query(
            'SELECT * FROM users WHERE lower(player_id) = $1 OR lower(username) = $1 OR contact = $2 LIMIT 1',
            [identifier, parseContact(identifier) || identifier]);
        const user = rows[0];
        const key = user ? `user:${user.id}` : `name:${identifier}`;
        await this.loginByAccount.hit(key);

        // Do the same work and give the same answer whether or not the account exists
        this.dummyHash ||= hashPassword(crypto.randomUUID());
        const valid = await verifyPassword(password, user ? user.password_hash : await this.dummyHash);
        if (!user || !valid) throw new ApiError(401, 'Player ID ya password galat hai.');
        if (user.status !== 'active') throw new ApiError(403, 'Yeh account block hai. Support se baat karein.');

        await this.loginByAccount.clear(key);
        await this.startSession(res, user.id);
        return { user: publicUser(user) };
    }

    // A new password with a one-time code from an admin (admin/players.controller.ts). Every session of the account ends
    async resetPassword(body: Row, ip: string, res: Response) {
        const playerId = text(body.playerId).trim().toUpperCase();
        const code = text(body.code).trim().toLowerCase();
        const password = text(body.password);
        checkPassword(password);
        await this.loginByIp.hit(ip);
        const passwordHash = await hashPassword(password);
        const id = await this.db.tx(async tx => {
            // Players are always locked before their other rows
            const current = (await tx.query("SELECT id FROM users WHERE player_id = $1 AND status = 'active' FOR UPDATE", [playerId])).rows[0];
            const used = current && (await tx.query(
                'DELETE FROM password_resets WHERE user_id = $1 AND code_hash = $2 AND expires_at > now() RETURNING admin_id', [current.id, hashToken(code)])).rows[0];
            if (!used) throw new ApiError(400, 'Player ID ya reset code galat hai, ya code purana ho gaya hai. Support se naya code lein.');
            await tx.query('DELETE FROM sessions WHERE user_id = $1', [current.id]);
            await tx.query("INSERT INTO admin_log (admin_id, action, user_id) VALUES ($1, 'reset_used', $2)", [used.admin_id, current.id]);
            await tx.query('UPDATE users SET password_hash = $2 WHERE id = $1', [current.id, passwordHash]);
            return current.id as string;
        });
        await this.realtime.kick(String(id), 'password');
        await this.loginByAccount.clear(`user:${id}`);
        await this.startSession(res, id);
        const { rows } = await this.db.query('SELECT * FROM users WHERE id = $1', [id]); // leaving a game may have paid chips
        return { user: publicUser(rows[0]) };
    }

    async logout(cookieHeader: string | undefined, res: Response) {
        const token = readToken(cookieHeader);
        if (token) await this.db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
        res.clearCookie(COOKIE, this.cookieOptions);
        return { ok: true };
    }
}
