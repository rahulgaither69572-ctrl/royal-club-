// Admin panel. All text is set with textContent, so nothing a player typed can run as code here.
const $ = id => document.getElementById(id);
const view = $('view');
const dialog = $('dialog');

const GAMES = { teen_patti: '3 Patti', rummy: 'Rummy', coin_flip: 'Coin Flip', limbo: 'Limbo', gem_temple: 'Gem Temple', sky_builder: 'Sky Builder', dice: 'Dice', mines: 'Mines', chicken_road: 'Chicken Road', tower_rush: 'Tower Rush', balloon: 'Balloon Mania', dragon_tiger: 'Dragon vs Tiger', andar_bahar: 'Andar Bahar', aviator: 'Aviator', fortune_gems: 'Fortune Gems', wheelout: 'Wheel Out', scratch: 'Scratch & Win', color: 'Win Go', k3: 'K3 Lotre', '5d': '5D Lotre', trx: 'TRX Win Go', crash: 'Crash' };
const REASONS = { signup: 'Signup bonus', browser_game: 'Browser game (purana)', daily_spin: 'Daily spin', free_chips: 'Free chips', admin: 'Admin ne badla' };
const STEPS = { boot: 'boot', bet: 'bet', win: 'jeet', return: 'wapas', refund: 'refund' };
const ACTIONS = { setup: 'Admin banaya / password badla', login: 'Login', login_failed: 'Galat password', code_failed: 'Galat 2FA code', backup_code: 'Backup code se login / badlav', '2fa': 'Authenticator app joda', export: 'Report download', reset_code: 'Password reset code banaya', reset_used: 'Player ne reset code se password badla', block: 'Block', unblock: 'Unblock', chips: 'Chips badle', game: 'Game setting' };
const PHASES = { waiting: 'Intezaar', starting: 'Shuru ho raha hai', betting: 'Khel rahe hain', playing: 'Khel rahe hain', show: 'Hand khatam' };
const HAND_STATUS = { open: 'Chal raha hai', done: 'Poora', refunded: 'Refund hua' };

const chips = n => `₹${n.toLocaleString('en-IN')}`;
const signed = n => el('span', { class: n > 0 ? 'a-plus' : n < 0 ? 'a-minus' : '' }, `${n > 0 ? '+' : n < 0 ? '−' : ''}${chips(Math.abs(n))}`);
const time = value => new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const gameName = game => GAMES[game] || game;
function reasonName(reason) {
    if (REASONS[reason]) return REASONS[reason];
    const cut = reason.lastIndexOf('_');
    return `${gameName(reason.slice(0, cut))}: ${STEPS[reason.slice(cut + 1)] || reason.slice(cut + 1)}`;
}

function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
        else if (value !== false && value !== null) node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...children.filter(c => c !== null && c !== undefined));
    return node;
}

// columns: [heading, cell(row), class]
function table(columns, rows, empty = 'Kuch nahi mila.') {
    const line = row => el('tr', {}, ...columns.map(([, cell, cls = '']) => el('td', { class: cls }, cell(row))));
    const body = el('tbody', {}, ...rows.map(line));
    if (!rows.length) body.append(el('tr', {}, el('td', { colspan: columns.length }, empty)));
    const box = el('div', { class: 'a-scroll' }, el('table', { class: 'record-table' },
        el('thead', {}, el('tr', {}, ...columns.map(([name, , cls = '']) => el('th', { class: cls }, name)))), body));
    box.add = more => body.append(...more.map(line));
    return box;
}

// A table that loads older rows on request
function pagedTable(columns, first, load, empty) {
    const box = table(columns, first.rows, empty);
    let { next } = first;
    const more = el('button', {
        class: 'btn-secondary a-more', onclick: async () => {
            more.disabled = true;
            try {
                const data = await load(next);
                box.add(data.rows);
                next = data.next;
                more.hidden = !next;
            } catch (err) { alertBox(err); }
            more.disabled = false;
        }
    }, 'Aur dikhayein');
    more.hidden = !next;
    return el('div', {}, box, more);
}

async function api(path, body) {
    let res;
    let data;
    try {
        res = await fetch(`/api/admin/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
        data = await res.json();
    } catch (e) {
        throw new Error('Server se connection nahi ho paya.');
    }
    if (res.status === 401 && !$('panel').hidden) showLogin(false);
    if (!res.ok) throw new Error(data.error);
    return data;
}

const playerLink = (playerId, name = playerId) => el('a', { href: `#user/${encodeURIComponent(playerId)}` }, name);
const statusTag = status => el('span', { class: `a-tag ${status}` }, status === 'blocked' ? 'Blocked' : 'Active');
const stats = pairs => el('dl', { class: 'a-stats' }, ...pairs.map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, value))));

// ---------- Pages. Each returns the elements to show ----------
const PAGES = {
    async dashboard() {
        const { users, games, live } = await api('dashboard');
        return [
            el('h1', {}, 'Dashboard'),
            stats([['Kul players', String(users.total)], ['Naye (24 ghante)', String(users.fresh)], ['Blocked', String(users.blocked)],
                ['Live games mein abhi', String(live.online)], ['Sab players ke chips', chips(users.chips)]]),
            el('h2', {}, 'Chalu tables'),
            table([['Game', t => gameName(t.game)], ['Boot / point', t => chips(t.stake)], ['Haalat', t => PHASES[t.phase] || t.phase], ['Players', t => t.players.join(', '), 'wrap']],
                live.tables, 'Abhi koi table nahi chal rahi.'),
            el('h2', {}, 'Server wale games (24 ghante)'),
            table([['Game', g => gameName(g.game)], ['Rounds', g => String(g.rounds), 'num'], ['Players', g => String(g.players), 'num'], ['House ka fayda', g => signed(g.house), 'num']],
                games, 'Pichhle 24 ghante mein koi game nahi hua.')
        ];
    },

    async users() {
        const search = el('input', { class: 'field-input', type: 'search', placeholder: 'Player ID, naam, email ya mobile', 'aria-label': 'Player dhoondhein' });
        const blocked = el('input', { type: 'checkbox' });
        const results = el('div');
        let latest = 0;
        const load = async () => {
            const turn = ++latest;
            const query = `users?q=${encodeURIComponent(search.value)}${blocked.checked ? '&blocked=1' : ''}`;
            const first = await api(query);
            if (turn !== latest) return; // a newer search is on its way
            results.replaceChildren(pagedTable([
                ['Player ID', u => playerLink(u.playerId)], ['Naam', u => u.username], ['Status', u => statusTag(u.status)],
                ['Chips', u => chips(u.balance), 'num'], ['Bana', u => time(u.createdAt)]
            ], first, next => api(`${query}&before=${next}`)));
        };
        const submit = e => { if (e) e.preventDefault(); load().catch(alertBox); };
        blocked.addEventListener('change', () => submit());
        await load();
        return [
            el('h1', {}, 'Players'),
            el('form', { class: 'a-row', onsubmit: submit }, search, el('label', {}, blocked, ' Sirf blocked'), el('button', { class: 'btn-promo-action' }, 'Dhoondhein')),
            results
        ];
    },

    async user(playerId) {
        const path = `users/${encodeURIComponent(playerId)}`;
        const [user, ledger] = await Promise.all([api(path), api(`${path}/ledger`)]);
        const isBlocked = user.status === 'blocked';
        const handLink = id => el('button', { class: 'btn-secondary', onclick: () => showHand(id).catch(alertBox) }, 'Dekhein');
        return [
            el('h1', {}, `${user.username} `, statusTag(user.status)),
            stats([['Player ID', user.playerId], ['Chips', chips(user.balance)], ['Kul jeet', chips(user.totalWins)], ['Contact', user.contact],
                ['Referral', user.referredBy || '–'], ['Account bana', time(user.createdAt)]]),
            el('div', { class: 'a-row' },
                el('button', { class: 'btn-promo-action', onclick: () => changeChips(user) }, 'Chips badlein'),
                isBlocked ? null : el('button', { class: 'btn-secondary', onclick: () => resetPassword(user) }, 'Password reset'),
                el('button', { class: `btn-secondary ${isBlocked ? '' : 'a-danger'}`, onclick: () => changeStatus(user) }, isBlocked ? 'Unblock karein' : 'Block karein')),
            el('h2', {}, 'Server wale games (aakhri 50)'),
            table([['Samay', h => time(h.at)], ['Game', h => gameName(h.game)], ['Haalat', h => HAND_STATUS[h.status]], ['Jeet / haar', h => signed(h.net), 'num'], ['', h => handLink(h.id)]],
                user.hands, 'Abhi koi game nahi khela.'),
            el('h2', {}, 'Chips ka hisaab'),
            pagedTable([['Samay', l => time(l.at)], ['Wajah', l => reasonName(l.reason)], ['Badlav', l => signed(l.amount), 'num'], ['Uske baad chips', l => chips(l.balance), 'num']],
                ledger, next => api(`${path}/ledger?before=${next}`))
        ];
    },

    async games() {
        const { games } = await api('games');
        const list = withBets => table([
            ['Game', g => g.title], ['Status', g => el('span', { class: `a-tag ${g.open ? '' : 'blocked'}` }, g.open ? 'Chalu' : 'Band')],
            ...(withBets ? [['Sabse badi bet', g => chips(g.maxBet), 'num']] : []),
            ['', g => el('button', { class: 'btn-secondary', onclick: () => changeGame(g) }, 'Badlein')]
        ], games.filter(g => !!g.bets === withBets));
        return [
            el('h1', {}, 'Games'),
            el('h2', {}, 'Bet wale games'),
            el('p', { class: 'a-note' }, 'Band karne par nayi bet turant ruk jaati hai. Chalu round aur hands poore ho sakte hain.'),
            list(true),
            el('h2', {}, 'Free games'),
            el('p', { class: 'a-note' }, 'Inme na bet lagti hai, na chips milte hain. Band karne par ye lobby mein band dikhte hain.'),
            list(false)
        ];
    },

    async suspicious() {
        const { rows } = await api('suspicious');
        const player = i => r => el('span', {}, playerLink(r.players[i].playerId, r.players[i].username), ' ', signed(r.players[i].net));
        return [
            el('h1', {}, 'Shak: baar-baar saath khelne wale'),
            el('p', { class: 'a-note' }, 'Pichhle 30 din mein 3 Patti ya Rummy ke 5 ya zyada hands saath khelne wale jode. Ye sirf ishara hai, saboot nahi: kam players hon to wahi log baar-baar milte hain. Ek lagataar haare aur doosra jeete to dhyan se dekhein.'),
            table([['Player 1 (saath mein jeet / haar)', player(0)], ['Player 2 (saath mein jeet / haar)', player(1)], ['Saath hands', r => String(r.together), 'num'],
                ['Kam khelne wale ke hands ka hissa', r => `${r.share}%`, 'num'], ['Referral', r => (r.referred ? 'Haan' : '–')]], rows, 'Aisa koi joda nahi mila.')
        ];
    },

    async reports() {
        const date = daysAgo => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10); // UTC, as on the server
        const input = (label, value) => el('input', { class: 'field-input', type: 'date', 'aria-label': label, value, max: date(0), required: true });
        const [from, to] = [input('Kab se', date(6)), input('Kab tak', date(0))];
        const results = el('div');
        let latest = 0;
        const load = async () => {
            const turn = ++latest;
            const range = `from=${from.value}&to=${to.value}`;
            const r = await api(`reports?${range}`);
            if (turn !== latest) return; // another range was chosen meanwhile
            const heading = (text, file) => el('div', { class: 'a-heading' }, el('h2', {}, text),
                file ? el('a', { class: 'btn-secondary', href: `/api/admin/reports/${file}.csv?${range}`, download: '' }, 'CSV download') : null);
            const money = [['Lagaya', x => chips(x.bet), 'num'], ['Jeeta', x => chips(x.won), 'num']];
            const house = ['House ka fayda', x => signed(x.house), 'num'];
            const people = list => table([['Player', p => playerLink(p.playerId, p.username)], ['Rounds', p => String(p.rounds), 'num'], ...money, ['Jeet / haar', p => signed(p.net), 'num']], list, 'Koi nahi.');
            results.replaceChildren(
                stats([['House ka fayda', signed(r.total.house)], ['Lagaya', chips(r.total.bet)], ['Jeeta', chips(r.total.won)], ['Rounds', String(r.total.rounds)], ['Khelne wale players', String(r.total.players)],
                    ['Games ke bahar diye chips', chips(r.given.reduce((sum, g) => sum + g.chips, 0))]]),
                heading('Har game', 'games'),
                table([['Game', g => gameName(g.game)], ['Rounds', g => String(g.rounds), 'num'], ['Players', g => String(g.players), 'num'], ...money, house], r.games, 'In dino mein koi game nahi hua.'),
                heading('Har din', 'days'),
                table([['Din', d => d.day], ['Naye players', d => String(d.joined), 'num'], ['Rounds', d => String(d.rounds), 'num'], ['Players', d => String(d.players), 'num'], ...money, house], [...r.days].reverse()),
                heading('Sabse zyada jeetne wale', 'players'), people(r.winners),
                heading('Sabse zyada haarne wale'), people(r.losers),
                heading('Games ke bahar chips'),
                table([['Wajah', g => reasonName(g.reason)], ['Kitni baar', g => String(g.times), 'num'], ['Chips', g => signed(g.chips), 'num']], r.given));
        };
        const submit = e => { if (e) e.preventDefault(); load().catch(alertBox); };
        const quick = (label, days) => el('button', { type: 'button', class: 'btn-secondary', onclick: () => { from.value = date(days - 1); to.value = date(0); submit(); } }, label);
        await load();
        return [
            el('h1', {}, 'Reports'),
            el('form', { class: 'a-row', onsubmit: submit }, from, to, el('button', { class: 'btn-promo-action' }, 'Dikhayein'), quick('Aaj', 1), quick('7 din', 7), quick('30 din', 30)),
            el('p', { class: 'a-note' }, 'Din UTC ke hisaab se hain. Round us din gina jaata hai jab khatam hua. 3 Patti aur Rummy mein players aapas mein khelte hain, isliye wahan house ka fayda ₹0 hota hai.'),
            results
        ];
    },

    async log() {
        const first = await api('log');
        const detail = g => (g.action === 'export' ? `${g.detail.file}: ${g.detail.from} se ${g.detail.to}` : g.action === 'game' ? `${g.detail.game} ${g.detail.open ? 'chalu' : 'band'}, sabse badi bet ${chips(g.detail.maxBet)}: ${g.detail.reason}` : [g.detail.amount ? `${g.detail.amount > 0 ? '+' : '−'}${chips(Math.abs(g.detail.amount))}` : '', g.detail.reason].filter(Boolean).join(': '));
        return [
            el('h1', {}, 'Admin log'),
            pagedTable([['Samay', g => time(g.at)], ['Admin', g => g.admin], ['Kaam', g => ACTIONS[g.action] || g.action],
                ['Player', g => (g.playerId ? playerLink(g.playerId) : '–')], ['Detail', detail, 'wrap']], first, next => api(`log?before=${next}`))
        ];
    },

    async security() {
        const { backupCodes } = await api('security');
        return [
            el('h1', {}, 'Security'),
            el('p', {}, 'Authenticator app juda hua hai. Har login mein uska code lagta hai.'),
            el('p', { class: backupCodes < 3 ? 'a-error' : '' }, `${backupCodes} backup code bache hain.${backupCodes < 3 ? ' Naye bana lein.' : ''}`),
            el('div', { class: 'a-row' }, el('button', { class: 'btn-promo-action', onclick: replaceApp }, 'Naya phone ya naye backup codes')),
            el('p', { class: 'a-note' }, 'Naya app jodne par purana app aur purane backup codes band ho jaate hain.')
        ];
    }
};

// ---------- Authenticator app ----------
// A small form with one code field. send(code) does the work; the form stays when it fails
function codeForm(label, button, send, cancel) {
    const code = el('input', { class: 'field-input', id: 'f-code', required: true, autocomplete: 'one-time-code', autocapitalize: 'off', spellcheck: 'false', maxlength: 20 });
    const error = el('p', { class: 'a-error', role: 'alert' });
    const submit = el('button', { class: 'btn-promo-action' }, button);
    return el('form', {
        class: 'a-form', onsubmit: async e => {
            e.preventDefault();
            submit.disabled = true;
            error.textContent = '';
            try { await send(code.value); } catch (err) { error.textContent = err.message; }
            submit.disabled = false;
        }
    }, el('div', {}, el('label', { for: 'f-code' }, label), code), error, el('div', { class: 'a-row' }, submit, cancel));
}

// Rows of 0 and 1, with the empty border that scanners need
function drawQr(rows) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `-4 -4 ${rows.length + 8} ${rows.length + 8}`);
    svg.setAttribute('class', 'a-qr');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'QR code');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', rows.map((row, y) => [...row].map((c, x) => (c === '1' ? `M${x} ${y}h1v1h-1z` : '')).join('')).join(''));
    svg.append(path);
    return svg;
}

// Shows the QR code, then the backup codes. put(...nodes) puts them on screen, done() follows
function connectApp({ secret, qr }, put, done, cancel) {
    put(el('h2', {}, 'Authenticator app jodein'),
        el('p', { class: 'a-note' }, 'Phone par Google Authenticator, Microsoft Authenticator ya koi TOTP app kholein aur ye QR code scan karein.'),
        drawQr(qr),
        el('p', { class: 'a-note' }, 'Scan nahi ho raha? App mein ye key khud dalein:'),
        el('p', { class: 'a-key' }, secret.match(/.{4}/g).join(' ')),
        codeForm('App mein dikh raha 6 number ka code', 'Jodein', async code => {
            const { codes } = await api('2fa/enable', { code });
            put(el('h2', {}, 'Backup codes sambhal kar rakhein'),
                el('p', { class: 'a-note' }, 'Phone kho jaye to inse login hoga. Har code ek baar chalta hai. Ye codes dobara nahi dikhenge.'),
                el('pre', { class: 'a-key' }, codes.map(c => c.match(/.{4}/g).join('-')).join('\n')),
                el('div', { class: 'a-row' }, el('button', { class: 'btn-promo-action', onclick: done }, 'Maine likh liye hain')));
        }, cancel));
}

function replaceApp() {
    openDialog(el('h2', {}, 'Naya app jodein'), codeForm('Abhi wale app ka code, ya ek backup code', 'Aage', async code => {
        connectApp(await api('2fa/start', { code }), openDialog, () => { dialog.close(); show(); }, closeButton('Cancel'));
    }, closeButton('Cancel')));
}

// The first login of an admin: nothing else is open until the app is connected
async function showEnroll(username) {
    $('login').hidden = $('panel').hidden = true;
    const box = $('enroll');
    box.hidden = false;
    const put = (...nodes) => box.replaceChildren(el('div', { class: 'a-card' }, ...nodes));
    try {
        connectApp(await api('2fa/start', {}), put, () => showPanel(username),
            el('button', { type: 'button', class: 'btn-secondary', onclick: () => api('logout', {}).then(() => showLogin(false), () => {}) }, 'Logout'));
    } catch (err) {
        put(el('p', { class: 'a-error' }, err.message), el('button', { class: 'btn-secondary', onclick: () => location.reload() }, 'Dobara try karein'));
    }
}

// ---------- Dialogs ----------
function openDialog(...children) {
    dialog.replaceChildren(...children);
    if (!dialog.open) dialog.showModal();
}
dialog.addEventListener('close', () => { if (!dialog.open) dialog.replaceChildren(); }); // it may have shown a secret
const closeButton = (text = 'Band karein') => el('button', { type: 'button', class: 'btn-secondary', onclick: () => dialog.close() }, text);

function alertBox(err) {
    if ($('panel').hidden) return;
    openDialog(el('h2', {}, 'Nahi ho paya'), el('p', { class: 'a-error' }, err.message), el('div', { class: 'a-row' }, closeButton()));
}

// send(reason) does the work; the dialog stays open when it fails. after() may open another dialog
function reasonForm(title, note, fields, button, send, after) {
    const reason = el('input', { class: 'field-input', id: 'd-reason', maxlength: 200, minlength: 3, required: true, autocomplete: 'off' });
    const error = el('p', { class: 'a-error', role: 'alert' });
    const submit = el('button', { class: 'btn-promo-action' }, button);
    openDialog(el('h2', {}, title), el('form', {
        onsubmit: async e => {
            e.preventDefault();
            submit.disabled = true;
            error.textContent = '';
            try {
                await send(reason.value);
                dialog.close();
                await show();
                if (after) after();
            } catch (err) { error.textContent = err.message; }
            submit.disabled = false;
        }
    }, el('p', { class: 'a-note' }, note), ...fields, el('div', {}, el('label', { for: 'd-reason' }, 'Reason (admin log mein save hoga)'), reason), error,
    el('div', { class: 'a-row' }, submit, closeButton('Cancel'))));
}

function changeStatus(user) {
    const block = user.status !== 'blocked';
    reasonForm(`${user.username} ko ${block ? 'block' : 'unblock'} karein?`,
        block ? 'Player turant logout hoga. Chalu hand pack ya drop hoga, aur Crash ki chalu bet cash out hogi.' : 'Player phir se login karke khel payega.',
        [], block ? 'Block karein' : 'Unblock karein',
        reason => api(`users/${encodeURIComponent(user.playerId)}/status`, { blocked: block, reason }));
}

function resetPassword(user) {
    const path = `users/${encodeURIComponent(user.playerId)}/reset-code`;
    let made = null;
    reasonForm(`${user.username} ka password reset`, 'Pehle pakka karein ki maangne wala asli player hai, jaise uske registered contact se. Code jiske paas hoga, account uska ho jayega.',
        [], 'Reset code banayein', async reason => { made = await api(path, { reason }); }, () => {
            const url = `${location.origin}/#reset=${user.playerId}.${made.code}`;
            openDialog(el('h2', {}, 'Reset code ban gaya'),
                el('p', { class: 'a-note' }, `Sirf ${user.username} ko bhejein. ${made.minutes} minute chalega, ek hi baar. Ye dobara nahi dikhega. Naya password aapko nahi dikhega.`),
                el('p', {}, 'Link:'), el('p', { class: 'a-key' }, url), el('p', {}, 'Ya code:'), el('p', { class: 'a-key' }, made.code),
                el('div', { class: 'a-row' }, el('button', { class: 'btn-promo-action', onclick: e => navigator.clipboard?.writeText(url).then(() => { e.target.textContent = 'Copy ho gaya'; }, () => {}) }, 'Link copy karein'), closeButton()));
        });
}

function newId() { // crypto.randomUUID needs https or localhost
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

function changeChips(user) {
    const amount = el('input', { class: 'field-input', id: 'd-amount', type: 'number', min: 1, max: 10000000, step: 1, required: true, inputmode: 'numeric' });
    const kind = el('select', { class: 'field-input', id: 'd-kind' }, el('option', { value: '1' }, 'Add karein (+)'), el('option', { value: '-1' }, 'Kam karein (−)'));
    let sent = null; // the same change keeps its id, so trying again after an error cannot count twice
    reasonForm(`${user.username} ke chips`, `Abhi ${chips(user.balance)} hain.`, [
        el('div', {}, el('label', { for: 'd-kind' }, 'Kya karna hai'), kind),
        el('div', {}, el('label', { for: 'd-amount' }, 'Kitne chips'), amount)
    ], 'Chips badlein', reason => {
        const value = Number(amount.value) * Number(kind.value);
        if (!sent || sent.amount !== value) sent = { id: newId(), amount: value };
        return api(`users/${encodeURIComponent(user.playerId)}/chips`, { ...sent, reason });
    });
}

function changeGame(game) {
    const [least, most] = game.bets || [0, 0];
    const open = el('select', { class: 'field-input', id: 'd-open' }, el('option', { value: '1', selected: game.open }, 'Chalu'), el('option', { value: '', selected: !game.open }, 'Band'));
    const max = el('input', { class: 'field-input', id: 'd-max', type: 'number', min: least, max: most, step: 1, value: game.maxBet, required: true, inputmode: 'numeric' });
    reasonForm(game.title, 'Players par turant laagu hoga.', [
        el('div', {}, el('label', { for: 'd-open' }, 'Status'), open),
        ...(game.bets ? [el('div', {}, el('label', { for: 'd-max' }, `Sabse badi bet (${chips(least)} se ${chips(most)})`), max)] : [])
    ], 'Save karein', reason => api(`games/${game.game}`, { open: !!open.value, maxBet: Number(max.value), reason }));
}

async function showHand(id) {
    const hand = await api(`hands/${id}`);
    openDialog(
        el('h2', {}, `${gameName(hand.game)}: ${time(hand.at)}`),
        el('p', { class: 'a-note' }, `${HAND_STATUS[hand.status]} · ID ${hand.id}`),
        table([['Player', c => c.username], ['Kya hua', c => reasonName(c.reason)], ['Chips', c => signed(c.amount), 'num']], hand.chips),
        ...(hand.detail ? [el('details', { open: true }, el('summary', {}, 'Poora record'), el('pre', {}, JSON.stringify(hand.detail, null, 1)))]
            : [el('p', { class: 'a-note' }, 'Cards aur moves hand khatam hone ke baad dikhenge.')]),
        el('div', { class: 'a-row' }, closeButton()));
}

// ---------- Navigation and login ----------
let showing = 0;
async function show() {
    const turn = ++showing;
    const [name, arg] = location.hash.slice(1).split('/');
    const page = Object.hasOwn(PAGES, name) ? name : 'dashboard';
    for (const link of $('nav').children) {
        if (link.hash === `#${page === 'user' ? 'users' : page}`) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    }
    let content;
    try {
        content = await PAGES[page](decodeURIComponent(arg || ''));
    } catch (err) {
        content = [el('p', { class: 'a-error' }, err.message)];
    }
    if (turn === showing) view.replaceChildren(...content);
}

function showLogin(setup) {
    if (dialog.open) dialog.close();
    view.replaceChildren();
    $('enroll').replaceChildren();
    $('panel').hidden = $('enroll').hidden = $('code-row').hidden = true;
    $('otp').value = '';
    $('login').hidden = false;
    $('setup-row').hidden = $('setup-text').hidden = !setup;
    $('login-btn').textContent = setup ? 'Admin banayein' : 'Login';
    $('login-form').dataset.setup = setup ? '1' : '';
    $('password').autocomplete = setup ? 'new-password' : 'current-password';
}

function showPanel(username) {
    $('login').hidden = $('enroll').hidden = true;
    $('enroll').replaceChildren(); // the secret and the codes
    $('panel').hidden = false;
    $('who').textContent = username;
    show();
}

$('login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('login-btn');
    btn.disabled = true;
    $('login-error').textContent = '';
    try {
        const setup = !!$('login-form').dataset.setup;
        const res = await api(setup ? 'setup' : 'login', {
            username: $('username').value, password: $('password').value, code: setup ? $('code').value : $('otp').value
        });
        if (res.needsCode) {
            $('code-row').hidden = false;
            $('otp').focus();
        } else {
            $('login-form').reset();
            if (res.needs2fa) await showEnroll(res.username);
            else showPanel(res.username);
        }
    } catch (err) { $('login-error').textContent = err.message; }
    btn.disabled = false;
});
$('logout').addEventListener('click', () => api('logout', {}).then(() => showLogin(false), alertBox));
window.addEventListener('hashchange', () => { if (!$('panel').hidden) show(); });

api('session').then(s => (!s.username ? showLogin(s.setup) : s.needs2fa ? showEnroll(s.username) : showPanel(s.username)), err => {
    showLogin(false);
    $('login-error').textContent = err.message;
});
