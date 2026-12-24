// Draws the QR code for an authenticator app here, because its secret must not be sent to a QR website.
// Only what that needs: bytes, version 6 (41 x 41), error correction L, up to 134 characters.
const SIZE = 41;
const BLOCKS = 2;
const DATA = 68; // bytes per block
const CHECK = 18; // error correction bytes per block

// Arithmetic in GF(256)
const EXP = [];
const LOG = [];
for (let i = 0, x = 1; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x = x << 1 ^ (x & 128 ? 0x11d : 0);
}
const times = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

// Reed-Solomon: the remainder after dividing by (x - 1)(x - 2)(x - 4)...
let divisor = [1];
for (let i = 0; i < CHECK; i++) divisor = [...divisor, 0].map((c, j) => c ^ (j ? times(divisor[j - 1], EXP[i]) : 0));
function checkBytes(data) {
    const rest = [...data, ...Array(CHECK).fill(0)];
    for (let i = 0; i < data.length; i++) {
        const factor = rest[i];
        divisor.forEach((c, j) => { rest[i + j] ^= times(c, factor); });
    }
    return rest.slice(data.length);
}

// Returns the rows as strings: 1 is dark
function qrCode(text) {
    const bytes = [...Buffer.from(text)];
    if (bytes.length > BLOCKS * DATA - 2) throw new Error('text too long for the QR code');

    // Mode (bytes), length, data, end, and filling
    let bits = `0100${bytes.length.toString(2).padStart(8, '0')}${bytes.map(b => b.toString(2).padStart(8, '0')).join('')}0000`;
    const words = bits.match(/.{8}/g).map(b => parseInt(b, 2));
    for (let i = 0; words.length < BLOCKS * DATA; i++) words.push(i % 2 ? 0x11 : 0xec);
    const blocks = Array.from({ length: BLOCKS }, (_, i) => words.slice(i * DATA, (i + 1) * DATA));
    const checks = blocks.map(checkBytes);
    const mixed = list => list[0].flatMap((_, i) => list.map(block => block[i]));
    bits = [...mixed(blocks), ...mixed(checks)].map(b => b.toString(2).padStart(8, '0')).join('');

    const grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
    const square = (row, col, radius, isDark) => {
        for (let y = -radius; y <= radius; y++) for (let x = -radius; x <= radius; x++) {
            if (grid[row + y]?.[col + x] !== undefined) grid[row + y][col + x] = isDark(Math.max(Math.abs(x), Math.abs(y)));
        }
    };
    for (const [row, col] of [[3, 3], [3, SIZE - 4], [SIZE - 4, 3]]) square(row, col, 4, d => d !== 2 && d !== 4);
    square(SIZE - 7, SIZE - 7, 2, d => d !== 1);
    for (let i = 8; i < SIZE - 8; i++) grid[6][i] = grid[i][6] = i % 2 === 0;

    // Format: error correction L (01) and mask 0, with its own check bits
    let rest = 0b01000 << 10;
    for (let i = 14; i >= 10; i--) if (rest >> i & 1) rest ^= 0b10100110111 << (i - 10);
    const format = (0b01000 << 10 | rest) ^ 0b101010000010010;
    for (let i = 0; i < 15; i++) {
        const dark = !!(format >> i & 1);
        grid[i < 6 ? i : i < 8 ? i + 1 : SIZE - 15 + i][8] = dark;
        grid[8][i < 8 ? SIZE - 1 - i : i === 8 ? 7 : 14 - i] = dark;
    }
    grid[SIZE - 8][8] = true;

    // Data in pairs of columns from the right, going up and down in turn, with mask 0
    let at = 0;
    let up = true;
    for (let right = SIZE - 1; right > 0; right -= 2) {
        if (right === 6) right--;
        for (let i = 0; i < SIZE; i++) {
            const row = up ? SIZE - 1 - i : i;
            for (const col of [right, right - 1]) {
                if (grid[row][col] === null) grid[row][col] = (bits[at++] === '1') !== ((row + col) % 2 === 0);
            }
        }
        up = !up;
    }
    return grid.map(row => row.map(Number).join(''));
}

module.exports = { qrCode };
