// SHA-256 for checking results of the server. crypto.subtle only exists on https and localhost, and phones may test over plain http
const K: number[] = [];
for (let n = 2; K.length < 64; n++) { // first 32 bits of the fractional parts of the cube roots of the first 64 primes
    let prime = true;
    for (let d = 2; d * d <= n && prime; d++) prime = n % d !== 0;
    if (prime) K.push(((Math.cbrt(n) % 1) * 0x100000000) | 0);
}

export function sha256(text: string) {
    const src = new TextEncoder().encode(text);
    const len = (((src.length + 8) >> 6) + 1) * 64;
    const data = new Uint8Array(len);
    data.set(src);
    data[src.length] = 0x80;
    const view = new DataView(data.buffer);
    view.setUint32(len - 4, src.length * 8);
    let h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const w = new Int32Array(64);
    const rot = (x: number, n: number) => (x >>> n) | (x << (32 - n));
    for (let off = 0; off < len; off += 64) {
        for (let i = 0; i < 16; i++) w[i] = view.getInt32(off + i * 4);
        for (let i = 16; i < 64; i++) {
            const a = w[i - 15], b = w[i - 2];
            w[i] = w[i - 16] + (rot(a, 7) ^ rot(a, 18) ^ (a >>> 3)) + w[i - 7] + (rot(b, 17) ^ rot(b, 19) ^ (b >>> 10));
        }
        let [a, b, c, d, e, f, g, hh] = h;
        for (let i = 0; i < 64; i++) {
            const t1 = (hh + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
            const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
            hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        h = [a, b, c, d, e, f, g, hh].map((v, i) => (h[i] + v) | 0);
    }
    return h.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
