// Player Authentication, Unique Player ID & Per-User Wallet Persistence
class AuthSystem {
    constructor() {
        this.USERS_KEY = 'gp_users_db';
        this.SESSION_KEY = 'gp_current_player_id';
        this.GUEST_WALLET_KEY = 'gp_guest_wallet';
        this.users = this.loadUsers();
        this.currentUser = this.loadSession();
    }

    loadUsers() {
        try {
            const raw = localStorage.getItem(this.USERS_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch (e) {
            return {};
        }
    }

    saveUsers() {
        localStorage.setItem(this.USERS_KEY, JSON.stringify(this.users));
    }

    loadSession() {
        const sessionId = localStorage.getItem(this.SESSION_KEY);
        if (sessionId && this.users[sessionId]) {
            return this.users[sessionId];
        }
        return null;
    }

    hashPassword(pwd) {
        // Lightweight client-side obfuscation for demo storage
        let hash = 0;
        const str = String(pwd) + '_rc_salt_2026';
        for (let i = 0; i < str.length; i++) {
            hash = ((hash << 5) - hash) + str.charCodeAt(i);
            hash |= 0;
        }
        return 'h_' + Math.abs(hash).toString(36);
    }

    generateUniquePlayerId() {
        let id;
        do {
            const num = Math.floor(100000 + Math.random() * 900000);
            id = `RC-${num}`;
        } while (this.users[id]);
        return id;
    }

    register({ username, mobile, password, referral }) {
        const cleanName = (username || '').trim();
        const cleanMobile = (mobile || '').trim();
        const cleanPwd = (password || '').trim();
        const cleanRef = (referral || '').trim().toUpperCase();

        if (!/^[\p{L}\p{M}\p{N} ._-]{3,20}$/u.test(cleanName)) {
            return { ok: false, msg: 'Username 3-20 letters ka ho, sirf letters, numbers, space, . _ - ke saath.' };
        }
        if (!/^(\+91)?[6-9]\d{9}$/.test(cleanMobile) && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(cleanMobile)) {
            return { ok: false, msg: 'Valid 10-digit Mobile Number ya Email dalein!' };
        }
        if (cleanPwd.length < 4) {
            return { ok: false, msg: 'Password kam se kam 4 characters ka rakhein!' };
        }

        // Check duplicate mobile or username
        const existing = Object.values(this.users).find(
            u => u.mobile.toLowerCase() === cleanMobile.toLowerCase() ||
                 u.username.toLowerCase() === cleanName.toLowerCase()
        );
        if (existing) {
            return { ok: false, msg: 'Yeh Username ya Mobile pehle se registered hai! Login karein.' };
        }

        const playerId = this.generateUniquePlayerId();
        let bonusChips = 10000;
        const hasReferral = /^RC-\d{6}$/.test(cleanRef);
        if (cleanRef && !hasReferral) {
            return { ok: false, msg: 'Referral code RC-123456 jaisa hona chahiye. Nahi hai to khaali chhod dein.' };
        }
        if (hasReferral) {
            bonusChips += 2000; // Referral bonus
        }

        const newUser = {
            playerId,
            username: cleanName,
            mobile: cleanMobile,
            passwordHash: this.hashPassword(cleanPwd),
            wallet: bonusChips,
            vipLevel: 'VIP 1',
            totalWins: 0,
            createdAt: new Date().toISOString()
        };

        this.users[playerId] = newUser;
        this.saveUsers();

        this.currentUser = newUser;
        localStorage.setItem(this.SESSION_KEY, playerId);

        return { ok: true, user: newUser, bonusApplied: hasReferral };
    }

    login({ identifier, password }) {
        const cleanId = (identifier || '').trim().toLowerCase();
        const cleanPwd = (password || '').trim();

        if (!cleanId || !cleanPwd) {
            return { ok: false, msg: 'Player ID / Mobile aur Password dono dalein!' };
        }

        const foundUser = Object.values(this.users).find(
            u => u.playerId.toLowerCase() === cleanId ||
                 u.mobile.toLowerCase() === cleanId ||
                 u.username.toLowerCase() === cleanId
        );

        if (!foundUser) {
            return { ok: false, msg: 'Account nahi mila! Pehle Register karein.' };
        }

        if (foundUser.passwordHash !== this.hashPassword(cleanPwd)) {
            return { ok: false, msg: 'Galat Password! Dobara check karein.' };
        }

        this.currentUser = foundUser;
        localStorage.setItem(this.SESSION_KEY, foundUser.playerId);

        return { ok: true, user: foundUser };
    }

    logout() {
        this.currentUser = null;
        localStorage.removeItem(this.SESSION_KEY);
    }

    syncWallet(walletAmount, isWin = false, winDelta = 0) {
        if (this.currentUser) {
            this.currentUser.wallet = walletAmount;
            if (isWin && winDelta > 0) {
                this.currentUser.totalWins = (this.currentUser.totalWins || 0) + Math.floor(winDelta);
            }
            // Upgrade VIP level automatically on high balance/wins
            if (this.currentUser.totalWins >= 100000) this.currentUser.vipLevel = 'VIP 5 👑';
            else if (this.currentUser.totalWins >= 50000) this.currentUser.vipLevel = 'VIP 4';
            else if (this.currentUser.totalWins >= 20000) this.currentUser.vipLevel = 'VIP 3';
            else if (this.currentUser.totalWins >= 5000) this.currentUser.vipLevel = 'VIP 2';

            this.users[this.currentUser.playerId] = this.currentUser;
            this.saveUsers();
        } else {
            localStorage.setItem(this.GUEST_WALLET_KEY, walletAmount);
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

function handleRegisterSubmit(e) {
    e.preventDefault();
    switchView('dashboard'); // settle any open bet on the current wallet first
    const username = document.getElementById('reg-username').value;
    const mobile = document.getElementById('reg-mobile').value;
    const password = document.getElementById('reg-password').value;
    const referral = document.getElementById('reg-referral').value;

    const res = window.authSystem.register({ username, mobile, password, referral });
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

function handleLoginSubmit(e) {
    e.preventDefault();
    switchView('dashboard'); // settle any open bet on the current wallet first
    const identifier = document.getElementById('login-identifier').value;
    const password = document.getElementById('login-password').value;

    const res = window.authSystem.login({ identifier, password });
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

function handleLogout() {
    switchView('dashboard'); // settle any open bet on this account first
    window.authSystem.logout();
    window.appState.loadFromAuth();
    window.fairnessEngine.renderLiveFeed();
    closeModal('modal-profile');
    if (window.soundSystem) window.soundSystem.click();
    window.showToast('Logged out successfully! Login or Register a new account.', 'info');
    switchAuthTab('login');
    openModal('modal-auth');
}
