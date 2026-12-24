// 3 Patti screen. The server deals, keeps the turns and moves the chips (server/teenPatti.js);
// this file only shows the table and sends the player's choices.
class TeenPattiGame extends TableClient {
    constructor() {
        super(50);
        this.path = 'teen_patti';
        this.hintId = 'tp-hand-hint';
    }

    showState(before, state) {
        const { me } = this;
        const newHand = state.handId && (!before || before.handId !== state.handId);
        if (newHand) window.soundSystem.cardFlip();
        else if (before && state.pot > before.pot) window.soundSystem.chip();
        if (state.phase === 'show' && before && before.phase === 'betting' && me.inHand && !me.packed) {
            window.soundSystem[me.won > 0 ? 'win' : 'lose']();
            if (me.won > 0) window.showToast(`Aapne ₹${me.won.toLocaleString()} jeete!`, 'success');
        }
    }

    // Adds the hand to "My bets" once its result is known. leaving: the hand counts as folded
    recordHand(leaving = false) {
        const t = this.table;
        const { me } = this;
        if (!me || !me.inHand || this.recordedHand === t.handId) return;
        if (!leaving && !me.packed && t.phase !== 'show') return;
        this.recordedHand = t.handId;
        window.fairnessEngine.recordBet('3 Patti', me.staked, me.won / me.staked, me.won);
    }

    // ---------- Choices ----------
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
        const { me } = this;
        document.getElementById('tp-pot-amount').textContent = '₹' + (t ? t.pot : 0).toLocaleString();
        document.getElementById('tp-pot-limit').textContent = `Show at ₹${(t ? t.potLimit : this.boot * 60).toLocaleString()}`;

        this.renderOpponents('tp-opponents', '<div class="tp-player-tag"></div><span class="player-tag"></span><div class="tp-cards-row"></div>',
            (el, p) => this.fillSeat(el, p));

        const mySeat = document.getElementById('tp-my-seat');
        mySeat.style.display = me ? '' : 'none';
        if (me) this.fillSeat(mySeat, me);

        super.render(notice);
    }

    hintText(secs) {
        const t = this.table;
        if (!t) return `Boot chunein aur table join karein. Kam se kam ₹${this.entry.toLocaleString()} chips chahiye. Join karne par har hand ka boot apne aap katega.`;
        const { me } = this;
        const current = t.players.find(p => p.turn);
        let text = t.side ? `${t.side.from} ne ${t.side.forYou ? 'aap' : t.side.to} se side show maanga: ${secs}s`
            : t.options ? `Aapki baari: ${secs}s` : current ? `${current.name} ki baari: ${secs}s` : '';
        if (me.handType) text += ` · Aapka hand: ${me.handType}`;
        if (!me.inHand) text += ' · Aap agle hand se khelenge.';
        return text;
    }

    renderButtons() {
        const t = this.table;
        const options = t && t.options;
        const { me } = this;
        const set = (id, visible, text) => this.setButton(id, visible, text);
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
        set('tp-join-btn', !t, this.loggedIn ? `Join table (₹${this.boot.toLocaleString()} boot)` : 'Log in to play');
        set('tp-leave-btn', t);
        document.getElementById('tp-boot-picker').style.display = t ? 'none' : '';
    }

    destroy() {
        const { me } = this;
        if (me && me.inHand && !me.packed && this.table.phase === 'betting') {
            window.showToast('Aapne table chhod diya, isliye hand pack ho gaya.', 'info');
        }
        super.destroy();
    }
}

window.TeenPattiGame = TeenPattiGame;
