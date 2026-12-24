// Daily spin and free chips. The server decides and limits both (server/rewards.js); this file shows them.
const rewards = {
    spun: false,
    chipsLeft: 0,
    spinning: false,
    rotation: 0,

    // Opens a dialog with today's state, or the login
    async open(modal) {
        if (!window.authSystem.currentUser) {
            window.showToast('Pehle login karein.', 'info');
            switchAuthTab('login');
            openModal('modal-auth');
            return;
        }
        const res = await window.authSystem.request('rewards');
        if (!res.ok) {
            window.showToast(res.msg, 'error');
            return;
        }
        Object.assign(this, { spun: res.spun, chipsLeft: res.chipsLeft });
        if (!this.spinning) document.getElementById('daily-spin-result').textContent = '';
        this.render();
        openModal(modal);
    },

    render() {
        const btn = document.getElementById('daily-spin-btn');
        btn.disabled = this.spinning || this.spun;
        btn.textContent = this.spun && !this.spinning ? 'Kal phir aayein' : 'Spin karein';
        document.getElementById('free-chips-left').textContent = `Aaj ₹${this.chipsLeft.toLocaleString()} aur le sakte hain.`;
        document.getElementById('free-chips').innerHTML = REWARDS.CHIPS
            .map(c => `<button class="deposit-option-btn" ${c > this.chipsLeft ? 'disabled' : ''} onclick="rewards.takeChips(${c})">₹${c.toLocaleString()}</button>`).join('');
    },

    drawWheel() {
        const colors = { 0: '#3a4045', 20: '#2f5d50', 30: '#a4622f' };
        window.renderLabeledWheelSVG('spin-disc', REWARDS.SPIN.map(prize => ({ label: `₹${prize}`, color: colors[prize] || '#31507a' })));
        document.getElementById('spin-text').textContent = `Roz ek free spin. Inaam: ${[...new Set(REWARDS.SPIN)].sort((a, b) => a - b).map(p => `₹${p}`).join(', ')}. Har hisse ka chance barabar hai.`;
    },

    async spin() {
        if (this.spinning || this.spun) return;
        this.spinning = true;
        this.render();
        const text = document.getElementById('daily-spin-result');
        text.textContent = 'Wheel ghoom raha hai...';
        const res = await window.authSystem.placeBet('rewards/spin', {});
        if (!res || !res.ok) {
            this.spinning = false;
            if (res && res.status === 409) this.spun = true;
            text.textContent = res ? res.msg : '';
            this.render();
            return;
        }
        window.soundSystem.cardFlip();
        const { playerId } = window.authSystem.currentUser;

        // Turn on until the middle of the slice, give or take a little, is under the pointer
        const angle = 360 / REWARDS.SPIN.length;
        const target = 360 - (res.slice + 0.5) * angle;
        this.rotation += 360 * 6 + ((target - this.rotation) % 360 + 360) % 360;
        const wheel = document.getElementById('spin-disc');
        wheel.style.transition = 'transform 3.8s cubic-bezier(0.12, 0.9, 0.22, 1)';
        wheel.style.transform = `rotate(${this.rotation + (Math.random() - 0.5) * angle * 0.4}deg)`;
        await new Promise(resolve => setTimeout(resolve, 3950));

        this.spinning = false;
        if (window.authSystem.currentUser?.playerId !== playerId) return; // logged out meanwhile
        this.spun = true;
        this.render();
        text.textContent = res.prize ? `Aapko ₹${res.prize} mile!` : 'Aaj ₹0. Kal phir try karein.';
        window.soundSystem[res.prize ? 'win' : 'lose']();
        // The balance may have changed in a game since the spin was made
        const me = await window.authSystem.request('me');
        if (me.ok && window.authSystem.currentUser?.playerId === playerId) window.authSystem.setServerBalance(me.user.wallet);
    },

    async takeChips(amount) {
        const buttons = document.querySelectorAll('#free-chips button');
        buttons.forEach(b => { b.disabled = true; });
        const res = await window.authSystem.placeBet('rewards/chips', { amount });
        if (!res) return;
        if (!res.ok) {
            window.showToast(res.msg, 'error');
            this.render();
            return;
        }
        this.chipsLeft = res.chipsLeft;
        this.render();
        window.authSystem.setServerBalance(res.balance);
        window.soundSystem.win();
        window.showToast(`₹${amount.toLocaleString()} test chips mil gaye.`, 'success');
        closeModal('modal-deposit');
    }
};
window.rewards = rewards;
