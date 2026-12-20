// Main Application Controller & State
class AppState {
    constructor() {
        this.wallet = 10000;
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
        } else if (window.authSystem) {
            this.wallet = window.authSystem.getGuestWallet();
            this.username = 'Guest Player';
            this.playerId = 'GUEST';
        } else {
            this.wallet = parseInt(localStorage.getItem('gp_wallet')) || 10000;
            this.username = localStorage.getItem('gp_user') || 'VIP_Player';
            this.playerId = 'VIP';
        }
        if (refreshUI) this.updateHeaderUI();
    }

    save(isWin = false, winDelta = 0) {
        if (window.authSystem) {
            window.authSystem.syncWallet(this.wallet, isWin, winDelta);
        } else {
            localStorage.setItem('gp_wallet', this.wallet);
            localStorage.setItem('gp_user', this.username);
        }
        this.updateHeaderUI();
    }

    addWallet(amount) {
        const cleanAmt = Math.floor(amount);
        this.wallet += cleanAmt;
        this.save(true, cleanAmt);
        this.animateBalanceChange('+₹' + cleanAmt, 'positive');
    }

    deductWallet(amount) {
        this.wallet = Math.max(0, this.wallet - Math.floor(amount));
        this.save(false, 0);
        this.animateBalanceChange('-₹' + Math.floor(amount), 'negative');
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
                authBtn.textContent = '👤 Profile';
                authBtn.classList.remove('btn-auth-highlight');
                authBtn.onclick = () => openProfileModal();
            } else {
                authBtn.textContent = '🔐 Login / Register';
                authBtn.classList.add('btn-auth-highlight');
                authBtn.onclick = () => {
                    switchAuthTab('register');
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
    let icon = 'ℹ️';
    if (type === 'success') icon = '🎉';
    if (type === 'error') icon = '⚠️';
    if (type === 'warning') icon = '🔔';

    toast.innerHTML = `<span class="toast-icon">${icon}</span><span class="toast-text">${msg}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.classList.add('fade-out');
        setTimeout(() => toast.remove(), 400);
    }, 2800);
};

// Navigation controller
function switchView(viewName) {
    window.soundSystem.click();

    // Destroy active game if exiting
    if (window.appState.activeGame && window.appState.activeGame.destroy) {
        window.appState.activeGame.destroy();
        window.appState.activeGame = null;
        window.appState.activeGameType = null;
    }

    // Hide all view screens
    document.querySelectorAll('.view-screen').forEach(el => el.classList.remove('active-view'));

    if (viewName === 'dashboard') {
        const dash = document.getElementById('view-dashboard');
        if (dash) dash.classList.add('active-view');
        window.appState.currentView = 'dashboard';
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
    }

    // Game views
    const gameScreen = document.getElementById(`view-${viewName}`);
    if (gameScreen) {
        gameScreen.classList.add('active-view');
        window.appState.currentView = viewName;
        window.scrollTo({ top: 0, behavior: 'smooth' });

        // Instantiate corresponding game
        if (viewName === 'game-dragon-tiger') {
            window.dragonTigerGame = new window.DragonTigerGame();
            window.dragonTigerGame.init();
            window.appState.activeGame = window.dragonTigerGame;
        } else if (viewName === 'game-color') {
            window.colorGame = new window.ColorPredictionGame();
            window.colorGame.init();
            window.appState.activeGame = window.colorGame;
        } else if (viewName === 'game-andar-bahar') {
            window.andarBaharGame = new window.AndarBaharGame();
            window.andarBaharGame.init();
            window.appState.activeGame = window.andarBaharGame;
        } else if (viewName === 'game-teen-patti') {
            window.teenPattiGame = new window.TeenPattiGame();
            window.teenPattiGame.init();
            window.appState.activeGame = window.teenPattiGame;
        } else if (viewName === 'game-rummy') {
            window.rummyGame = new window.RummyGame();
            window.rummyGame.init();
            window.appState.activeGame = window.rummyGame;
        } else if (viewName === 'game-aviator') {
            window.aviatorGame = new window.AviatorGame();
            window.aviatorGame.init();
            window.appState.activeGame = window.aviatorGame;
        } else if (viewName === 'game-mines') {
            window.minesGame = new window.MinesGame();
            window.minesGame.init();
            window.appState.activeGame = window.minesGame;
        } else if (viewName === 'game-balloon') {
            window.balloonManiaGame = new window.BalloonManiaGame();
            window.balloonManiaGame.init();
            window.appState.activeGame = window.balloonManiaGame;
        } else if (viewName === 'game-chicken-road') {
            window.chickenRoadGame = new window.ChickenRoadGame();
            window.chickenRoadGame.init();
            window.appState.activeGame = window.chickenRoadGame;
        } else if (viewName === 'game-fortune-gems') {
            window.fortuneGemsGame = new window.FortuneGemsGame();
            window.fortuneGemsGame.init();
            window.appState.activeGame = window.fortuneGemsGame;
        } else if (viewName === 'game-tower-rush') {
            window.towerRushGame = new window.TowerRushGame();
            window.towerRushGame.init();
            window.appState.activeGame = window.towerRushGame;
        } else if (viewName === 'game-limbo') {
            window.limboGame = new window.LimboGame();
            window.limboGame.init();
            window.appState.activeGame = window.limboGame;
        } else if (viewName === 'game-dice') {
            window.diceGame = new window.DiceGame();
            window.diceGame.init();
            window.appState.activeGame = window.diceGame;
        } else if (viewName === 'game-scratch') {
            window.scratchGame = new window.ScratchGame();
            window.scratchGame.init();
            window.appState.activeGame = window.scratchGame;
        } else if (viewName === 'game-wheelout') {
            window.wheelOutGame = new window.WheelOutGame();
            window.wheelOutGame.init();
            window.appState.activeGame = window.wheelOutGame;
        } else if (viewName === 'game-tappy-bird') {
            window.tappyBirdGame = new window.TappyBirdGame();
            window.tappyBirdGame.init();
            window.appState.activeGame = window.tappyBirdGame;
        } else if (viewName === 'game-aim-and-win') {
            window.aimAndWinGame = new window.AimAndWinGame();
            window.aimAndWinGame.init();
            window.appState.activeGame = window.aimAndWinGame;
        } else if (viewName === 'game-k3') {
            window.k3Game = new window.K3LotreGame();
            window.k3Game.init();
            window.appState.activeGame = window.k3Game;
        } else if (viewName === 'game-5d') {
            window.fiveDGame = new window.FiveDLotreGame();
            window.fiveDGame.init();
            window.appState.activeGame = window.fiveDGame;
        } else if (viewName === 'game-trx') {
            window.trxGame = new window.TrxWinGoGame();
            window.trxGame.init();
            window.appState.activeGame = window.trxGame;
        }
    }
}

// Chip Selector Helper
function setupChipButtons(gamePrefix, callback, defaultVal = 50) {
    const chips = [10, 50, 100, 500, 1000, 5000];
    const container = document.getElementById(`${gamePrefix}-chips`);
    if (!container) return;

    container.innerHTML = chips.map(c => `
        <button class="chip-btn ${c === defaultVal ? 'active' : ''}" data-val="${c}">
            <div class="chip-inner">₹${c}</div>
        </button>
    `).join('');

    container.querySelectorAll('.chip-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            window.soundSystem.chip();
            container.querySelectorAll('.chip-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const val = parseInt(btn.getAttribute('data-val'));
            callback(val);
        });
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
    let pegs = '';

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
        paths += `<path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${seg.color}" stroke="#ffd700" stroke-width="2" />`;

        // Label positioned radially inside slice
        const midDeg = startDeg + segAngle / 2;
        const midRad = (midDeg * Math.PI) / 180;
        const textR = r * 0.64;
        const tx = cx + textR * Math.cos(midRad);
        const ty = cy + textR * Math.sin(midRad);
        const textColor = seg.textColor || '#ffffff';
        const fontSize = n >= 10 ? 13 : 15;

        labels += `<text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" fill="${textColor}" font-size="${fontSize}" font-weight="900" font-family="Poppins, sans-serif" text-anchor="middle" dominant-baseline="central" transform="rotate(${midDeg + 90} ${tx.toFixed(2)} ${ty.toFixed(2)})" style="text-shadow: 0 1px 3px rgba(0,0,0,0.85);">${seg.label}</text>`;

        // Rim peg on boundary
        const px = cx + (r - 5) * Math.cos(startRad);
        const py = cy + (r - 5) * Math.sin(startRad);
        pegs += `<circle cx="${px.toFixed(2)}" cy="${py.toFixed(2)}" r="4" fill="#fff" stroke="#b45309" stroke-width="1.5" />`;
    }

    el.innerHTML = `
        <svg viewBox="0 0 ${size} ${size}" width="100%" height="100%" style="display:block; border-radius:50%;">
            ${paths}
            ${labels}
            ${pegs}
            <circle cx="${cx}" cy="${cy}" r="24" fill="#121626" stroke="#ffd700" stroke-width="4" />
            <text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-size="18">👑</text>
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

// Add Demo Cash function
function addDemoCash(amt) {
    window.appState.addWallet(amt);
    window.soundSystem.win();
    window.showToast(`₹${amt.toLocaleString()} Demo Chips added to your wallet!`, 'success');
    closeModal('modal-deposit');
}

// Daily Spin Wheel (with visible prize labels & exact top-pointer landing math)
const DAILY_SPIN_SEGMENTS = [
    { val: 200,   label: '₹200',    color: '#ef4444' },
    { val: 500,   label: '₹500',    color: '#f59e0b', textColor: '#000' },
    { val: 1000,  label: '₹1,000',  color: '#10b981' },
    { val: 2000,  label: '₹2,000',  color: '#06b6d4', textColor: '#000' },
    { val: 5000,  label: '₹5,000',  color: '#8b5cf6' },
    { val: 10000, label: '₹10,000', color: '#ec4899' }
];
let isSpinning = false;
let dailySpinRotation = 0;

function spinWheel() {
    if (isSpinning) return;
    const wheel = document.getElementById('spin-disc');
    const resEl = document.getElementById('daily-spin-result');
    const btn = document.getElementById('daily-spin-btn');
    if (!wheel) return;

    isSpinning = true;
    if (btn) btn.disabled = true;
    if (resEl) resEl.innerHTML = '<span style="color:#ffd700;">🎡 Spinning... Good Luck!</span>';
    window.soundSystem.cardFlip();

    const n = DAILY_SPIN_SEGMENTS.length;
    const segAngle = 360 / n;
    const pickedIdx = Math.floor(Math.random() * n);
    const winSeg = DAILY_SPIN_SEGMENTS[pickedIdx];

    // Align slice center directly under top pointer (12 o'clock)
    const sliceCenterFromTop = pickedIdx * segAngle + segAngle / 2;
    const targetMod = (360 - (sliceCenterFromTop % 360)) % 360;
    const currentMod = ((dailySpinRotation % 360) + 360) % 360;
    const deltaMod = (targetMod - currentMod + 360) % 360;
    const jitter = (Math.random() - 0.5) * (segAngle * 0.4);

    dailySpinRotation += 360 * 6 + deltaMod + jitter;
    wheel.style.transition = 'transform 3.8s cubic-bezier(0.12, 0.9, 0.22, 1)';
    wheel.style.transform = `rotate(${dailySpinRotation}deg)`;

    setTimeout(() => {
        isSpinning = false;
        if (btn) btn.disabled = false;
        window.appState.addWallet(winSeg.val);
        window.soundSystem.win();
        if (resEl) {
            resEl.innerHTML = `<span style="color:#00e676; font-weight:800;">🎯 Landed on ${winSeg.label}! Added to Wallet!</span>`;
        }
        window.showToast(`🎉 Lucky Spin stopped on ${winSeg.label}!`, 'success');
    }, 3950);
}

// Category filter on dashboard - Fixed cross-browser event handling
function filterGames(category, eventRef) {
    window.soundSystem.click();
    document.querySelectorAll('.cat-pill').forEach(p => p.classList.remove('active'));
    
    // Safely resolve clicked element
    const clickedBtn = (eventRef && eventRef.currentTarget) || (window.event && window.event.currentTarget);
    if (clickedBtn) {
        clickedBtn.classList.add('active');
    }

    const cards = document.querySelectorAll('.game-card');
    cards.forEach(card => {
        const cat = card.getAttribute('data-category');
        if (category === 'all' || cat.includes(category)) {
            card.style.display = 'flex';
        } else {
            card.style.display = 'none';
        }
    });
}

// Sidebar navigation helper
function sidebarNav(category, btnEl) {
    if (window.appState.currentView !== 'dashboard') {
        switchView('dashboard');
    }
    document.querySelectorAll('.sidebar-nav-item').forEach(item => item.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');

    const pills = document.querySelectorAll('.cat-pill');
    pills.forEach(p => {
        p.classList.remove('active');
        if ((p.getAttribute('onclick') || '').includes(`'${category}'`)) {
            p.classList.add('active');
        }
    });

    const cards = document.querySelectorAll('.game-card');
    cards.forEach(card => {
        const cat = card.getAttribute('data-category') || '';
        card.style.display = (category === 'all' || cat.includes(category)) ? 'flex' : 'none';
    });
}

// Instant Game Search
function searchGames(query) {
    const q = (query || '').trim().toLowerCase();
    if (window.appState.currentView !== 'dashboard' && q.length > 0) {
        switchView('dashboard');
    }
    const cards = document.querySelectorAll('.game-card');
    cards.forEach(card => {
        const name = (card.getAttribute('data-name') || '').toLowerCase();
        const title = (card.querySelector('.game-title')?.textContent || '').toLowerCase();
        card.style.display = (!q || name.includes(q) || title.includes(q)) ? 'flex' : 'none';
    });
}

// Rotate Provably Fair Client Seed
function rotateFairSeed() {
    if (!window.fairnessEngine) return;
    const newSeed = window.fairnessEngine.rotateClientSeed();
    if (window.soundSystem) window.soundSystem.click();
    window.showToast(`🛡️ New Provably Fair Client Seed: ${newSeed} (Nonce reset to 1)`, 'success');
}

// Periodic live winner notification simulator
function startLiveWinnerFeed() {
    const games = [
        'Aviator', 'Mines', 'Dragon vs Tiger', 'Fortune Gems', 'Chicken Road',
        '3 Patti', 'Color Prediction', 'Tower Rush', 'Limbo', 'Wheel Out',
        'Balloon Mania', 'Andar Bahar', 'Rummy', 'Tappy Bird', 'Scratch & Win'
    ];
    setInterval(() => {
        const userDigits = Math.floor(Math.random() * 89 + 10);
        const winGame = games[Math.floor(Math.random() * games.length)];
        const amount = Math.floor(Math.random() * 450 + 50) * 100;
        const bannerTicker = document.getElementById('live-ticker-text');
        if (bannerTicker) {
            bannerTicker.textContent = `🔥 User 98***${userDigits} just won ₹${amount.toLocaleString()} in ${winGame}! | 🏆 Mega Jackpot Pool: ₹12,48,900 | 🛡️ Provably Fair RNG`;
        }
    }, 5500);

    if (window.fairnessEngine) {
        window.fairnessEngine.renderLiveFeed();
        setInterval(() => {
            if (window.appState.currentView === 'dashboard') {
                window.fairnessEngine.simulateBotBet();
            }
        }, 4200);
    }
}

// Initialization on DOM Ready
document.addEventListener('DOMContentLoaded', () => {
    window.appState.loadFromAuth(true);
    startLiveWinnerFeed();

    // Prompt Register/Login once per session if user is not logged in
    if (window.authSystem && !window.authSystem.currentUser && !sessionStorage.getItem('gp_auth_prompted')) {
        sessionStorage.setItem('gp_auth_prompted', '1');
        setTimeout(() => {
            if (typeof switchAuthTab === 'function') switchAuthTab('register');
            openModal('modal-auth');
        }, 400);
    }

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
            soundBtn.textContent = isMuted ? '🔇' : '🔊';
            window.showToast(isMuted ? 'Sound Muted' : 'Sound Enabled', 'info');
        });
    }

    // Render labeled Daily Spin Wheel SVG
    if (window.renderLabeledWheelSVG) {
        window.renderLabeledWheelSVG('spin-disc', DAILY_SPIN_SEGMENTS);
    }

    // Set up chip selectors for each game
    setupChipButtons('dt', val => { if (window.dragonTigerGame) window.dragonTigerGame.selectedChip = val; }, 50);
    setupChipButtons('color', val => { if (window.colorGame) window.colorGame.selectedChip = val; }, 50);
    setupChipButtons('ab', val => { if (window.andarBaharGame) window.andarBaharGame.selectedChip = val; }, 50);
    setupChipButtons('tp', val => { if (window.teenPattiGame) window.teenPattiGame.setBoot(val); }, 50);

    // Chip selectors for new games (default ₹100, Fortune Gems ₹50)
    setupChipButtons('aviator', val => { if (window.aviatorGame) window.aviatorGame.setBet(val); }, 100);
    setupChipButtons('mines', val => { if (window.minesGame) window.minesGame.setBet(val); }, 100);
    setupChipButtons('bm', val => { if (window.balloonManiaGame) window.balloonManiaGame.setBet(val); }, 100);
    setupChipButtons('chicken', val => { if (window.chickenRoadGame) window.chickenRoadGame.setBet(val); }, 100);
    setupChipButtons('fg', val => { if (window.fortuneGemsGame) window.fortuneGemsGame.setBet(val); }, 50);
    setupChipButtons('tower', val => { if (window.towerRushGame) window.towerRushGame.setBet(val); }, 100);
    setupChipButtons('limbo', val => { if (window.limboGame) window.limboGame.setBet(val); }, 100);
    setupChipButtons('dice', val => { if (window.diceGame) window.diceGame.setBet(val); }, 100);
    setupChipButtons('scratch', val => { if (window.scratchGame) window.scratchGame.setBet(val); }, 100);
    setupChipButtons('wheelout', val => { if (window.wheelOutGame) window.wheelOutGame.setBet(val); }, 100);
    setupChipButtons('tappy', val => { if (window.tappyBirdGame) window.tappyBirdGame.setBet(val); }, 100);
    setupChipButtons('aim', val => { if (window.aimAndWinGame) window.aimAndWinGame.setBet(val); }, 100);
    setupChipButtons('k3', val => { if (window.k3Game) window.k3Game.selectedChip = val; }, 50);
    setupChipButtons('fived', val => { if (window.fiveDGame) window.fiveDGame.selectedChip = val; }, 50);
    setupChipButtons('trx', val => { if (window.trxGame) window.trxGame.selectedChip = val; }, 50);
});

// Royal Club Promotion & Agent Referral Modal helpers
function openPromoModal() {
    const codeEl = document.getElementById('promo-invite-code');
    const id = (window.appState && window.appState.playerId && window.appState.playerId !== 'GUEST')
        ? window.appState.playerId
        : 'RC-845226';
    if (codeEl) codeEl.textContent = id;
    openModal('modal-promotion');
}

function copyInviteLink() {
    const codeEl = document.getElementById('promo-invite-code');
    const code = codeEl ? codeEl.textContent : 'RC-845226';
    const link = `${window.location.origin}/?invite=${code}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(() => {
            window.showToast(`🎁 Invite link copied! Code: ${code}`, 'success');
        }).catch(() => {
            window.showToast(`Invite Code: ${code}`, 'info');
        });
    } else {
        window.showToast(`Invite Code: ${code}`, 'info');
    }
}
