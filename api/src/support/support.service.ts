// One conversation between each player and the team
import { Inject, Injectable } from '@nestjs/common';
import { DB } from '../common/tokens';
import { ApiError, text } from '../domain';
import type { Db, Row } from '../domain';

const SHOWN = 100; // the newest messages of a conversation

@Injectable()
export class Support {
    constructor(@Inject(DB) private readonly db: Db) {}

    async messages(userId: string) {
        const { rows } = await this.db.query(
            'SELECT m.*, a.username AS admin FROM support_messages m LEFT JOIN admins a ON a.id = m.admin_id WHERE m.user_id = $1 ORDER BY m.id DESC LIMIT $2', [userId, SHOWN]);
        return rows.reverse().map(m => ({ id: Number(m.id), at: m.created_at, admin: m.admin as string | null, text: m.text as string }));
    }

    // adminId is null for the player's own message
    async write(userId: string, adminId: string | null, value: unknown) {
        const message = text(value).trim();
        if (!message || message.length > 1000) throw new ApiError(400, 'Message 1 se 1000 characters ka likhein.');
        await this.db.tx(async tx => {
            // The thread is locked first, so "done" cannot miss a message that comes at the same moment
            await tx.query(`INSERT INTO support_threads (user_id, waiting, unread) VALUES ($1, $2, $3)
                ON CONFLICT (user_id) DO UPDATE SET waiting = excluded.waiting, unread = excluded.unread, updated_at = now()`, [userId, !adminId, !!adminId]);
            await tx.query('INSERT INTO support_messages (user_id, admin_id, text) VALUES ($1, $2, $3)', [userId, adminId, message]);
        });
    }

    async hasUnread(userId: string) {
        return (await this.db.query('SELECT 1 FROM support_threads WHERE user_id = $1 AND unread', [userId])).rows.length > 0;
    }
    async markRead(userId: string) { await this.db.query('UPDATE support_threads SET unread = false WHERE user_id = $1 AND unread', [userId]); }

    async waiting() { return Number((await this.db.query('SELECT count(*) AS n FROM support_threads WHERE waiting')).rows[0].n); }

    // Those who wait come first, the longest wait on top
    async threads(onlyWaiting: boolean) {
        const { rows } = await this.db.query(
            `SELECT t.*, u.player_id, u.username, m.text, m.admin_id FROM support_threads t JOIN users u ON u.id = t.user_id
             JOIN LATERAL (SELECT text, admin_id FROM support_messages WHERE user_id = t.user_id ORDER BY id DESC LIMIT 1) m ON true
             WHERE t.waiting OR NOT $1 ORDER BY t.waiting DESC, CASE WHEN t.waiting THEN t.updated_at END, t.updated_at DESC LIMIT ${SHOWN}`, [onlyWaiting]);
        return rows.map((r: Row) => ({ playerId: r.player_id, username: r.username, waiting: r.waiting, at: r.updated_at, last: r.text.slice(0, 120), mine: !!r.admin_id }));
    }

    // Closes the conversation without an answer, unless the player wrote again after `lastId`
    async done(userId: string, lastId: unknown) {
        await this.db.tx(async tx => {
            await tx.query('SELECT 1 FROM support_threads WHERE user_id = $1 FOR UPDATE', [userId]);
            const newer = (await tx.query('SELECT 1 FROM support_messages WHERE user_id = $1 AND admin_id IS NULL AND id > $2 LIMIT 1', [userId, Number.isSafeInteger(lastId) ? lastId : 0])).rows;
            if (newer.length) throw new ApiError(409, 'Player ne abhi naya message bheja hai. Pehle use padh lein.');
            await tx.query('UPDATE support_threads SET waiting = false WHERE user_id = $1', [userId]);
        });
    }
}
