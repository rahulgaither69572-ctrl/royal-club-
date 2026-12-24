// What the screens of all multiplayer tables share: the connection, joining, leaving and the countdown.
// The server decides everything (server/table.js); a screen only shows the state and sends choices.
class TableClient {
    // A screen defines: path, title, hintId, showState(before, state), render(notice), renderButtons(),
    // hintText(secondsLeft) and recordHand(leaving)
    constructor(boot) {
        this.boot = boot;       // boot, or chips per point: what the player chose for the next table
        this.socket = null;
        this.table = null;      // last state from the server, null while not seated
        this.connected = false;
        this.waiting = false;   // a choice was sent and the server has not answered yet
        this.closed = false;
        this.recordedHand = null;
        this.notice = '';
        this.deadline = 0;
        this.retryDelay = 1000;
        this.clock = setInterval(() => this.renderClock(), 250);
    }

    get entry() { return this.boot * 80; } // chips needed to join, see entry() on the server
    get loggedIn() { return !!window.authSystem.currentUser; }
    get me() { return this.table && this.table.players.find(p => p.you); }

    setBoot(val) {
        if (this.table) {
            window.showToast('Table badalne ke liye pehle yeh table chhodein.', 'info');
            return;
        }
        this.boot = val;
        this.render();
    }

    init() {
        this.render();
        if (this.loggedIn) this.connect();
    }

    // ---------- Connection ----------
    connect() {
        // Reconnecting is done here, because after some reasons it must not happen
        const socket = window.io({ transports: ['websocket'], reconnection: false, forceNew: true, auth: { game: this.path } });
        this.socket = socket;
        const { playerId } = window.authSystem.currentUser;
        let reason = '';
        socket.on('message', message => {
            if (this.closed) return this.finishLeaving(message, playerId);
            this.connected = true;
            this.retryDelay = 1000;
            this.receive(message);
        });
        socket.on('closed', why => { reason = why; });
        const lost = () => {
            socket.close();
            this.connected = false;
            this.waiting = false;
            if (this.closed) return;
            const final = {
                elsewhere: 'Game doosri window mein khul gaya hai. Yahan khelne ke liye page refresh karein.',
                blocked: 'Yeh account block hai. Support se baat karein.',
                password: 'Is account ka password badla gaya hai. Page refresh karke dobara login karein.'
            }[reason];
            if (final) {
                this.table = null;
                this.render(final);
                return;
            }
            this.render('Server se connection toot gaya. Dobara jod rahe hain...');
            this.retry = setTimeout(() => this.connect(), this.retryDelay);
            this.retryDelay = Math.min(this.retryDelay * 2, 10000);
        };
        socket.on('disconnect', lost);
        socket.on('connect_error', lost);
    }

    send(message) {
        if (!this.connected || this.waiting) return;
        this.waiting = true;
        this.socket.send(message);
        this.renderButtons();
    }

    receive(message) {
        this.waiting = false;
        if (message.type === 'error') {
            window.showToast(message.message, 'error');
            this.renderButtons();
        } else if (message.type === 'state') {
            const before = this.table;
            this.table = message;
            this.deadline = Date.now() + message.msLeft;
            this.showBalance(message.balance);
            this.showState(before, message);
            this.recordHand(false);
            this.render();
        } else {
            // 'left': the seat was given up. 'ready': connected, and no seat is held
            const wasSeated = !!this.table;
            this.recordHand(true);
            this.table = null;
            if (message.balance !== undefined) window.authSystem.setServerBalance(message.balance);
            if (message.message) window.showToast(message.message, 'warning');
            this.render(message.type === 'ready' && wasSeated ? 'Connection tootne ki wajah se seat chali gayi.' : '');
        }
    }

    showBalance(balance) { window.authSystem.setServerBalance(balance); }

    // ---------- Choices ----------
    async join() {
        if (!this.loggedIn) {
            switchAuthTab('login');
            openModal('modal-auth');
            return;
        }
        this.send({ type: 'join', boot: this.boot });
    }

    leave() {
        this.send({ type: 'leave' });
    }

    // ---------- Screen ----------
    render(notice = '') {
        this.notice = notice;
        this.renderClock();
        this.renderButtons();
    }

    // The status line, including the countdown
    renderClock() {
        const el = document.getElementById(this.hintId);
        if (!el || this.closed) return;
        const t = this.table;
        const secs = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000));
        let text;
        if (this.notice) text = this.notice;
        else if (!this.loggedIn) text = 'Real players ke saath khelne ke liye login karein.';
        else if (t && t.phase === 'waiting') text = 'Doosre player ka intezaar hai...';
        else if (t && t.phase === 'starting') text = `Hand ${secs}s mein shuru hoga.`;
        else if (t && t.phase === 'show') text = `${t.message} Agla hand ${secs}s mein.`;
        else text = this.hintText(secs);
        if (el.textContent !== text) el.textContent = text;
    }

    setButton(id, visible, text) {
        const btn = document.getElementById(id);
        btn.style.display = visible ? 'inline-block' : 'none';
        btn.disabled = this.waiting || (this.loggedIn && !this.connected);
        if (text) btn.textContent = text;
        return btn;
    }

    // The other players, starting from the seat after yours. fill(element, player) updates one seat
    renderOpponents(rowId, seatHTML, fill) {
        const row = document.getElementById(rowId);
        const me = this.me;
        const from = p => (p.seat - me.seat + 10) % 10;
        const others = this.table ? this.table.players.filter(p => !p.you).sort((a, b) => from(a) - from(b)) : [];
        const existing = new Map([...row.children].map(el => [el.dataset.key, el]));
        row.replaceChildren(...others.map(p => {
            const key = `${p.seat}:${p.name}`;
            let el = existing.get(key);
            if (!el) {
                el = document.createElement('div');
                el.className = 'tp-seat';
                el.dataset.key = key;
                el.innerHTML = seatHTML;
            }
            fill(el, p);
            return el;
        }));
    }

    // ---------- Closing ----------
    // Without giving anything up: for changing to another room when no bet is open
    disconnect() {
        this.closed = true;
        clearInterval(this.clock);
        clearTimeout(this.retry);
        if (this.socket) this.socket.close();
    }

    destroy() {
        this.closed = true;
        clearInterval(this.clock);
        clearTimeout(this.retry);
        const { socket } = this;
        if (!socket) return;
        if (!this.table || !socket.connected) {
            socket.close();
            return;
        }
        this.recordHand(true);
        // Stay connected until the server confirms, because it may give chips back
        socket.send({ type: 'leave' });
        setTimeout(() => socket.close(), 10000);
    }

    finishLeaving(message, playerId) {
        if (message.type !== 'left') return;
        const user = window.authSystem.currentUser;
        if (user && user.playerId === playerId) window.authSystem.setServerBalance(message.balance);
        this.socket.close();
    }
}

window.TableClient = TableClient;
