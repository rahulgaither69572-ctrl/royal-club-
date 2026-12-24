// Codes of authenticator apps (TOTP, RFC 6238: SHA-1, 6 digits, a new one every 30 seconds)
const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_SECONDS = 30;

function toBase32(bytes) {
    let bits = '';
    for (const b of bytes) bits += b.toString(2).padStart(8, '0');
    return (bits.match(/.{1,5}/g) || []).map(b => ALPHABET[parseInt(b.padEnd(5, '0'), 2)]).join('');
}

function fromBase32(value) {
    let bits = '';
    for (const c of value) bits += ALPHABET.indexOf(c).toString(2).padStart(5, '0');
    return Buffer.from((bits.match(/.{8}/g) || []).map(b => parseInt(b, 2)));
}

const newSecret = () => toBase32(crypto.randomBytes(20));
const currentStep = (now = Date.now()) => Math.floor(now / 1000 / STEP_SECONDS);

function codeAt(secret, step) {
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(step));
    const mac = crypto.createHmac('sha1', fromBase32(secret)).update(counter).digest();
    const offset = mac[19] & 15;
    return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1e6).padStart(6, '0');
}

// The step a code belongs to, or null. One step early or late is allowed, for clocks that differ a little.
// The caller must refuse a step that is not later than the last one used, so that a code works only once.
function findStep(secret, code, now = Date.now()) {
    if (!/^\d{6}$/.test(code)) return null;
    const step = currentStep(now);
    return [step, step - 1, step + 1].find(s => crypto.timingSafeEqual(Buffer.from(codeAt(secret, s)), Buffer.from(code))) ?? null;
}

const uri = (secret, account) => `otpauth://totp/Royal%20Club:${encodeURIComponent(account)}?secret=${secret}&issuer=Royal%20Club`;

module.exports = { newSecret, currentStep, codeAt, findStep, uri };
