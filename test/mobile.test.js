// The game window of the mobile app shows games of our server and nothing else
const test = require('node:test');
const assert = require('node:assert/strict');
const { decide } = require('../mobile/src/address.ts');

test('the game window only opens games', () => {
    const server = 'https://club.example';
    for (const url of ['/play/mines', '/play/5d/', '/play/crash?x=1']) assert.equal(decide(server + url, server), 'show', url);
    for (const url of ['', '/', '/?open=login', '/#a']) assert.equal(decide(server + url, server), 'lobby', url);
    const others = [`${server}/admin/`, `${server}/api/me`, `${server}/play/../admin/`, `${server}.evil.example/play/mines`, `${server}@evil.example/`, 'http://club.example/play/mines', 'javascript:alert(1)', 'intent://x'];
    for (const url of others) assert.equal(decide(url, server), 'refuse', url);
});
