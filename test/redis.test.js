// Login limits in Redis. A small stand-in answers the few commands that are used, so no Redis is needed here
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('net');
const { RateLimits } = require('../api/dist/common/rate-limits');

const store = new Map();
const sockets = new Set();
let server, port;
function answer(state, [name, ...args]) {
    const command = name.toUpperCase();
    if (command === 'MULTI') { state.queue = []; return '+OK\r\n'; }
    if (command === 'EXEC') {
        const replies = state.queue.map(c => answer({}, c));
        state.queue = null;
        return `*${replies.length}\r\n${replies.join('')}`;
    }
    if (state.queue) { state.queue.push([name, ...args]); return '+QUEUED\r\n'; }
    if (command === 'HELLO') return '-ERR unknown command `hello`\r\n'; // like Redis before version 6
    if (command === 'INFO') return '$17\r\nredis_version:7.0\r\n';
    if (command === 'SET') {
        assert.deepEqual(args.slice(2).map(a => a.toUpperCase()), ['PX', '60000', 'NX']);
        if (store.has(args[0])) return '$-1\r\n';
        store.set(args[0], 0);
        return '+OK\r\n';
    }
    if (command === 'INCR') { store.set(args[0], store.get(args[0]) + 1); return `:${store.get(args[0])}\r\n`; }
    if (command === 'DEL') return `:${Number(store.delete(args[0]))}\r\n`;
    return '-ERR unknown command\r\n';
}
const listen = at => new Promise(resolve => {
    server = net.createServer(socket => {
        const state = {};
        sockets.add(socket);
        socket.on('error', () => {}).on('close', () => sockets.delete(socket));
        let text = '';
        socket.on('data', data => {
            text += data;
            for (let m; (m = /^\*(\d+)\r\n/.exec(text));) {
                const parts = text.slice(m[0].length).split('\r\n');
                const count = Number(m[1]);
                if (parts.length <= count * 2) return;
                const words = parts.slice(0, count * 2).filter((_, i) => i % 2);
                text = parts.slice(count * 2).join('\r\n');
                socket.write(answer(state, words));
            }
        });
    }).listen(at, '127.0.0.1', () => { port = server.address().port; resolve(); });
});
const down = () => new Promise(resolve => { server.close(resolve); sockets.forEach(s => s.destroy()); });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const refused = promise => assert.rejects(promise, err => err.status === 429);

test('limits are shared through Redis, survive a restart, and work while Redis is away', async () => {
    await listen(0);
    const make = async () => {
        const limits = new RateLimits({ redisUrl: `redis://127.0.0.1:${port}` });
        for (let i = 0; limits.redis.status !== 'ready'; i++) { assert.ok(i < 400, 'connected'); await wait(5); }
        return { limits, limiter: limits.create('login', 3, 60000) };
    };
    const one = await make();
    for (let i = 0; i < 3; i++) await one.limiter.hit('a');
    await refused(one.limiter.hit('a'));
    await one.limiter.hit('b');

    const two = await make(); // like the server after a restart
    await refused(two.limiter.hit('a'));
    await two.limiter.clear('a');
    await two.limiter.hit('a');

    await down();
    for (let i = 0; i < 2; i++) await two.limiter.hit('a'); // the first one was counted in memory too
    const start = Date.now();
    await refused(two.limiter.hit('a'));
    assert.ok(Date.now() - start < 1500, 'answers quickly without Redis');
    for (const { limits } of [one, two]) { limits.onModuleDestroy(); limits.onApplicationShutdown(); }
});
