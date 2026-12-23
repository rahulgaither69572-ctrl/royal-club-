// 3 Patti screen. The server deals, keeps the turns and moves the chips (server/teenPatti.js);
// this file only shows the table and sends the player's choices.
class TeenPattiGame {
    constructor() {
        this.boot = 50;
        this.minBoots = 80;
        this.socket = null;
        this.table = null;      // last state from the server, null while not seated
        this.connected = false;
        this.waiting = false;   // a choice was sent and the server has not answered yet
        this.closed = false;
        this.recordedHand = null;
        this.deadline = 0;
        this.retryDelay = 1000;
        this.clock = setInterval(() => this.renderClock(), 250);
    }

    setBoot(val) {
        if (this.table) {
            window.showToast('Boot badalne ke liye pehle table chhodein.', 'info');
            return;
        }
        this.boot = val;
        this.render();
    }

    init() {
        this.render();
        if (window.authSystem.currentUser) this.connect();
    }

    // ---------- Connection ----------
    connect() {
        const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
        this.socket = socket;
        socket.onmessage = e => {
            this.connected = true;
            this.retryDelay = 1000;
            this.receive(JSON.parse(e.data));
        };
        socket.onclose = e => {
            this.connected = false;
            this.waiting = false;
            if (this.closed) return;
            if (e.code === 4001) {
                this.table = null;
                this.render('3 Patti doosri window mein khul gaya hai. Yahan khelne ke liye page refresh karein.');
                return;
            }
            this.render('Server se connection toot gaya. Dobara jod rahe hain...');
            this.retry = setTimeout(() => this.connect(), this.retryDelay);
            this.retryDelay = Math.min(this.retryDelay * 2, 10000);
        };
    }

    send(message) {
        if (!this.connected || this.waiting) return;
        this.waiting = true;
        this.socket.send(JSON.stringify(message));
        this.renderButtons();
    }

    receive(message) {
        if (this.closed) return;
        this.waiting = false;
        if (message.type === 'error') {
            window.showToast(message.message, 'error');
            this.renderButtons();
        } else if (message.type === 'state') {
            this.showState(message);
        } else {
            // 'left': the seat was given up. 'ready': connected, and no seat is held
            const wasSeated = !!this.table;
            if (message.minBoots) this.minBoots = message.minBoots;
            this.recordHand(true);
            this.table = null;
            if (message.balance !== undefined) window.authSystem.setServerBalance(message.balance);
            if (message.message) window.showToast(message.message, 'warning');
            this.render(message.type === 'ready' && wasSeated ? 'Connection tootne ki wajah se seat chali gayi.' : '');
        }
    }

    showState(state) {
        const before = this.table;
        const me = state.players.find(p => p.you);
        this.table = state;
        this.deadline = Date.now() + state.msLeft;
        window.authSystem.setServerBalance(state.balance);

        const newHand = state.handId && (!before || before.handId !== state.handId);
        if (newHand) window.soundSystem.cardFlip();
        else if (before && state.pot > before.pot) window.soundSystem.chip();
        if (state.phase === 'show' && before && before.phase === 'betting' && me.inHand && !me.packed) {
            window.soundSystem[me.won > 0 ? 'win' : 'lose']();
            if (me.won > 0) window.showToast(`Aapne ₹${me.won.toLocaleString()} jeete!`, 'success');
        }
        this.recordHand();
        this.render();
    }

    // Adds the hand to "My bets" once its result is known. leaving: the hand counts as folded
    recordHand(leaving = false) {
        const t = this.table;
        const me = t && t.players.find(p => p.you);
        if (!me || !me.inHand || this.recordedHand === t.handId) return;
        if (!leaving && !me.packed && t.phase !== 'show') return;
        this.recordedHand = t.handId;
        window.fairnessEngine.recordBet('3 Patti', me.staked, me.won / me.staked, me.won);
    }

    // ---------- Choices ----------
    async join() {
        if (!window.authSystem.currentUser) {
            switchAuthTab('login');
            openModal('modal-auth');
            return;
        }
        await window.authSystem.flush(); // results of other games first, so the server knows the balance
        this.send({ type: 'join', boot: this.boot });
    }

    leave() {
        this.send({ type: 'leave' });
    }

    seeCards() {
        this.send({ type: 'action', action: 'see' });
    }

    act(action) {
        const options = this.table && this.table.options;
        if (options) this.send({ type: 'action', action, turn: options.turn, cost: options[action] });
    }

    answerSide(accept) {
        const side = this.table && this.table.side;
        if (side && side.forYou) this.send({ type: 'action', action: accept ? 'accept' : 'decline', turn: side.turn });
    }

    // ---------- Screen ----------
    cardHTML(card, flip) {
        if (!card) return '<div class="tp-card-view card-back"><div class="card-pattern">♠</div></div>';
        const isRed = card.suit === '♥' || card.suit === '♦';
        const corner = `<span>${card.name}</span><span>${card.suit}</span>`;
        return `
            <div class="tp-card-view card-front ${isRed ? 'card-red' : 'card-black'} ${flip ? 'card-flipped' : ''}">
                <div class="card-corner top-left">${corner}</div>
                <div class="card-center">${card.suit}</div>
                <div class="card-corner bottom-right">${corner}</div>
            </div>
        `;
    }

    seatStatus(p) {
        if (!p.inHand) return this.table.phase === 'starting' || this.table.phase === 'waiting' ? 'READY' : 'NEXT HAND';
        if (p.won > 0) return `WON ₹${p.won.toLocaleString()}`;
        if (p.packed) return (p.action || 'Packed').toUpperCase();
        return `${p.seen ? 'SEEN' : 'BLIND'}${p.action ? ` · ${p.action}` : ''}`;
    }

    fillSeat(seatEl, p) {
        const find = cls => seatEl.querySelector(cls);
        find('.tp-player-tag').textContent = `${p.you ? 'You' : p.name}${p.offline ? ' (offline)' : ''}`;
        const status = find('.player-tag');
        status.textContent = this.seatStatus(p);
        status.classList.toggle('packed', !!p.packed);
        const cards = find('.tp-cards-row');
        const key = p.inHand ? `${this.table.handId}:${p.cards ? 'open' : 'closed'}` : '';
        if (cards.dataset.key !== key) { // redraw only on a change, so the flip plays once
            cards.dataset.key = key;
            cards.innerHTML = p.inHand ? (p.cards || [null, null, null]).map(c => this.cardHTML(c, true)).join('') : '';
        }
        cards.classList.toggle('folded', !!p.packed);
        seatEl.classList.toggle('tp-turn', !!p.turn);
    }

    render(notice = '') {
        const t = this.table;
        const me = t && t.players.find(p => p.you);
        document.getElementById('tp-pot-amount').textContent = '₹' + (t ? t.pot : 0).toLocaleString();
        document.getElementById('tp-pot-limit').textContent = `Show at ₹${(t ? t.potLimit : this.boot * 60).toLocaleString()}`;

        // Other players, starting from the seat after yours
        const row = document.getElementById('tp-opponents');
        const others = t ? t.players.filter(p => !p.you).sort((a, b) => (a.seat - me.seat + 5) % 5 - (b.seat - me.seat + 5) % 5) : [];
        const existing = new Map([...row.children].map(el => [el.dataset.key, el]));
        const seats = others.map(p => {
            const key = `${p.seat}:${p.name}`;
            let el = existing.get(key);
            if (!el) {
                el = document.createElement('div');
                el.className = 'tp-seat';
                el.dataset.key = key;
                el.innerHTML = '<div class="tp-player-tag"></div><span class="player-tag"></span><div class="tp-cards-row"></div>';
            }
            this.fillSeat(el, p);
            return el;
        });
        row.replaceChildren(...seats);

        const mySeat = document.getElementById('tp-my-seat');
        mySeat.style.display = me ? '' : 'none';
        if (me) this.fillSeat(mySeat, me);

        this.notice = notice;
        this.renderClock();
        this.renderButtons();
    }

    // The line under the cards, including the countdown
    renderClock() {
        const el = document.getElementById('tp-hand-hint');
        if (!el || this.closed) return;
        const t = this.table;
        const secs = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000));
        let text;
        if (this.notice) text = this.notice;
        else if (!window.authSystem.currentUser) text = 'Real players ke saath khelne ke liye login karein.';
        else if (!t) text = `Boot chunein aur table join karein. Kam se kam ₹${(this.boot * this.minBoots).toLocaleString()} chips chahiye. Join karne par har hand ka boot apne aap katega.`;
        else if (t.phase === 'waiting') text = 'Doosre player ka intezaar hai...';
        else if (t.phase === 'starting') text = `Hand ${secs}s mein shuru hoga.`;
        else if (t.phase === 'show') text = `${t.message} Agla hand ${secs}s mein.`;
        else {
            const me = t.players.find(p => p.you);
            const current = t.players.find(p => p.turn);
            text = t.side ? `${t.side.from} ne ${t.side.forYou ? 'aap' : t.side.to} se side show maanga: ${secs}s` : t.options ? `Aapki baari: ${secs}s` : current ? `${current.name} ki baari: ${secs}s` : '';
            if (me.handType) text += ` · Aapka hand: ${me.handType}`;
            if (!me.inHand) text += ' · Aap agle hand se khelenge.';
        }
        if (el.textContent !== text) el.textContent = text;
    }

    renderButtons() {
        const t = this.table;
        const options = t && t.options;
        const me = t && t.players.find(p => p.you);
        const loggedIn = !!window.authSystem.currentUser;
        const set = (id, visible, text) => {
            const btn = document.getElementById(id);
            btn.style.display = visible ? 'inline-block' : 'none';
            btn.disabled = this.waiting || (loggedIn && !this.connected);
            if (text) btn.textContent = text;
        };
        const amount = value => `₹${(value || 0).toLocaleString()}`;
        set('tp-see-btn', t && t.canSee);
        set('tp-chaal-btn', options, options && `${me.seen ? 'Chaal' : 'Blind'} (${amount(options.chaal)})`);
        set('tp-raise-btn', options && options.raise, options && `2x Raise (${amount(options.raise)})`);
        set('tp-show-btn', options && options.show, options && `Show (${amount(options.show)})`);
        set('tp-side-btn', options && options.side, options && `Side show (${amount(options.side)})`);
        const asked = t && t.side && t.side.forYou;
        set('tp-accept-btn', asked);
        set('tp-decline-btn', asked);
        set('tp-pack-btn', options);
        set('tp-join-btn', !t, loggedIn ? `Join table (₹${this.boot.toLocaleString()} boot)` : 'Log in to play');
        set('tp-leave-btn', t);
        document.getElementById('tp-boot-picker').style.display = t ? 'none' : '';
    }

    destroy() {
        this.closed = true;
        clearInterval(this.clock);
        clearTimeout(this.retry);
        const me = this.table && this.table.players.find(p => p.you);
        if (me && me.inHand && !me.packed && this.table.phase === 'betting') {
            window.showToast('Aapne table chhod diya, isliye hand pack ho gaya.', 'info');
        }
        this.recordHand(true);
        if (!this.socket) return;
        if (this.table && this.socket.readyState === WebSocket.OPEN) this.socket.send('{"type":"leave"}');
        this.socket.close();
    }
}

window.TeenPattiGame = TeenPattiGame;
