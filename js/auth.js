// The logged-in player of a game screen. Accounts, sessions and balances live on the server; logging in happens in the lobby (web/).
class AuthSystem {
    constructor() {
        this.currentUser = null;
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
        this.currentUser = res.user;
        window.appState.loadFromAuth();
    }

    // Places a bet in a game the server plays in one step. Returns the answer, or null if the account changed meanwhile.
    async placeBet(path, bet) {
        const { playerId } = this.currentUser;
        const request = { id: this.newId(), ...bet }; // steps of a round bring the id of the round
        let res;
        // The same id is sent again after a lost connection, so one press can never bet twice
        for (let attempt = 0; attempt < 3; attempt++) {
            res = await this.request(path, request);
            if (res.status !== 0 && res.status < 500) break;
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        return this.currentUser && this.currentUser.playerId === playerId ? res : null;
    }

    // Every balance comes from the server
    setServerBalance(balance) {
        if (!this.currentUser) return;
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
}

window.authSystem = new AuthSystem();

// The lobby logs in and comes back to this game
window.askLogin = () => leavePage(lobbyLink('login'));
