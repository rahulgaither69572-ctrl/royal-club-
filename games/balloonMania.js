// Balloon Mania screen. The first pump places the bet; holding the button keeps pumping
class BalloonManiaGame extends StepGame {
    constructor() {
        super('balloon', 0);
    }

    pump() { return this.isPlaying ? this.step() : this.start(0); }

    startHold() {
        this.stopHold();
        this.pump();
        this.hold = setInterval(() => {
            // Never starts a new bet by itself
            if (this.isPlaying) this.pump();
            else if (!this.isBusy) this.stopHold();
        }, 280);
    }

    stopHold() {
        clearInterval(this.hold);
        this.hold = null;
    }

    roundOver() {
        this.stopHold();
        this.reset = setTimeout(() => {
            this.round = null;
            this.render();
        }, 2200);
    }

    start(choice) {
        if (this.round && !this.round.open) return; // the last balloon is still shown
        return super.start(choice);
    }

    render() {
        const { round, isPlaying, isBusy, steps } = this;
        const popped = !!round && round.lost;
        const balloon = document.getElementById('balloon-visual');
        balloon.className = `balloon-shape ${popped ? 'balloon-popped' : this.multiplier > 350 ? 'balloon-danger' : ''}`;
        balloon.style.transform = `scale(${popped ? 1.4 : Math.min(2.6, 1 + (this.multiplier - 100) * 0.003)})`;
        balloon.innerHTML = popped ? '💥 POP!' : `<span id="bm-mult-display">${this.x(this.multiplier)}</span>`;

        const pump = document.getElementById('bm-pump-btn');
        // Not disabled while busy: that would end a press that is being held
        pump.disabled = !!round && !round.open;
        pump.textContent = isPlaying ? 'PUMP MORE!' : window.authSystem.currentUser ? `PUMP BALLOON (₹${this.betAmount.toLocaleString()})` : this.buttonText;
        const cash = document.getElementById('bm-cash-btn');
        cash.disabled = !isPlaying || steps === 0 || (isBusy && !this.hold);
        cash.textContent = isPlaying ? `CASH OUT ₹${this.prize.toLocaleString()}` : 'CASH OUT';
    }

    destroy() {
        this.stopHold();
        clearTimeout(this.reset);
        super.destroy();
    }
}

window.BalloonManiaGame = BalloonManiaGame;
