// Players and their finished games
import crypto from 'node:crypto';
import { Body, Controller, Get, Inject, Param, Query, UseGuards } from '@nestjs/common';
import { Admin, PostOk } from '../common/http';
import { DB, REALTIME } from '../common/tokens';
import { ApiError, hashToken, isUuid, text } from '../domain';
import type { Db, Realtime, Row } from '../domain';
import { AdminAccounts, AdminGuard, SecondFactorGuard } from './accounts.service';
import { before, findPlayer, page, PAGE, readReason } from './pages';
import { Needs } from './roles';

const MAX_CHIPS = 10000000; // per adjustment
const RESET_MINUTES = 30;
const TABLE_GAMES = "('teen_patti', 'rummy')";

const brief = (u: Row) => ({ playerId: u.player_id, username: u.username, status: u.status, balance: Number(u.balance), createdAt: u.created_at });

@Controller('api/admin')
@UseGuards(AdminGuard, SecondFactorGuard)
export class AdminPlayersController {
    constructor(@Inject(DB) private readonly db: Db, @Inject(REALTIME) private readonly realtime: Realtime, @Inject(AdminAccounts) private readonly accounts: AdminAccounts) {}

    // sort=chips: the richest players, one page only
    @Get('users')
    @Needs('support')
    async list(@Query() query: Row) {
        const like = `%${text(query.q).trim().slice(0, 100).replace(/[\\%_]/g, '\\$&')}%`;
        const { rows } = await this.db.query(
            `SELECT * FROM users WHERE id < $1 AND (player_id ILIKE $2 OR username ILIKE $2 OR contact ILIKE $2)
             AND ($3 = false OR status = 'blocked') ORDER BY ${query.sort === 'chips' ? 'balance DESC, ' : ''}id DESC LIMIT ${PAGE + 1}`, [before(query), like, query.blocked === '1']);
        return query.sort === 'chips' ? { rows: rows.slice(0, PAGE).map(brief), next: null } : page(rows, brief);
    }

    @Get('users/:playerId')
    @Needs('support')
    async one(@Param('playerId') playerId: string) {
        const user = await findPlayer(this.db, playerId);
        const referrer = user.referred_by && (await this.db.query('SELECT player_id FROM users WHERE id = $1', [user.referred_by])).rows[0];
        const { rows } = await this.db.query(
            `SELECT h.id, h.game, h.status, h.created_at, sum(l.amount) AS net FROM hands h JOIN ledger l ON l.hand_id = h.id
             WHERE l.user_id = $1 GROUP BY h.id ORDER BY h.created_at DESC LIMIT ${PAGE}`, [user.id]);
        const counts = (await this.db.query(
            `SELECT (SELECT count(*) FROM sessions WHERE user_id = $1 AND expires_at > now()) AS devices, (SELECT count(*) FROM users WHERE referred_by = $1) AS referred`, [user.id])).rows[0];
        const notes = (await this.db.query(
            `SELECT n.*, a.username AS admin FROM player_notes n JOIN admins a ON a.id = n.admin_id WHERE n.user_id = $1 ORDER BY n.id DESC LIMIT ${PAGE}`, [user.id])).rows;
        return {
            devices: Number(counts.devices), referred: Number(counts.referred), notes: notes.map(n => ({ at: n.created_at, admin: n.admin, text: n.text })),
            ...brief(user), contact: user.contact, totalWins: Number(user.total_wins), referredBy: referrer ? referrer.player_id : null,
            hands: rows.map(h => ({ id: h.id, game: h.game, status: h.status, at: h.created_at, net: Number(h.net) }))
        };
    }

    @Get('users/:playerId/ledger')
    @Needs('support')
    async ledger(@Param('playerId') playerId: string, @Query() query: Row) {
        const user = await findPlayer(this.db, playerId);
        const { rows } = await this.db.query(`SELECT * FROM ledger WHERE user_id = $1 AND id < $2 ORDER BY id DESC LIMIT ${PAGE + 1}`, [user.id, before(query)]);
        return page(rows, l => ({ at: l.created_at, reason: l.reason, amount: Number(l.amount), balance: Number(l.balance_after), hand: l.hand_id }));
    }

    // Rounds of all games, newest first. The cursor is the time in microseconds
    @Get('rounds')
    @Needs('support')
    async rounds(@Query() query: Row) {
        const player = text(query.player).trim();
        const least = Math.max(0, Math.trunc(Number(query.won)) || 0);
        const user = player ? await findPlayer(this.db, player.toUpperCase()) : null;
        const { rows } = await this.db.query(
            `SELECT h.id AS hand, h.game, h.status, h.created_at, (extract(epoch FROM h.created_at) * 1000000)::bigint AS id, x.*
             FROM hands h JOIN LATERAL (
                 SELECT count(DISTINCT l.user_id) AS players, -coalesce(sum(l.amount) FILTER (WHERE l.reason NOT LIKE '%\\_win'), 0) AS bet,
                        coalesce(sum(l.amount) FILTER (WHERE l.reason LIKE '%\\_win'), 0) AS won
                 FROM ledger l WHERE l.hand_id = h.id AND ($2::bigint IS NULL OR l.user_id = $2)) x ON x.players > 0 AND x.won >= $3
             WHERE h.created_at < to_timestamp(0) + $1 * interval '1 microsecond' AND h.created_at > now() - interval '90 days' AND ($4 = '' OR h.game = $4)
             AND ($2::bigint IS NULL OR h.id IN (SELECT hand_id FROM ledger WHERE user_id = $2))
             ORDER BY h.created_at DESC LIMIT ${PAGE + 1}`,
            [Math.min(before(query), (Date.now() + 86400000) * 1000), user && user.id, least, text(query.game)]);
        return page(rows, h => ({ id: h.hand, game: h.game, status: h.status, at: h.created_at, players: Number(h.players), bet: Number(h.bet), won: Number(h.won) }));
    }

    @Get('hands/:id')
    @Needs('support')
    async hand(@Param('id') id: string) {
        const hand = isUuid(id) && (await this.db.query('SELECT * FROM hands WHERE id = $1', [id])).rows[0];
        if (!hand) throw new ApiError(404, 'Yeh hand nahi mila.');
        const { rows } = await this.db.query(
            'SELECT l.*, u.player_id, u.username FROM ledger l JOIN users u ON u.id = l.user_id WHERE l.hand_id = $1 ORDER BY l.id', [hand.id]);
        return {
            id: hand.id, game: hand.game, status: hand.status, stake: Number(hand.boot), at: hand.created_at, endedAt: hand.ended_at,
            detail: hand.status === 'open' ? null : hand.detail,
            chips: rows.map(l => ({ playerId: l.player_id, username: l.username, reason: l.reason, amount: Number(l.amount) }))
        };
    }

    // Players who keep meeting at the same tables. A hint to look closer, not proof of cheating.
    @Get('suspicious')
    @Needs('manager')
    async suspicious() {
        const { rows } = await this.db.query(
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
        return {
            rows: rows.map(r => ({
                players: [{ playerId: r.id_a, username: r.name_a, net: Number(r.net_a) }, { playerId: r.id_b, username: r.name_b, net: Number(r.net_b) }],
                together: Number(r.together), share: Math.floor(Number(r.share)), referred: r.referred
            }))
        };
    }

    @PostOk('users/:playerId/notes')
    @Needs('support')
    async addNote(@Admin() admin: Row, @Param('playerId') playerId: string, @Body() body: Row = {}) {
        const note = text(body.text).trim();
        if (!note || note.length > 500) throw new ApiError(400, 'Note 1 se 500 characters ka likhein.');
        const user = await findPlayer(this.db, playerId);
        await this.db.query('INSERT INTO player_notes (user_id, admin_id, text) VALUES ($1, $2, $3)', [user.id, admin.id, note]);
        return { ok: true };
    }

    // For a lost phone: the password stays, every device has to log in again
    @PostOk('users/:playerId/logout')
    @Needs('support')
    async logoutDevices(@Admin() admin: Row, @Param('playerId') playerId: string, @Body() body: Row = {}) {
        const reason = readReason(body);
        const user = await this.db.tx(async tx => {
            const current = await findPlayer(tx, playerId, 'FOR UPDATE');
            await tx.query('DELETE FROM sessions WHERE user_id = $1', [current.id]);
            await this.accounts.log(tx, admin.id, 'logout_devices', current.id, { reason });
            return current;
        });
        await this.realtime.kick(String(user.id), 'logout');
        return { ok: true };
    }

    @PostOk('users/:playerId/status')
    @Needs('manager')
    async setStatus(@Admin() admin: Row, @Param('playerId') playerId: string, @Body() body: Row = {}) {
        const reason = readReason(body);
        if (typeof body.blocked !== 'boolean') throw new ApiError(400, 'Galat request.');
        const status = body.blocked ? 'blocked' : 'active';
        const user = await this.db.tx(async tx => {
            const current = await findPlayer(tx, playerId, 'FOR UPDATE');
            if (current.status === status) return current;
            if (body.blocked) await tx.query('DELETE FROM sessions WHERE user_id = $1', [current.id]);
            await this.accounts.log(tx, admin.id, body.blocked ? 'block' : 'unblock', current.id, { reason });
            return (await tx.query('UPDATE users SET status = $2 WHERE id = $1 RETURNING *', [current.id, status])).rows[0];
        });
        if (body.blocked) await this.realtime.kick(String(user.id));
        return brief(user);
    }

    // The player chooses the new password with this code, so no admin ever knows it
    @PostOk('users/:playerId/reset-code')
    @Needs('manager')
    async resetCode(@Admin() admin: Row, @Param('playerId') playerId: string, @Body() body: Row = {}) {
        const reason = readReason(body);
        const code = crypto.randomBytes(12).toString('hex');
        const expires = new Date(Date.now() + RESET_MINUTES * 60000);
        await this.db.tx(async tx => {
            const user = await findPlayer(tx, playerId, 'FOR UPDATE');
            if (user.status !== 'active') throw new ApiError(409, 'Yeh account block hai. Pehle unblock karein.');
            await tx.query(`INSERT INTO password_resets (user_id, code_hash, admin_id, expires_at) VALUES ($1, $2, $3, $4)
                ON CONFLICT (user_id) DO UPDATE SET code_hash = excluded.code_hash, admin_id = excluded.admin_id, expires_at = excluded.expires_at`,
                [user.id, hashToken(code), admin.id, expires.toISOString()]);
            await this.accounts.log(tx, admin.id, 'reset_code', user.id, { reason });
        });
        return { code, minutes: RESET_MINUTES };
    }

    @PostOk('users/:playerId/chips')
    @Needs('manager')
    async changeChips(@Admin() admin: Row, @Param('playerId') playerId: string, @Body() body: Row = {}) {
        const reason = readReason(body);
        const { id, amount } = body;
        if (!isUuid(id) || !Number.isInteger(amount) || amount === 0 || Math.abs(amount) > MAX_CHIPS) {
            throw new ApiError(400, `Chips 1 se ${MAX_CHIPS.toLocaleString('en-IN')} ke beech poore number mein dalein.`);
        }
        const user = await this.db.tx(async tx => {
            const current = await findPlayer(tx, playerId, 'FOR UPDATE');
            // The same request sent again changes nothing
            if ((await tx.query('SELECT 1 FROM ledger WHERE user_id = $1 AND request_id = $2', [current.id, id])).rows.length) return current;
            if (amount < 0) {
                if (Number(current.balance) + amount < 0) throw new ApiError(400, 'Player ke paas itne chips nahi hain.');
                // 3 Patti relies on the chips a player had when the hand started
                const playing = await tx.query(`SELECT 1 FROM ledger l JOIN hands h ON h.id = l.hand_id WHERE l.user_id = $1 AND h.status = 'open' AND h.game IN ${TABLE_GAMES} LIMIT 1`, [current.id]);
                if (playing.rows.length) throw new ApiError(409, 'Player abhi ek hand khel raha hai. Hand khatam hone par chips kam karein.');
            }
            const updated = (await tx.query('UPDATE users SET balance = balance + $2 WHERE id = $1 RETURNING *', [current.id, amount])).rows[0];
            await tx.query("INSERT INTO ledger (user_id, amount, balance_after, reason, request_id) VALUES ($1, $2, $3, 'admin', $4)",
                [current.id, amount, updated.balance, id]);
            await this.accounts.log(tx, admin.id, 'chips', current.id, { amount, balance: Number(updated.balance), reason });
            return updated;
        });
        return brief(user);
    }
}
