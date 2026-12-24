// The connection of a live game, leaving it and the countdown, for the screens in play.html. web/lib/room.ts is the same for React.
// The server decides everything; a screen only shows the state and sends choices.
class TableClient {
    // A screen defines: path, title, hintId, showState(before, state), render(notice), renderButtons(),
    // hintText(secondsLeft) and recordHand(leaving)
    constructor() {
        this.socket = null;
        this.table = null;      // last state from the server, null before the first
        this.connected = false;
        this.waiting = false;   // a choice was sent and the server has not answered yet
        this.closed = false;
        this.recordedHand = null;
        this.notice = '';
        this.deadline = 0;
        this.retryDelay = 1000;
        this.clock = setInterval(() => this.renderClock(), 250);
    }

    get loggedIn() { return !!window.authSystem.currentUser; }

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

    // ---------- Closing ----------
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
