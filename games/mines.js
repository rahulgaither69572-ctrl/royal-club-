// Mines screen: 25 tiles, find the gems
class MinesGame extends StepGame {
    constructor() {
        super('mines', 3);
        this.optionInput = 'mines-count-select';
    }

    setMineCount(count) { this.setOption(Math.min(24, Math.max(1, parseInt(count) || 3))); }

    clickTile(tile) {
        if (!this.isPlaying) {
            window.showToast('Pehle START dabayein.', 'info');
            return;
        }
        if (!this.round.picks.includes(tile)) this.step(tile);
    }

    // Only chooses for the player; every hidden tile is equally likely to be a mine
    pickRandomTile() {
        if (!this.isPlaying) return;
        const hidden = Array.from({ length: 25 }, (_, i) => i).filter(i => !this.round.picks.includes(i));
        this.step(hidden[Math.floor(Math.random() * hidden.length)]);
    }

    render() {
        const { round, isPlaying, isBusy, steps } = this;
        const picks = round ? round.picks : [];
        const mines = round && round.layout ? round.layout : null; // known once the round is over
        document.getElementById('mines-grid-board').innerHTML = Array.from({ length: 25 }, (_, i) => {
            const picked = picks.includes(i);
            let cls = '';
            let icon = '<span class="tile-icon">★</span>';
            if (mines && mines.includes(i)) [cls, icon] = [`tile-mine ${picked ? 'exploded' : ''}`, '💣'];
            else if (picked) [cls, icon] = ['tile-gem revealed', '💎'];
            else if (mines) [cls, icon] = ['tile-gem-unclaimed', '💎'];
            return `<button class="mine-tile ${cls}" aria-label="Tile ${i + 1}" onclick="window.minesGame.clickTile(${i})">${icon}</button>`;
        }).join('');

        document.getElementById('mines-current-mult').textContent = this.x(this.multiplier);
        const next = Math.min(isPlaying ? steps + 1 : 1, this.rules.steps(this.option));
        document.getElementById('mines-next-mult').textContent = this.x(STEP_GAMES.multiplier('mines', next, this.option));
        document.getElementById('mines-current-profit').textContent = `₹${(isPlaying && steps ? this.prize - this.betAmount : 0).toLocaleString()}`;
        document.getElementById('mines-count-select').disabled = isPlaying || isBusy;
        const show = (id, visible, off, text) => {
            const btn = document.getElementById(id);
            btn.style.display = visible ? 'inline-block' : 'none';
            btn.disabled = off;
            if (text) btn.textContent = text;
        };
        show('mines-start-btn', !isPlaying, isBusy, this.buttonText);
        show('mines-random-btn', isPlaying, isBusy);
        show('mines-cashout-btn', isPlaying, isBusy || steps === 0, `CASH OUT ₹${this.prize.toLocaleString()}`);
    }
}

window.MinesGame = MinesGame;
