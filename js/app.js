// Main Application Controller & State
class AppState {
    constructor() {
        this.wallet = 0;
        this.username = 'Guest_Player';
        this.playerId = 'GUEST';
        this.currentView = 'dashboard';
        this.activeGame = null;
        this.activeGameType = null;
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

        const authBtn = document.getElementById('btn-header-auth');
        if (authBtn) {
            if (window.authSystem && window.authSystem.currentUser) {
                authBtn.textContent = 'Profile';
                authBtn.classList.remove('btn-auth-highlight');
                authBtn.onclick = () => openProfileModal();
            } else {
                authBtn.textContent = 'Log in';
                authBtn.classList.add('btn-auth-highlight');
                authBtn.onclick = () => {
                    switchAuthTab('login');
                    openModal('modal-auth');
                };
            }
        }
    }
}

window.appState = new AppState();

// Toast notification helper
window.showToast = function(msg, type = 'info') {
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
const selectedChips = {};
const gameHistories = {};

function setGameBet(game, amount) {
    if (game.setBet) game.setBet(amount);
    else if (game.setBoot) game.setBoot(amount);
    else game.selectedChip = amount;
}

// Settles or refunds whatever is open in the current game, then closes it
function leaveActiveGame() {
    const game = window.appState.activeGame;
    window.appState.activeGame = null;
    if (game && game.destroy) game.destroy();
}

function switchView(viewName, fromHistory = false) {
    const screen = document.getElementById(`view-${viewName}`);
    if (!screen) return;
    if (!window.gameStatus.canEnter(viewName)) {
        window.showToast('Yeh game abhi band hai.', 'info');
        return;
    }
    window.soundSystem.click();
    leaveActiveGame();

    document.querySelectorAll('.view-screen').forEach(el => el.classList.remove('active-view'));
    screen.classList.add('active-view');
    window.appState.currentView = viewName;
    window.scrollTo(0, 0);
    if (!fromHistory && (history.state?.view || 'dashboard') !== viewName) {
        history.pushState({ view: viewName }, '');
    }
    document.querySelectorAll('.mbn-item').forEach(b => b.classList.toggle('active', b.dataset.view === viewName));

    const config = GAME_VIEWS[viewName];
    if (!config) {
        window.gameStatus.load();
        return;
    }
    const game = new window[config.cls]();
    window[config.ref] = game;
    window.appState.activeGame = game;
    if (game.history) game.history = gameHistories[viewName] ??= game.history;
    if (config.chips) setGameBet(game, selectedChips[config.chips] || config.bet);
    game.init();
    if (config.sync) config.sync(game);
}

window.addEventListener('popstate', e => switchView(e.state?.view || 'dashboard', true));
// Closing or reloading the tab settles open bets the same way as going back to the lobby
window.addEventListener('pagehide', () => {
    leaveActiveGame();
});
window.addEventListener('pageshow', e => { if (e.persisted) switchView('dashboard', true); });

// Chip bar: the highlighted chip always matches what the game will actually bet
function setupChipButtons(config) {
    const container = document.getElementById(`${config.chips}-chips`);
    if (!container) return;
    container.innerHTML = (config.chipValues || [10, 50, 100, 500, 1000, 5000]).map(c => `
        <button class="chip-btn ${c === config.bet ? 'active' : ''}" data-val="${c}">₹${c.toLocaleString()}</button>
    `).join('');

    container.addEventListener('click', e => {
        const btn = e.target.closest('.chip-btn');
        const game = window[config.ref];
        if (!btn || !game) return;
        window.soundSystem.chip();
        setGameBet(game, Number(btn.dataset.val));
        const actual = game.betAmount ?? game.ticketPrice ?? game.boot ?? game.selectedChip;
        selectedChips[config.chips] = actual;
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

// Initialization on DOM Ready
document.addEventListener('DOMContentLoaded', () => {
    window.appState.loadFromAuth(true);
    const restored = window.authSystem.restore();
    initLobby();
    window.gameStatus.load();
    window.fairnessEngine.renderLiveFeed();

    // An invite link fills in the referral code on the register form
    const invite = new URLSearchParams(location.search).get('invite');
    if (invite) document.getElementById('reg-referral').value = invite.slice(0, 20);

    // A reset link from support fills in the form. The code leaves the address bar at once
    const reset = /^#reset=(RC-\d+)\.([0-9a-f]+)$/i.exec(location.hash);
    if (reset) {
        history.replaceState(null, '', location.pathname);
        document.getElementById('reset-playerid').value = reset[1];
        document.getElementById('reset-code').value = reset[2];
        switchAuthTab('reset');
        openModal('modal-auth');
    }

    // Prompt Register/Login once per session if user is not logged in
    restored.then(() => {
        if (reset || window.authSystem.currentUser || sessionStorage.getItem('gp_auth_prompted')) return;
        sessionStorage.setItem('gp_auth_prompted', '1');
        setTimeout(() => {
            if (window.appState.currentView !== 'dashboard') return;
            switchAuthTab('register');
            openModal('modal-auth');
        }, 400);
    });

    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') document.querySelectorAll('.app-modal-overlay.active').forEach(m => m.classList.remove('active'));
    });

    // Close modal when clicking outside on dark overlay
    document.querySelectorAll('.app-modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                overlay.classList.remove('active');
            }
        });
    });

    // Resume AudioContext on first user interaction anywhere
    document.addEventListener('click', () => {
        if (window.soundSystem) window.soundSystem.init();
    }, { once: true });

    // Sound toggle
    const soundBtn = document.getElementById('btn-sound-toggle');
    if (soundBtn) {
        soundBtn.addEventListener('click', () => {
            const isMuted = window.soundSystem.toggleMute();
            soundBtn.classList.toggle('is-muted', isMuted);
            soundBtn.setAttribute('aria-pressed', String(isMuted));
            window.showToast(isMuted ? 'Sound Muted' : 'Sound Enabled', 'info');
        });
    }

    window.rewards.drawWheel();
    Object.values(GAME_VIEWS).filter(c => c.chips).forEach(setupChipButtons);
});

// ---------- Invite ----------
const inviteCode = () => (window.appState.playerId === 'GUEST' ? null : window.appState.playerId);

function openPromoModal() {
    if (!inviteCode()) {
        window.showToast('Create a player ID first to get your invite code.', 'info');
        switchAuthTab('register');
        openModal('modal-auth');
        return;
    }
    document.getElementById('promo-invite-code').textContent = inviteCode();
    openModal('modal-promotion');
}

function copyInviteLink() {
    const code = inviteCode();
    const link = `${location.origin}${location.pathname}?invite=${code}`;
    const fallback = () => window.showToast(`Your invite code: ${code}`, 'info');
    if (!navigator.clipboard) return fallback();
    navigator.clipboard.writeText(link).then(() => window.showToast('Invite link copied.', 'success'), fallback);
}
