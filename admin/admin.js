// Admin panel. All text is set with textContent, so nothing a player typed can run as code here.
const $ = id => document.getElementById(id);
const view = $('view');
const dialog = $('dialog');

const GAMES = { teen_patti: '3 Patti', rummy: 'Rummy', coin_flip: 'Coin Flip', limbo: 'Limbo', gem_temple: 'Gem Temple', sky_builder: 'Sky Builder', dice: 'Dice', mines: 'Mines', chicken_road: 'Chicken Road', tower_rush: 'Tower Rush', balloon: 'Balloon Mania', dragon_tiger: 'Dragon vs Tiger', andar_bahar: 'Andar Bahar', aviator: 'Aviator', fortune_gems: 'Fortune Gems', wheelout: 'Wheel Out', scratch: 'Scratch & Win', color: 'Win Go', k3: 'K3 Lotre', '5d': '5D Lotre', trx: 'TRX Win Go', crash: 'Crash' };
const REASONS = { signup: 'Signup bonus', browser_game: 'Browser game', admin: 'Admin ne badla' };
const STEPS = { boot: 'boot', bet: 'bet', win: 'jeet', return: 'wapas', refund: 'refund' };
const ACTIONS = { setup: 'Admin banaya / password badla', login: 'Login', login_failed: 'Galat password', block: 'Block', unblock: 'Unblock', chips: 'Chips badle', game: 'Game setting' };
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
        const list = server => table([
            ['Game', g => g.title], ['Status', g => el('span', { class: `a-tag ${g.open ? '' : 'blocked'}` }, g.open ? 'Chalu' : 'Band')],
            ...(server ? [['Sabse badi bet', g => chips(g.maxBet), 'num']] : []),
            ['', g => el('button', { class: 'btn-secondary', onclick: () => changeGame(g) }, 'Badlein')]
        ], games.filter(g => g.server === server));
        return [
            el('h1', {}, 'Games'),
            el('h2', {}, 'Server wale games'),
            el('p', { class: 'a-note' }, 'Band karne par nayi bet turant ruk jaati hai. Chalu round aur hands poore ho sakte hain.'),
            list(true),
            el('h2', {}, 'Browser wale games'),
            el('p', { class: 'a-note' }, 'Inke result abhi player ke browser mein bante hain. Band karne par ye sirf lobby se band dikhte hain, aur bet limit nahi lagti.'),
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

    async log() {
        const first = await api('log');
        const detail = g => (g.action === 'game' ? `${g.detail.game} ${g.detail.open ? 'chalu' : 'band'}, sabse badi bet ${chips(g.detail.maxBet)}: ${g.detail.reason}` : [g.detail.amount ? `${g.detail.amount > 0 ? '+' : '−'}${chips(Math.abs(g.detail.amount))}` : '', g.detail.reason].filter(Boolean).join(': '));
        return [
            el('h1', {}, 'Admin log'),
            pagedTable([['Samay', g => time(g.at)], ['Admin', g => g.admin], ['Kaam', g => ACTIONS[g.action] || g.action],
                ['Player', g => (g.playerId ? playerLink(g.playerId) : '–')], ['Detail', detail, 'wrap']], first, next => api(`log?before=${next}`))
        ];
    }
};

// ---------- Dialogs ----------
function openDialog(...children) {
    dialog.replaceChildren(...children);
    if (!dialog.open) dialog.showModal();
}
const closeButton = (text = 'Band karein') => el('button', { type: 'button', class: 'btn-secondary', onclick: () => dialog.close() }, text);

function alertBox(err) {
    if ($('panel').hidden) return;
    openDialog(el('h2', {}, 'Nahi ho paya'), el('p', { class: 'a-error' }, err.message), el('div', { class: 'a-row' }, closeButton()));
}

// send(reason) does the work; the dialog stays open when it fails
function reasonForm(title, note, fields, button, send) {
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
    const [least, most] = game.bets;
    const open = el('select', { class: 'field-input', id: 'd-open' }, el('option', { value: '1', selected: game.open }, 'Chalu'), el('option', { value: '', selected: !game.open }, 'Band'));
    const max = el('input', { class: 'field-input', id: 'd-max', type: 'number', min: least, max: most, step: 1, value: game.maxBet, required: true, inputmode: 'numeric' });
    reasonForm(game.title, game.server ? 'Players par turant laagu hoga.' : 'Ye game abhi browser mein chalta hai: sirf lobby mein band hoga.', [
        el('div', {}, el('label', { for: 'd-open' }, 'Status'), open),
        ...(game.server ? [el('div', {}, el('label', { for: 'd-max' }, `Sabse badi bet (${chips(least)} se ${chips(most)})`), max)] : [])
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
    $('panel').hidden = true;
    $('login').hidden = false;
    $('setup-row').hidden = $('setup-text').hidden = !setup;
    $('login-btn').textContent = setup ? 'Admin banayein' : 'Login';
    $('login-form').dataset.setup = setup ? '1' : '';
    $('password').autocomplete = setup ? 'new-password' : 'current-password';
}

function showPanel(username) {
    $('login').hidden = true;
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
        const { username } = await api(setup ? 'setup' : 'login', { username: $('username').value, password: $('password').value, ...(setup && { code: $('code').value }) });
        $('login-form').reset();
        showPanel(username);
    } catch (err) { $('login-error').textContent = err.message; }
    btn.disabled = false;
});
$('logout').addEventListener('click', () => api('logout', {}).then(() => showLogin(false), alertBox));
window.addEventListener('hashchange', () => { if (!$('panel').hidden) show(); });

api('session').then(s => (s.username ? showPanel(s.username) : showLogin(s.setup)), err => {
    showLogin(false);
    $('login-error').textContent = err.message;
});
