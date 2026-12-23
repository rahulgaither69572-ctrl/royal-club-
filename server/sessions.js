// Finds the player behind a session cookie
const crypto = require('crypto');

const COOKIE = 'rc_session';
const hashToken = token => crypto.createHash('sha256').update(token).digest('hex');

function readToken(cookieHeader) {
    const match = /(?:^|;\s*)rc_session=([\w-]+)/.exec(cookieHeader || '');
    return match ? match[1] : null;
}

async function findUser(db, cookieHeader) {
    const token = readToken(cookieHeader);
    if (!token) return null;
    const { rows } = await db.query(
        `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now() AND u.status = 'active'`, [hashToken(token)]);
    return rows[0] || null;
}

module.exports = { COOKIE, hashToken, readToken, findUser };
