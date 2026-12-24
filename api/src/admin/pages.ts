import { ApiError, text } from '../domain';
import type { Row, Tx } from '../domain';

export const PAGE = 50;

// Lists go backwards from this id
export function before(query: Row) {
    const id = Number(query.before);
    return Number.isSafeInteger(id) && id > 0 ? id : Number.MAX_SAFE_INTEGER;
}
// Rows are read one more than shown, to know whether there is another page
export const page = (rows: Row[], map: (row: Row) => Row) => ({ rows: rows.slice(0, PAGE).map(map), next: rows.length > PAGE ? Number(rows[PAGE - 1].id) : null });

export function readReason(body: Row) {
    const reason = text(body.reason).trim();
    if (reason.length < 3 || reason.length > 200) throw new ApiError(400, 'Reason likhein (3 se 200 characters).');
    return reason;
}

export async function findPlayer(tx: Tx, playerId: string, lock = '') {
    const user = (await tx.query(`SELECT * FROM users WHERE player_id = $1 ${lock}`, [playerId])).rows[0];
    if (!user) throw new ApiError(404, 'Yeh player nahi mila.');
    return user;
}
