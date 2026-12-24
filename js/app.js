// The page around a game screen: header, chip bars, dialogs, opening and leaving the game. The lobby is in web/
class AppState {
    constructor() {
        this.wallet = 0;
        this.username = 'Guest_Player';
        this.playerId = 'GUEST';
        this.activeGame = null;
        this.loadFromAuth(false);
    }

    loadFromAuth(refreshUI = true) {
        if (window.authSystem && window.authSystem.currentUser) {
            const u = window.authSystem.currentUser;
            this.wallet = u.wallet;
            this.username = u.username;
            this.playerId = u.playerId;
        } else {
            this.wallet = 0; // guests have no chips
            this.username = 'Guest Player';
            this.playerId = 'GUEST';
        }
        if (refreshUI) this.updateHeaderUI();
    }

    animateBalanceChange(text, type) {
        const floatEl = document.createElement('div');
        floatEl.className = `floating-balance-indicator ${type}`;
        floatEl.textContent = text;
        const target = document.getElementById('user-balance-wrap');
        if (target) {
            target.appendChild(floatEl);
            setTimeout(() => floatEl.remove(), 1200);
        }
    }

    updateHeaderUI() {
        const balEl = document.getElementById('user-wallet-balance');
        if (balEl) balEl.textContent = '₹' + this.wallet.toLocaleString();
        const userEl = document.getElementById('header-username');
        if (userEl) userEl.textContent = this.username;
        const idEl = document.getElementById('header-playerid');
        if (idEl) idEl.textContent = this.playerId === 'GUEST' ? 'Guest Mode' : `ID: ${this.playerId}`;
        const avatarEl = document.getElementById('header-avatar');
        if (avatarEl) avatarEl.textContent = this.username ? this.username.charAt(0).toUpperCase() : 'P';

        document.getElementById('btn-header-auth').hidden = this.playerId !== 'GUEST';
    }
}

window.appState = new AppState();

// Toast notification helper
window.showToast = function(msg, type = 'info') {
    if (leaving) sessionStorage.setItem('rc_notice', msg); // the lobby shows it
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `app-toast toast-${type}`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    // The coloured edge shows the type, so leading emoji are dropped
    toast.textContent = msg.replace(/^(\p{Extended_Pictographic}\uFE0F?\s*)+/u, '');
    container.appendChild(toast);
    while (container.children.length > 3) container.firstChild.remove();
    setTimeout(() => {
        toast.classList.add('fade-out');
        setTimeout(() => toast.remove(), 300);
    }, 2800);
};

// ---------- Games ----------
// Restarts a CSS animation class on an element
window.replayAnimation = (el, cls) => {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
};

const readInput = (id, apply) => {
    const el = document.getElementById(id);
    if (el) apply(el.value);
};
const activateFirstTab = selector => {
    document.querySelectorAll(selector).forEach((b, i) => b.classList.toggle('active', i === 0));
};

// ref: global used by inline handlers, chips: id prefix of the chip bar,
// sync: makes a new game match the controls already on screen
const GAME_VIEWS = {
    'game-dragon-tiger': { cls: 'DragonTigerGame', ref: 'dragonTigerGame', chips: 'dt', bet: 50 },
    'game-color': { cls: 'ColorPredictionGame', ref: 'colorGame', chips: 'color', bet: 50, sync: () => activateFirstTab('.wingo-mode-tab') },
    'game-andar-bahar': { cls: 'AndarBaharGame', ref: 'andarBaharGame', chips: 'ab', bet: 50 },
    'game-teen-patti': { cls: 'TeenPattiGame', ref: 'teenPattiGame', chips: 'tp', bet: 50 },
    'game-rummy': { cls: 'RummyGame', ref: 'rummyGame', chips: 'rummy', chipValues: [1, 2, 5, 10], bet: 2 },
    'game-aviator': { cls: 'AviatorGame', ref: 'aviatorGame' },
    'game-mines': { cls: 'MinesGame', ref: 'minesGame', chips: 'mines', bet: 100, sync: g => readInput('mines-count-select', v => g.setMineCount(v)) },
    'game-balloon': { cls: 'BalloonManiaGame', ref: 'balloonManiaGame', chips: 'bm', bet: 100 },
    'game-chicken-road': { cls: 'ChickenRoadGame', ref: 'chickenRoadGame', chips: 'chicken', bet: 100, sync: g => readInput('chicken-diff-select', v => g.setDifficulty(v)) },
    'game-fortune-gems': { cls: 'FortuneGemsGame', ref: 'fortuneGemsGame', chips: 'fg', bet: 50 },
    'game-gem-temple': { cls: 'GemTempleGame', ref: 'gemTempleGame', chips: 'gt', chipValues: [10, 50, 100, 500, 1000, 5000], bet: 100 },
    'game-sky-builder': { cls: 'SkyBuilderGame', ref: 'skyBuilderGame', sync: g => g.setAmount(document.getElementById('sb-amount').value) },
    'game-tower-rush': { cls: 'TowerRushGame', ref: 'towerRushGame', chips: 'tower', bet: 100, sync: g => readInput('tower-diff-select', v => g.setDifficulty(v)) },
    'game-crash': { cls: 'CrashGame', ref: 'crashGame' },
    'game-limbo': { cls: 'LimboGame', ref: 'limboGame', chips: 'limbo', bet: 100, sync: g => { readInput('limbo-target-input', v => g.setTarget(v)); g.showTarget(); } },
    'game-dice': { cls: 'DiceGame', ref: 'diceGame', chips: 'dice', bet: 100, sync: g => readInput('dice-slider', v => g.setSlider(v)) },
    'game-coin-flip': { cls: 'CoinFlipGame', ref: 'coinFlipGame', chips: 'coin', chipValues: [50, 100, 500, 1000, 5000], bet: 100 },
    'game-scratch': { cls: 'ScratchGame', ref: 'scratchGame', chips: 'scratch', bet: 100 },
    'game-wheelout': { cls: 'WheelOutGame', ref: 'wheelOutGame', chips: 'wheelout', bet: 100 },
    'game-tappy-bird': { cls: 'TappyBirdGame', ref: 'tappyBirdGame' },
    'game-aim-and-win': { cls: 'AimAndWinGame', ref: 'aimAndWinGame' },
    'game-k3': { cls: 'K3LotreGame', ref: 'k3Game', chips: 'k3', bet: 50 },
    'game-5d': { cls: 'FiveDLotreGame', ref: 'fiveDGame', chips: 'fived', bet: 50, sync: g => { activateFirstTab('.fived-pos-tab'); g.setPosition('A', document.querySelector('.fived-pos-tab')); } },
    'game-trx': { cls: 'TrxWinGoGame', ref: 'trxGame', chips: 'trx', bet: 50 }
};
const remember = (key, value) => sessionStorage.setItem(`rc_${key}`, JSON.stringify(value));
const recall = key => JSON.parse(sessionStorage.getItem(`rc_${key}`));
const gameName = location.pathname.split('/').filter(Boolean).pop(); // /play/mines
let leaving = false;

function setGameBet(game, amount) {
    if (game.setBet) game.setBet(amount);
    else if (game.setBoot) game.setBoot(amount);
    else game.selectedChip = amount;
}

// Settles or refunds whatever is open in the current game, then closes it
function leaveActiveGame() {
    const game = window.appState.activeGame;
    window.appState.activeGame = null;
    if (!game) return;
    if (game.history) remember(`history_${gameName}`, game.history);
    if (game.destroy) game.destroy();
}

// open: a dialog of the lobby. It brings the player back to this game afterwards
const lobbyLink = open => `/?open=${open}&next=${gameName}`;

// Every way out of the game goes through here. A table answers before its connection may end, because it can give chips back
async function leavePage(url) {
    if (leaving) return;
    leaving = true;
    const game = window.appState.activeGame;
    leaveActiveGame();
    for (const end = Date.now() + 3000; game?.socket?.connected && Date.now() < end;) await new Promise(resolve => setTimeout(resolve, 20));
    location.href = url;
}

function openGame() {
    const config = GAME_VIEWS[`game-${gameName}`];
    if (!config) return location.replace('/');
    if (!window.gameStatus.canEnter(gameName)) {
        sessionStorage.setItem('rc_notice', 'Yeh game abhi band hai.');
        return location.replace('/');
    }
    const screen = document.getElementById(`view-game-${gameName}`);
    screen.classList.add('active-view');
    document.title = `${screen.querySelector('.game-view-title').textContent.trim()} | Royal Club`;
    let recent = [];
    try { recent = JSON.parse(localStorage.getItem('rc_recent')) || []; } catch (e) { /* start again */ }
    localStorage.setItem('rc_recent', JSON.stringify([gameName, ...recent.filter(g => g !== gameName)].slice(0, 6)));

    const game = new window[config.cls]();
    window[config.ref] = game;
    window.appState.activeGame = game;
    if (game.history) game.history = recall(`history_${gameName}`) || game.history;
    if (config.chips) {
        const chip = recall(`chip_${config.chips}`) || config.bet;
        setGameBet(game, chip);
        setupChipButtons(config, chip);
    }
    game.init();
    if (config.sync) config.sync(game);
}

// Closing or reloading the tab settles open bets the same way as going back to the lobby
window.addEventListener('pagehide', () => {
    leaveActiveGame();
});
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });

// Chip bar: the highlighted chip always matches what the game will actually bet
function setupChipButtons(config, chosen) {
    const container = document.getElementById(`${config.chips}-chips`);
    if (!container) return;
    container.innerHTML = (config.chipValues || [10, 50, 100, 500, 1000, 5000]).map(c => `
        <button class="chip-btn ${c === chosen ? 'active' : ''}" data-val="${c}">₹${c.toLocaleString()}</button>
    `).join('');

    container.addEventListener('click', e => {
        const btn = e.target.closest('.chip-btn');
        const game = window[config.ref];
        if (!btn || !game) return;
        window.soundSystem.chip();
        setGameBet(game, Number(btn.dataset.val));
        const actual = game.betAmount ?? game.ticketPrice ?? game.boot ?? game.selectedChip;
        remember(`chip_${config.chips}`, actual);
        container.querySelectorAll('.chip-btn').forEach(b => b.classList.toggle('active', Number(b.dataset.val) === actual));
    });
}

// Reusable Labeled Wheel SVG Renderer (aligns slice 0 starting at 12 o'clock clockwise)
window.renderLabeledWheelSVG = function(containerId, segments) {
    const el = document.getElementById(containerId);
    if (!el || !segments || !segments.length) return;

    const size = 300;
    const cx = 150;
    const cy = 150;
    const r = 142;
    const n = segments.length;
    const segAngle = 360 / n;

    let paths = '';
    let labels = '';

    for (let i = 0; i < n; i++) {
        const startDeg = i * segAngle - 90;
        const endDeg = (i + 1) * segAngle - 90;
        const startRad = (startDeg * Math.PI) / 180;
        const endRad = (endDeg * Math.PI) / 180;

        const x1 = cx + r * Math.cos(startRad);
        const y1 = cy + r * Math.sin(startRad);
        const x2 = cx + r * Math.cos(endRad);
        const y2 = cy + r * Math.sin(endRad);
        const largeArc = segAngle > 180 ? 1 : 0;

        const seg = segments[i];
        paths += `<path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${seg.color}" stroke="#15191c" stroke-width="2" />`;

        // Label positioned radially inside slice
        const midDeg = startDeg + segAngle / 2;
        const midRad = (midDeg * Math.PI) / 180;
        const textR = r * 0.64;
        const tx = cx + textR * Math.cos(midRad);
        const ty = cy + textR * Math.sin(midRad);
        const textColor = seg.textColor || '#ffffff';
        const fontSize = n >= 10 ? 13 : 15;

        labels += `<text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" fill="${textColor}" font-size="${fontSize}" font-weight="700" font-family="Archivo, sans-serif" text-anchor="middle" dominant-baseline="central" transform="rotate(${midDeg + 90} ${tx.toFixed(2)} ${ty.toFixed(2)})">${seg.label}</text>`;

    }

    el.innerHTML = `
        <svg viewBox="0 0 ${size} ${size}" width="100%" height="100%" style="display:block; border-radius:50%;">
            ${paths}
            ${labels}
            <circle cx="${cx}" cy="${cy}" r="22" fill="#15191c" stroke="#dcb15c" stroke-width="3" />
        </svg>
    `;
};

// Modals
function openModal(id) {
    window.soundSystem.click();
    const modal = document.getElementById(id);
    if (modal) modal.classList.add('active');
}

function closeModal(id) {
    const modal = document.getElementById(id);
    if (modal) modal.classList.remove('active');
}

document.addEventListener('DOMContentLoaded', () => {
    window.appState.updateHeaderUI();
    Promise.all([window.authSystem.restore(), window.gameStatus.load()]).then(() => { if (!leaving) openGame(); });

    document.querySelectorAll('[data-open]').forEach(a => { a.href = lobbyLink(a.dataset.open); });
    document.querySelectorAll('.mbn-item').forEach(a => a.classList.toggle('active', a.pathname === `/play/${gameName}`));
    document.addEventListener('click', e => {
        const link = e.target.closest('a[href]');
        if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return; // a new tab does not leave this one
        e.preventDefault();
        window.soundSystem.click();
        leavePage(link.href);
    });

    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') document.querySelectorAll('.app-modal-overlay.active').forEach(m => m.classList.remove('active'));
    });
    document.querySelectorAll('.app-modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', e => { if (e.target === overlay) overlay.classList.remove('active'); });
    });

    // Resume AudioContext on first user interaction anywhere
    document.addEventListener('click', () => window.soundSystem.init(), { once: true });

    const soundBtn = document.getElementById('btn-sound-toggle');
    const showSound = () => {
        soundBtn.classList.toggle('is-muted', window.soundSystem.muted);
        soundBtn.setAttribute('aria-pressed', String(window.soundSystem.muted));
    };
    showSound();
    soundBtn.addEventListener('click', () => {
        window.showToast(window.soundSystem.toggleMute() ? 'Sound Muted' : 'Sound Enabled', 'info');
        showSound();
    });
});
