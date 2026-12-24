// Owners manage the other admins. No owner ever knows another admin's password: everybody sets it with a one-time code
import crypto from 'node:crypto';
import { Body, Controller, Get, Inject, Param, UseGuards } from '@nestjs/common';
import { Admin, PostOk } from '../common/http';
import { DB } from '../common/tokens';
import { ApiError, hashToken } from '../domain';
import type { Db, Row, Tx } from '../domain';
import { AdminAccounts, AdminGuard, readName, SecondFactorGuard } from './accounts.service';
import { readReason } from './pages';
import { ROLES } from './roles';

const INVITE_HOURS = 24;

@Controller('api/admin/team')
@UseGuards(AdminGuard, SecondFactorGuard)
export class AdminTeamController {
    constructor(@Inject(DB) private readonly db: Db, @Inject(AdminAccounts) private readonly accounts: AdminAccounts) {}

    // Owners change the team one at a time, so that two cannot remove each other at the same moment
    private change<T>(admin: Row, fn: (tx: Tx) => Promise<T>) {
        return this.db.tx(async tx => {
            const owners = (await tx.query("SELECT id FROM admins WHERE role = 'owner' AND active ORDER BY id FOR UPDATE")).rows;
            if (!owners.some(o => String(o.id) === String(admin.id))) throw new ApiError(403, 'Iske liye owner hona zaroori hai.');
            return fn(tx);
        });
    }

    @Get()
    async list() {
        const admins = (await this.db.query(
            `SELECT a.*, (SELECT max(g.created_at) FROM admin_log g WHERE g.admin_id = a.id AND g.action = 'login') AS last_login FROM admins a ORDER BY a.id`)).rows;
        const invites = (await this.db.query('SELECT username, role, expires_at FROM admin_invites WHERE expires_at > now() ORDER BY username')).rows;
        return {
            admins: admins.map(a => ({ username: a.username, role: a.role, active: a.active, secondFactor: !!a.totp_secret, lastLogin: a.last_login, createdAt: a.created_at })),
            invites: invites.map(i => ({ username: i.username, role: i.role, expiresAt: i.expires_at }))
        };
    }

    // For a new admin, and for one who lost the password or the phone
    @PostOk('invite')
    invite(@Admin() admin: Row, @Body() body: Row = {}) {
        const reason = readReason(body);
        const username = readName(body);
        if (!ROLES.includes(body.role)) throw new ApiError(400, 'Role chunein.');
        const code = crypto.randomBytes(12).toString('base64url');
        const expires = new Date(Date.now() + INVITE_HOURS * 3600000);
        return this.change(admin, async tx => {
            const existing = (await tx.query('SELECT role, active FROM admins WHERE username = $1', [username])).rows[0];
            if (existing && !existing.active) throw new ApiError(409, 'Ye admin band hai. Pehle chalu karein.');
            const role = existing ? existing.role : body.role;
            await tx.query(`INSERT INTO admin_invites (username, code_hash, role, expires_at) VALUES ($1, $2, $3, $4)
                ON CONFLICT (username) DO UPDATE SET code_hash = excluded.code_hash, role = excluded.role, expires_at = excluded.expires_at`,
                [username, hashToken(code), role, expires.toISOString()]);
            await this.accounts.log(tx, admin.id, 'invite', null, { username, role, reason });
            return { username, role, code, hours: INVITE_HOURS };
        });
    }

    @PostOk('invite/cancel')
    cancel(@Admin() admin: Row, @Body() body: Row = {}) {
        const username = readName(body);
        return this.change(admin, async tx => {
            const { rows } = await tx.query('DELETE FROM admin_invites WHERE username = $1 RETURNING username', [username]);
            if (rows.length) await this.accounts.log(tx, admin.id, 'invite_cancel', null, { username });
            return { ok: true };
        });
    }

    @PostOk(':username')
    set(@Admin() admin: Row, @Param('username') username: string, @Body() body: Row = {}) {
        const reason = readReason(body);
        const { role, active } = body;
        if (!ROLES.includes(role) || typeof active !== 'boolean') throw new ApiError(400, 'Galat request.');
        // So there is always an owner left
        if (username === admin.username) throw new ApiError(409, 'Apna role ya account khud nahi badal sakte. Doosre owner se karwayein.');
        return this.change(admin, async tx => {
            const { rows } = await tx.query('UPDATE admins SET role = $2, active = $3 WHERE username = $1 RETURNING id', [username, role, active]);
            if (!rows.length) throw new ApiError(404, 'Yeh admin nahi mila.');
            if (!active) {
                await tx.query('DELETE FROM admin_sessions WHERE admin_id = $1', [rows[0].id]);
                await tx.query('DELETE FROM admin_invites WHERE username = $1', [username]);
            }
            await this.accounts.log(tx, admin.id, 'team', null, { username, role, active, reason });
            return { ok: true };
        });
    }
}
