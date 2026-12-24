// Player accounts. Accounts, sessions and balances live on the server; only the guest wallet stays in this browser.
class AuthSystem {
    constructor() {
        this.GUEST_WALLET_KEY = 'gp_guest_wallet';
        this.currentUser = null;
        this.pending = []; // balance changes the server has not confirmed yet
        this.flushing = null;
        this.retryTimer = null;
    }

    async request(path, body) {
        try {
            const res = await fetch(`/api/${path}`, body ? {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
                keepalive: true // finish sending even if the page closes
            } : undefined);
            const data = await res.json();
            return { ...data, ok: res.ok, status: res.status, msg: data.error };
        } catch (e) {
            return { ok: false, status: 0, msg: 'Server se connection nahi ho paya. Thodi der baad try karein.' };
        }
    }

    // Picks up the session from the cookie when the page opens
    async restore() {
        const res = await this.request('me');
        if (!res.ok) return;
        leaveActiveGame(); // settle a game opened meanwhile on the guest wallet
        this.currentUser = res.user;
        window.appState.loadFromAuth();
        window.fairnessEngine.renderLiveFeed();
    }

    // Called as the page closes. The server ignores any change it already has.
    sendAllNow() {
        this.pending.forEach(change => this.request('wallet/changes', change));
    }

    async register(details) {
        return this.startSession('register', details);
    }

    async login(details) {
        return this.startSession('login', details);
    }

    async startSession(path, details) {
        const res = await this.request(path, details);
        if (res.ok) this.currentUser = res.user;
        return res;
    }

    async logout() {
        await this.flush();
        const res = await this.request('logout', {});
        if (res.ok) this.endSession();
        return res;
    }

    endSession() {
        clearTimeout(this.retryTimer);
        this.pending = [];
        this.currentUser = null;
    }

    syncWallet(walletAmount, isWin = false) {
        if (!this.currentUser) {
            localStorage.setItem(this.GUEST_WALLET_KEY, walletAmount);
            return;
        }
        const amount = walletAmount - this.currentUser.wallet;
        if (amount === 0) return;
        this.currentUser.wallet = walletAmount;
        this.pending.push({ id: this.newId(), playerId: this.currentUser.playerId, amount, win: isWin });
        this.flush();
    }

    // Places a bet in a game the server plays in one step. Returns the answer, or null if the account changed meanwhile.
    async placeBet(path, bet) {
        const { playerId } = this.currentUser;
        const request = { id: this.newId(), ...bet }; // steps of a round bring the id of the round
        await this.flush(); // results of other games first, so the server knows the balance
        let res;
        // The same id is sent again after a lost connection, so one press can never bet twice
        for (let attempt = 0; attempt < 3; attempt++) {
            res = await this.request(path, request);
            if (res.status !== 0 && res.status < 500) break;
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        return this.currentUser && this.currentUser.playerId === playerId ? res : null;
    }

    // Balance sent by a game that runs on the server
    setServerBalance(balance) {
        // With changes still on their way, the answer to the last one brings the right balance
        if (!this.currentUser || this.pending.length > 0) return;
        const change = balance - this.currentUser.wallet;
        if (change === 0) return;
        this.currentUser.wallet = balance;
        window.appState.loadFromAuth();
        window.appState.animateBalanceChange(`${change > 0 ? '+' : '−'}₹${Math.abs(change).toLocaleString()}`, change > 0 ? 'positive' : 'negative');
    }

    // crypto.randomUUID only exists on https and localhost, and phones may test over plain http
    newId() {
        const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
        return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
    }

    // Sends pending changes one by one, in order
    flush() {
        if (!this.flushing) this.flushing = this.sendPending().finally(() => { this.flushing = null; });
        return this.flushing;
    }

    async sendPending() {
        clearTimeout(this.retryTimer);
        while (this.pending.length > 0) {
            const res = await this.request('wallet/changes', this.pending[0]);
            if (res.ok) {
                this.pending.shift();
                if (this.pending.length === 0) {
                    this.currentUser = res.user;
                    window.appState.loadFromAuth();
                }
            } else if (res.status === 0 || res.status >= 500) {
                this.retryTimer = setTimeout(() => this.flush(), 3000);
                return;
            } else if (res.status === 401 || res.status === 409) {
                this.endSession();
                window.appState.loadFromAuth();
                window.showToast(res.msg, 'error');
                return;
            } else {
                this.pending.shift(); // refused for good: show the server's balance again
                const me = await this.request('me');
                if (me.ok && this.pending.length === 0) {
                    this.currentUser = me.user;
                    window.appState.loadFromAuth();
                }
            }
        }
    }

    getGuestWallet() {
        const saved = parseInt(localStorage.getItem(this.GUEST_WALLET_KEY));
        return isNaN(saved) ? 10000 : saved;
    }
}

window.authSystem = new AuthSystem();

// UI Helpers for Auth Modal & Profile Modal
function switchAuthTab(tab) {
    if (window.soundSystem) window.soundSystem.click();
    const loginTab = document.getElementById('tab-btn-login');
    const regTab = document.getElementById('tab-btn-register');
    const loginForm = document.getElementById('form-login');
    const regForm = document.getElementById('form-register');

    if (tab === 'login') {
        loginTab.classList.add('active');
        regTab.classList.remove('active');
        loginForm.style.display = 'flex';
        regForm.style.display = 'none';
    } else {
        regTab.classList.add('active');
        loginTab.classList.remove('active');
        regForm.style.display = 'flex';
        loginForm.style.display = 'none';
    }
}

// Blocks a second press while the server answers
async function withBusyForm(form, task) {
    const btn = form.querySelector('[type="submit"]');
    if (btn.disabled) return;
    btn.disabled = true;
    try {
        return await task();
    } finally {
        btn.disabled = false;
    }
}

async function handleRegisterSubmit(e) {
    e.preventDefault();
    switchView('dashboard'); // settle any open bet on the current wallet first
    const username = document.getElementById('reg-username').value;
    const mobile = document.getElementById('reg-mobile').value;
    const password = document.getElementById('reg-password').value;
    const referral = document.getElementById('reg-referral').value;

    const res = await withBusyForm(e.target, () => window.authSystem.register({ username, mobile, password, referral }));
    if (!res) return;
    if (!res.ok) {
        if (window.soundSystem) window.soundSystem.lose();
        window.showToast(res.msg, 'error');
        return;
    }

    window.appState.loadFromAuth();
    window.fairnessEngine.renderLiveFeed();
    closeModal('modal-auth');
    if (window.soundSystem) window.soundSystem.win();
    const extraMsg = res.bonusApplied ? ' (+₹2,000 Referral Bonus!)' : '';
    window.showToast(`🎉 Welcome ${res.user.username}! Player ID: ${res.user.playerId}${extraMsg}`, 'success');
    document.getElementById('form-register').reset();
}

async function handleLoginSubmit(e) {
    e.preventDefault();
    switchView('dashboard'); // settle any open bet on the current wallet first
    const identifier = document.getElementById('login-identifier').value;
    const password = document.getElementById('login-password').value;

    const res = await withBusyForm(e.target, () => window.authSystem.login({ identifier, password }));
    if (!res) return;
    if (!res.ok) {
        if (window.soundSystem) window.soundSystem.lose();
        window.showToast(res.msg, 'error');
        return;
    }

    window.appState.loadFromAuth();
    window.fairnessEngine.renderLiveFeed();
    closeModal('modal-auth');
    if (window.soundSystem) window.soundSystem.win();
    window.showToast(`👋 Welcome back ${res.user.username} (${res.user.playerId})!`, 'success');
    document.getElementById('form-login').reset();
}

function handleGuestContinue() {
    closeModal('modal-auth');
    window.showToast('Playing in Guest Mode. Register anytime to save your Player ID!', 'info');
}

function openProfileModal() {
    const user = window.authSystem.currentUser;
    if (!user) {
        switchAuthTab('login');
        openModal('modal-auth');
        return;
    }

    document.getElementById('prof-avatar').textContent = user.username.charAt(0).toUpperCase();
    document.getElementById('prof-username').textContent = user.username;
    document.getElementById('prof-playerid').textContent = user.playerId;
    document.getElementById('prof-vip').textContent = user.vipLevel || 'VIP 1';
    document.getElementById('prof-mobile').textContent = user.mobile;
    document.getElementById('prof-wallet').textContent = '₹' + user.wallet.toLocaleString();
    document.getElementById('prof-wins').textContent = '₹' + (user.totalWins || 0).toLocaleString();
    
    const dateStr = user.createdAt ? new Date(user.createdAt).toLocaleDateString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric'
    }) : 'Today';
    document.getElementById('prof-joined').textContent = dateStr;

    openModal('modal-profile');
}

function copyPlayerId() {
    const user = window.authSystem.currentUser;
    if (!user) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(user.playerId).then(() => {
            window.showToast(`Player ID ${user.playerId} copied!`, 'success');
        }).catch(() => {
            window.showToast(`Player ID: ${user.playerId}`, 'info');
        });
    } else {
        window.showToast(`Player ID: ${user.playerId}`, 'info');
    }
}

async function handleLogout() {
    switchView('dashboard'); // settle any open bet on this account first
    const res = await window.authSystem.logout();
    if (!res.ok) {
        window.showToast(res.msg, 'error');
        return;
    }
    window.appState.loadFromAuth();
    window.fairnessEngine.renderLiveFeed();
    closeModal('modal-profile');
    if (window.soundSystem) window.soundSystem.click();
    window.showToast('Logged out successfully! Login or Register a new account.', 'info');
    switchAuthTab('login');
    openModal('modal-auth');
}
