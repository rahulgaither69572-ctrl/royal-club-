// Admin accounts: sessions, the one-time setup code, the second factor, and the log of what admins do
import crypto from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import type { AdminRequest } from '../common/http';
import { RateLimits } from '../common/rate-limits';
import type { Limiter } from '../common/rate-limits';
import { DB, OPTIONS } from '../common/tokens';
import type { ServerOptions } from '../common/tokens';
import { ApiError, hashPassword, hashToken, qrCode, text, totp, verifyPassword } from '../domain';
import type { Db, Row, Tx } from '../domain';
import { reaches, ROLE } from './roles';
import type { Role } from './roles';

const COOKIE = 'rc_admin';
const SESSION_HOURS = 8;
const BACKUP_CODES = 10;

const readToken = (req: Request) => /(?:^|;\s*)rc_admin=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
export function readName(body: Row) {
    const username = text(body.username).trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw new ApiError(400, 'Username 3-30 characters ka ho: a-z, 0-9, . _ -');
    return username;
}

@Injectable()
export class AdminAccounts {
    private readonly cookieOptions: CookieOptions;
    private readonly loginByIp: Limiter;
    private readonly loginByAccount: Limiter;
    private readonly codeByAccount: Limiter; // only reached with the right password
    private setupCode: string | null = null;
    private dummyHash?: Promise<string>;

    constructor(@Inject(DB) private readonly db: Db, @Inject(OPTIONS) options: ServerOptions, @Inject(RateLimits) limits: RateLimits) {
        this.cookieOptions = { httpOnly: true, sameSite: 'strict', secure: options.secureCookies, path: '/api/admin' };
        this.loginByIp = limits.create('admin-ip', 10, 15 * 60000);
        this.loginByAccount = limits.create('admin-account', 30, 15 * 60000);
        this.codeByAccount = limits.create('admin-code', 5, 15 * 60000);
    }

    log(tx: Tx, adminId: string, action: string, userId: string | null = null, detail: Row = {}) {
        return tx.query('INSERT INTO admin_log (admin_id, action, user_id, detail) VALUES ($1, $2, $3, $4)', [adminId, action, userId, JSON.stringify(detail)]);
    }

    // Returns a one-time code for creating an admin: when there is none yet, or when asked for (a forgotten password)
    async openSetup(always: boolean) {
        const { rows } = await this.db.query('SELECT 1 FROM admins LIMIT 1');
        if (always || !rows.length) this.setupCode = crypto.randomBytes(9).toString('base64url');
        return this.setupCode;
    }

    async find(req: Request): Promise<Row | null> {
        const token = readToken(req);
        if (!token) return null;
        const { rows } = await this.db.query(
            'SELECT a.id, a.username, a.role, a.totp_secret FROM admin_sessions s JOIN admins a ON a.id = s.admin_id WHERE s.token_hash = $1 AND s.expires_at > now() AND a.active', [hashToken(token)]);
        return rows[0] || null;
    }

    private async startSession(res: Response, adminId: string, action: string) {
        const token = crypto.randomBytes(32).toString('base64url');
        const expires = new Date(Date.now() + SESSION_HOURS * 3600000);
        await this.db.tx(async tx => {
            await tx.query('DELETE FROM admin_sessions WHERE expires_at < now()');
            await tx.query('INSERT INTO admin_sessions VALUES ($1, $2, $3)', [hashToken(token), adminId, expires.toISOString()]);
            await this.log(tx, adminId, action);
        });
        res.cookie(COOKIE, token, { ...this.cookieOptions, expires });
    }

    // Uses up a code of the authenticator app or a backup code. Returns which one it was, or null if it is wrong.
    private async useCode(admin: Row, value: unknown) {
        const code = text(value).replace(/[\s-]/g, '').toLowerCase().slice(0, 64);
        const step = totp.findStep(admin.totp_secret, code);
        if (step !== null) {
            const { rows } = await this.db.query('UPDATE admins SET totp_last = $2 WHERE id = $1 AND totp_last < $2 RETURNING id', [admin.id, step]);
            return rows.length ? 'app' : null;
        }
        const { rows } = await this.db.query('DELETE FROM admin_backup_codes WHERE admin_id = $1 AND code_hash = $2 RETURNING admin_id', [admin.id, hashToken(code)]);
        return rows.length ? 'backup' : null;
    }
    private async checkCode(admin: Row, value: unknown) {
        await this.codeByAccount.hit(String(admin.id));
        const used = await this.useCode(admin, value);
        if (!used) {
            await this.log(this.db, admin.id, 'code_failed');
            throw new ApiError(403, 'Code galat hai ya pehle use ho chuka hai. App ka naya code dalein.');
        }
        await this.codeByAccount.clear(String(admin.id));
        if (used === 'backup') await this.log(this.db, admin.id, 'backup_code');
    }

    async session(req: Request) {
        const admin = await this.find(req);
        return { username: admin && admin.username, role: admin && admin.role, setup: !!this.setupCode, needs2fa: !!admin && !admin.totp_secret };
    }

    // Creates an admin with a one-time code, or gives an existing one a new password. The code comes from the server's
    // terminal and makes an owner, or from an owner (team.controller.ts) and then fits one username only.
    // The authenticator app is connected again, which also helps after losing the phone
    async setup(body: Row, ip: string, res: Response) {
        await this.loginByIp.hit(ip);
        const username = readName(body);
        const password = text(body.password);
        const given = hashToken(text(body.code).trim());
        const code = this.setupCode;
        const fromServer = !!code && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(hashToken(code)));
        const invited = 'FROM admin_invites WHERE username = $1 AND code_hash = $2 AND expires_at > now()';
        if (!fromServer && !(await this.db.query(`SELECT 1 ${invited}`, [username, given])).rows.length) {
            throw new ApiError(403, 'Code ya username galat hai, ya code purana ho gaya hai.');
        }
        if (password.length < 12 || password.length > 128) throw new ApiError(400, 'Admin password 12 se 128 characters ka rakhein.');
        if (fromServer) this.setupCode = null; // works once, also for two requests at the same time
        let role = 'owner';
        try {
            const hash = await hashPassword(password);
            const id = await this.db.tx(async tx => {
                if (!fromServer) {
                    const invite = (await tx.query(`DELETE ${invited} RETURNING role`, [username, given])).rows[0];
                    if (!invite) throw new ApiError(403, 'Yeh code use ho chuka hai.');
                    role = invite.role;
                }
                const { rows } = await tx.query(
                    `INSERT INTO admins (username, password_hash, role) VALUES ($1, $2, $3)
                     ON CONFLICT (username) DO UPDATE SET password_hash = excluded.password_hash, totp_secret = NULL, totp_new = NULL,
                         role = CASE WHEN $4 THEN 'owner' ELSE admins.role END, active = admins.active OR $4 RETURNING id, role, active`, [username, hash, role, fromServer]);
                if (!rows[0].active) throw new ApiError(403, 'Yeh account band hai.');
                role = rows[0].role;
                await tx.query('DELETE FROM admin_sessions WHERE admin_id = $1', [rows[0].id]);
                await tx.query('DELETE FROM admin_backup_codes WHERE admin_id = $1', [rows[0].id]);
                return rows[0].id as string;
            });
            await this.codeByAccount.clear(String(id));
            await this.loginByIp.clear(ip);
            await this.startSession(res, id, 'setup');
        } catch (err) {
            if (fromServer) this.setupCode = code;
            throw err;
        }
        return { username, role, needs2fa: true };
    }

    async login(body: Row, ip: string, res: Response) {
        const username = text(body.username).trim().toLowerCase().slice(0, 30);
        const password = text(body.password).slice(0, 129);
        await this.loginByIp.hit(ip);
        await this.loginByAccount.hit(username);
        const admin = (await this.db.query('SELECT * FROM admins WHERE username = $1', [username])).rows[0];
        // The same work and answer whether or not the account exists
        this.dummyHash ||= hashPassword(crypto.randomUUID());
        const valid = await verifyPassword(password, admin ? admin.password_hash : await this.dummyHash);
        if (!admin || !valid) {
            if (admin) await this.log(this.db, admin.id, 'login_failed');
            throw new ApiError(401, 'Username ya password galat hai.');
        }
        if (!admin.active) throw new ApiError(403, 'Yeh account band hai. Owner se baat karein.');
        if (admin.totp_secret) {
            if (!text(body.code)) return { needsCode: true };
            await this.checkCode(admin, body.code);
        }
        await this.loginByIp.clear(ip);
        await this.loginByAccount.clear(username);
        await this.startSession(res, admin.id, 'login');
        return { username, role: admin.role, needs2fa: !admin.totp_secret };
    }

    async logout(req: Request, res: Response) {
        const token = readToken(req);
        if (token) await this.db.query('DELETE FROM admin_sessions WHERE token_hash = $1', [hashToken(token)]);
        res.clearCookie(COOKIE, this.cookieOptions);
        return { ok: true };
    }

    // Step 1: a new secret. To replace an app that is already connected, a code of that app or a backup code is needed
    async startSecondFactor(admin: Row, code: unknown) {
        if (admin.totp_secret) await this.checkCode(admin, code);
        const secret = totp.newSecret();
        await this.db.query('UPDATE admins SET totp_new = $2 WHERE id = $1', [admin.id, secret]);
        return { secret, qr: qrCode(totp.uri(secret, admin.username)) };
    }

    // Step 2: a code of the new app shows that it works. The backup codes are shown only this once
    async enableSecondFactor(req: AdminRequest, value: unknown) {
        const { admin } = req;
        await this.codeByAccount.hit(String(admin.id));
        const code = text(value).replace(/\s/g, '');
        const codes = Array.from({ length: BACKUP_CODES }, () => crypto.randomBytes(6).toString('hex'));
        await this.db.tx(async tx => {
            const { totp_new: secret } = (await tx.query('SELECT totp_new FROM admins WHERE id = $1 FOR UPDATE', [admin.id])).rows[0];
            if (!secret) throw new ApiError(409, 'Pehle naya QR code banayein.');
            const step = totp.findStep(secret, code);
            if (step === null) throw new ApiError(400, 'Code match nahi hua. App ka naya code dalein, aur phone ka time sahi rakhein.');
            await tx.query('UPDATE admins SET totp_secret = $2, totp_last = $3, totp_new = NULL WHERE id = $1', [admin.id, secret, step]);
            await tx.query('DELETE FROM admin_backup_codes WHERE admin_id = $1', [admin.id]);
            await tx.query('INSERT INTO admin_backup_codes SELECT $1, unnest($2::text[])', [admin.id, codes.map(hashToken)]);
            await tx.query('DELETE FROM admin_sessions WHERE admin_id = $1 AND token_hash <> $2', [admin.id, hashToken(readToken(req)!)]);
            await this.log(tx, admin.id, '2fa');
        });
        await this.codeByAccount.clear(String(admin.id));
        return { codes };
    }

    async backupCodesLeft(admin: Row) {
        const { rows } = await this.db.query('SELECT count(*) AS n FROM admin_backup_codes WHERE admin_id = $1', [admin.id]);
        return { backupCodes: Number(rows[0].n) };
    }
}

// A logged-in admin
@Injectable()
export class AdminGuard implements CanActivate {
    constructor(@Inject(AdminAccounts) private readonly accounts: AdminAccounts) {}
    async canActivate(context: ExecutionContext) {
        const req = context.switchToHttp().getRequest<AdminRequest>();
        const admin = await this.accounts.find(req);
        if (!admin) throw new ApiError(401, 'Admin login karein.');
        req.admin = admin;
        return true;
    }
}

// Without the second factor nothing else is open, and then only what the admin's role allows. Comes after AdminGuard
@Injectable()
export class SecondFactorGuard implements CanActivate {
    canActivate(context: ExecutionContext) {
        const { admin } = context.switchToHttp().getRequest<AdminRequest>();
        if (!admin.totp_secret) throw new ApiError(403, 'Pehle authenticator app jodein.');
        const needed: Role = Reflect.getMetadata(ROLE, context.getHandler()) ?? Reflect.getMetadata(ROLE, context.getClass()) ?? 'owner';
        if (!reaches(admin.role, needed)) throw new ApiError(403, 'Aapke role mein iski permission nahi hai.');
        return true;
    }
}
