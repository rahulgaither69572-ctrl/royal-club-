// Argon2id password hashing with Node's own crypto. Stored as argon2id$m$t$p$salt$hash,
// so the cost can be raised later without breaking old hashes.
const crypto = require('crypto');
const { promisify } = require('util');

const argon2 = promisify(crypto.argon2);
const COST = { memory: 19456, passes: 2, parallelism: 1 }; // OWASP minimum: 19 MiB, 2 passes

const derive = (password, nonce, cost, tagLength = 32) =>
    argon2('argon2id', { message: password.normalize('NFKC'), nonce, tagLength, ...cost });

async function hashPassword(password) {
    const salt = crypto.randomBytes(16);
    const hash = await derive(password, salt, COST);
    return ['argon2id', COST.memory, COST.passes, COST.parallelism, salt.toString('base64'), hash.toString('base64')].join('$');
}

async function verifyPassword(password, stored) {
    const [, memory, passes, parallelism, salt, hash] = stored.split('$');
    const expected = Buffer.from(hash, 'base64');
    const actual = await derive(password, Buffer.from(salt, 'base64'),
        { memory: +memory, passes: +passes, parallelism: +parallelism }, expected.length);
    return crypto.timingSafeEqual(actual, expected);
}

module.exports = { hashPassword, verifyPassword };
