// Rummy screen. The server deals, keeps the turns and judges hands (server/rummy.js);
// this file shows the table, arranges the player's own cards and gives hints.
class RummyGame extends TableClient {
    constructor() {
        super(2);
        this.path = 'rummy';
        this.hintId = 'rummy-status-text';
        this.cards = [];        // own cards in the order the player sees them
        this.groups = {};       // card id -> group number after "Auto arrange"
        this.selected = null;   // card id
        this.confirming = null; // 'declare', 'drop' or 'leave' after the first press
        this.finish = null;     // the discard that leaves the best 13 cards
    }

    showState(before, state) {
        const newHand = state.handId && (!before || before.handId !== state.handId);
        const old = newHand ? [] : this.cards;
        const now = new Map(state.cards.map(c => [c.id, c]));
        // Keep the player's own order; a new card goes to the end
        this.cards = [...old.filter(c => now.has(c.id)), ...state.cards.filter(c => !old.some(o => o.id === c.id))];
        if (newHand) this.sortBySuit();
        if (!now.has(this.selected)) this.selected = null;
        this.confirming = null;
        this.finish = state.options && state.options.picked ? this.findBestFinish() : null;

        const cardMoved = before && (before.stock !== state.stock || (before.open && before.open.id) !== (state.open && state.open.id));
        if (newHand || cardMoved) window.soundSystem.cardFlip();
        const { me } = this;
        const wasIn = before && before.phase === 'playing' && !before.players.find(p => p.you).out;
        if (me.inHand && wasIn && (state.phase === 'show' || me.out)) {
            window.soundSystem[me.won > 0 ? 'win' : 'lose']();
            if (me.won > 0) window.showToast(`Aapne ₹${me.won.toLocaleString()} jeete!`, 'success');
            else window.showToast(`Aap ${me.points} points haare (₹${me.lost.toLocaleString()}).`, 'warning');
        }
    }

    // Adds the hand to "My bets" once its result is known. leaving: the hand counts as dropped
    recordHand(leaving) {
        const t = this.table;
        const { me } = this;
        if (!me || !me.inHand || this.recordedHand === t.handId) return;
        const open = t.phase === 'playing' && !me.out;
        if (open && !leaving) return;
        this.recordedHand = t.handId;
        window.fairnessEngine.recordBet('Rummy', open ? t.leaveCost : me.lost, 0, me.won);
    }

    // ---------- Own cards ----------
    analyze(cards) {
        return analyzeRummyHand(cards, this.table.joker);
    }

    sortBySuit() {
        const order = { '♠': 1, '♥': 2, '♣': 3, '♦': 4 };
        this.cards.sort((a, b) => order[a.suit] - order[b.suit] || a.rank - b.rank);
        this.groups = {};
    }

    // Puts finished sequences and sets first, then the rest by suit
    arrange() {
        if (!this.table || this.cards.length === 0) return;
        this.sortBySuit();
        const ordered = [];
        // With 14 cards, group the 13 that are worth keeping
        const keep = this.finish ? this.cards.filter(c => c !== this.finish.card) : this.cards;
        this.analyze(keep).melds.forEach((m, g) => m.indexes.forEach(i => {
            this.groups[keep[i].id] = g + 1;
            ordered.push(keep[i]);
        }));
        this.cards = [...ordered, ...this.cards.filter(c => !this.groups[c.id])];
        this.renderHand();
    }

    findBestFinish() {
        let best = null;
        this.cards.forEach(card => {
            if (card.id === this.table.options.blocked) return;
            const info = this.analyze(this.cards.filter(c => c !== card));
            if (!best || info.points < best.info.points || (info.isValid && !best.info.isValid)) best = { card, info };
        });
        return best;
    }

    // ---------- Choices ----------
    act(action, extra) {
        const options = this.table && this.table.options;
        if (options) this.send({ type: 'action', action, turn: options.turn, ...extra });
    }

    // True on the second press; the first one only asks
    confirm(what) {
        if (this.confirming === what) {
            this.confirming = null;
            return true;
        }
        this.confirming = what;
        this.render();
        return false;
    }

    pick(from) {
        const options = this.table && this.table.options;
        if (!options) return;
        if (options.picked) window.showToast('Aap card utha chuke hain. Ab ek card phenkein.', 'warning');
        else this.act('pick', { from });
    }

    select(id) {
        this.selected = this.selected === id ? null : id;
        this.confirming = null;
        window.soundSystem.click();
        this.render();
    }

    // The chosen card, if it may be put down now
    cardToPutDown() {
        const { options } = this.table;
        let problem = null;
        if (!options.picked) problem = 'Pehle open ya closed deck se card uthayein.';
        else if (!this.selected) problem = 'Pehle apna ek card chunein.';
        else if (this.selected === options.blocked) problem = 'Open se uthaya card usi baari mein nahi phenk sakte.';
        if (problem) window.showToast(problem, 'warning');
        return problem ? null : this.selected;
    }

    discard() {
        if (!this.table || !this.table.options) return;
        const card = this.cardToPutDown();
        if (card) this.act('discard', { card });
    }

    declare() {
        if (!this.table || !this.table.options) return;
        if (!this.selected && this.finish && this.finish.info.isValid) this.selected = this.finish.card.id;
        const card = this.cardToPutDown();
        if (!card) return;
        const complete = this.analyze(this.cards.filter(c => c.id !== card)).isValid;
        if (complete || this.confirm('declare')) this.act('declare', { card });
    }

    drop() {
        if (this.table && this.table.options && this.confirm('drop')) this.act('drop');
    }

    leaveTable() {
        if (this.table && (!this.table.leaveCost || this.confirm('leave'))) this.leave();
    }

    // ---------- Screen ----------
    hintText(secs) {
        const t = this.table;
        if (!t) return `Ek point ki keemat chunein aur table join karein. Har hand mein ₹${this.entry.toLocaleString()} hold hote hain, aur haare hue points kaat kar baaki wapas milte hain.`;
        const { me } = this;
        const cost = `₹${t.leaveCost.toLocaleString()}`;
        if (this.confirming === 'declare') return `Yeh hand poora nahi hai. Galat declare par ₹${(80 * t.boot).toLocaleString()} katenge. Pakka ho to dobara dabayein. (${secs}s)`;
        if (this.confirming === 'drop') return `Drop karne par ${cost} katenge. Pakka ho to dobara dabayein. (${secs}s)`;
        if (this.confirming === 'leave') return `Table chhodne par hand drop hoga aur ${cost} katenge. Pakka ho to dobara dabayein.`;
        if (t.options) {
            if (!t.options.picked) return `Aapki baari: open ya closed deck se card uthayein. ${secs}s`;
            if (this.finish && this.finish.info.isValid) return `Aapka hand poora hai! ${this.finish.card.name}${this.finish.card.suit} se Declare karein. ${secs}s`;
            return `Aapki baari: ek card chunkar Discard karein. ${secs}s`;
        }
        const current = t.players.find(p => p.turn);
        const text = current ? `${current.name} ki baari: ${secs}s` : '';
        if (!me.inHand) return `${text} · Aap agle hand se khelenge.`;
        return me.out ? `${text} · Aap is hand se bahar hain.` : text;
    }

    statusOf(p) {
        const { phase } = this.table;
        if (!p.inHand) return phase === 'starting' || phase === 'waiting' ? 'READY' : 'NEXT HAND';
        if (p.won > 0) return `WON ₹${p.won.toLocaleString()}`;
        if (p.out || phase === 'show') return `${p.out ? `${p.action} · ` : ''}−₹${p.lost.toLocaleString()}`;
        return p.action || 'PLAYING';
    }

    cardHTML(card, selected) {
        const isRed = card.suit === '♥' || card.suit === '♦';
        const isJoker = card.rank === this.table.joker.rank;
        return `
            <div class="rummy-card ${isRed ? 'card-red' : 'card-black'} ${selected ? 'selected-card' : ''} ${isJoker ? 'joker-highlight' : ''}">
                <div class="rc-corner">${card.name}<span>${card.suit}</span></div>
                <div class="rc-center">${isJoker ? '★' : card.suit}</div>
                <div class="rc-corner bottom">${card.name}</div>
            </div>
        `;
    }

    miniCardHTML(card) {
        const isRed = card && (card.suit === '♥' || card.suit === '♦');
        return `<div class="mini-card ${isRed ? 'card-red' : 'card-black'}">${card ? `<span>${card.name}</span><span>${card.suit}</span>` : '<span>–</span>'}</div>`;
    }

    renderHand() {
        const ready = this.finish && this.finish.info.isValid ? this.finish.card.id : null;
        document.getElementById('rummy-player-cards').innerHTML = this.cards.map((card, i) => {
            const prev = this.cards[i - 1];
            const gap = prev && this.groups[prev.id] !== this.groups[card.id];
            return `
                <div class="rummy-card-wrapper ${gap ? 'group-start' : ''} ${ready === card.id ? 'finish-card' : ''}" onclick="window.rummyGame.select('${card.id}')">
                    ${this.cardHTML(card, this.selected === card.id)}
                </div>
            `;
        }).join('');
    }

    // Everyone's cards after a declare, grouped the way they were counted
    renderResults() {
        const el = document.getElementById('rummy-results');
        const shown = this.table && this.table.phase === 'show' ? this.table.players.filter(p => p.inHand && p.cards) : [];
        el.hidden = shown.length === 0;
        el.replaceChildren(...shown.map(p => {
            const melds = this.analyze(p.cards).melds.map(m => m.indexes.map(i => p.cards[i]));
            const grouped = melds.flat();
            const loose = p.cards.filter(c => !grouped.includes(c)).sort((a, b) => a.suit.localeCompare(b.suit) || a.rank - b.rank);
            const row = document.createElement('div');
            row.className = 'rummy-result-row';
            const name = document.createElement('p');
            name.textContent = `${p.you ? 'You' : p.name}: ${p.won > 0 ? 'jeete' : `${p.points} points`}`;
            row.append(name);
            row.insertAdjacentHTML('beforeend', [...melds, loose].filter(g => g.length)
                .map(g => `<div class="bot-meld">${g.map(c => this.miniCardHTML(c)).join('')}</div>`).join(''));
            return row;
        }));
    }

    render(notice = '') {
        const t = this.table;
        const { me } = this;
        const inHand = !!(me && me.inHand);
        const playing = inHand && t.phase === 'playing' && !me.out;

        this.renderOpponents('rummy-opponents', '<div class="tp-player-tag"></div><span class="player-tag"></span>', (el, p) => {
            el.querySelector('.tp-player-tag').textContent = `${p.name}${p.offline ? ' (offline)' : ''}`;
            const status = el.querySelector('.player-tag');
            status.textContent = this.statusOf(p);
            status.classList.toggle('packed', !!p.out);
            el.classList.toggle('tp-turn', !!p.turn);
        });

        document.getElementById('rummy-decks').style.display = t && t.joker ? '' : 'none';
        if (t && t.joker) {
            document.getElementById('rummy-joker-card').innerHTML = this.miniCardHTML(t.joker);
            document.getElementById('rummy-open-top').innerHTML = this.miniCardHTML(t.open);
            document.getElementById('rummy-closed-count').textContent = `${t.stock} cards`;
        }

        const melds = document.getElementById('rummy-melds-info');
        if (playing) {
            const info = this.finish ? this.finish.info : this.analyze(this.cards);
            const flag = (ok, label) => `<span class="meld-flag ${ok ? 'ok' : ''}">${label}</span>`;
            melds.innerHTML = `${flag(info.hasPureSeq, 'Pure sequence')}${flag(info.hasTwoSeqs, 'Second sequence')}${info.isValid ? flag(true, 'Ready to declare') : `<span>Points left: <strong>${info.points}</strong></span>`}`;
        } else {
            melds.innerHTML = '';
        }

        document.getElementById('rummy-hand-area').style.display = playing ? '' : 'none';
        if (playing) this.renderHand();
        this.renderResults();
        super.render(notice);
    }

    renderButtons() {
        const t = this.table;
        const options = t && t.options;
        const canPick = !!options && !options.picked && !this.waiting && this.connected;
        ['rummy-closed-deck', 'rummy-open-deck'].forEach(id => {
            const deck = document.getElementById(id);
            deck.disabled = !canPick;
            deck.classList.toggle('can-pick', canPick);
        });
        const cost = t ? `₹${t.leaveCost.toLocaleString()}` : '';
        const picked = options && options.picked;
        this.setButton('rummy-discard-btn', picked);
        this.setButton('rummy-declare-btn', picked, this.confirming === 'declare' ? 'Phir bhi declare' : 'Declare')
            .classList.toggle('btn-ready', !!(this.finish && this.finish.info.isValid));
        this.setButton('rummy-drop-btn', options && !options.picked, this.confirming === 'drop' ? `Pakka drop (${cost})` : `Drop (${cost})`);
        this.setButton('rummy-join-btn', !t, this.loggedIn ? `Join table (₹${this.boot}/point)` : 'Log in to play');
        this.setButton('rummy-leave-btn', t, this.confirming === 'leave' ? `Pakka chhodein (${cost})` : 'Leave table');
        document.getElementById('rummy-point-picker').style.display = t ? 'none' : '';
    }

    destroy() {
        const { me } = this;
        if (me && me.inHand && !me.out && this.table.phase === 'playing') {
            window.showToast(`Aapne table chhod diya, isliye hand drop ho gaya (₹${this.table.leaveCost.toLocaleString()}).`, 'info');
        }
        super.destroy();
    }
}

window.RummyGame = RummyGame;
