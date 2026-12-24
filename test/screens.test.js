// The screens and the server must agree on how messages are sent. Socket.IO takes objects; text would be ignored without a word
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

test('no screen sends text or opens its own connection', () => {
    for (const folder of ['js', 'games', 'web/lib', 'web/components']) for (const file of fs.readdirSync(path.join(__dirname, '..', folder), { recursive: true }).filter(name => /\.(js|tsx?)$/.test(name))) {
        const code = fs.readFileSync(path.join(__dirname, '..', folder, file), 'utf8');
        assert.doesNotMatch(code, /socket!?\.send\(\s*(JSON\.stringify|['"`])/, file);
        assert.doesNotMatch(code, /new WebSocket/, file);
    }
});
