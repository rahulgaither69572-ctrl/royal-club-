// Chicken Road screen: cross up to 8 lanes
class ChickenRoadGame extends StepGame {
    constructor() {
        super('chicken_road', 'medium');
        this.optionInput = 'chicken-diff-select';
    }

    setDifficulty(difficulty) { this.setOption(difficulty); }

    render() {
        const { round, isPlaying, isBusy, steps } = this;
        const over = !!round && !round.open;
        const cars = over ? round.layout : [];
        let html = '';
        for (let lane = this.rules.steps(); lane >= 1; lane--) {
            const here = steps === lane;
            const dead = here && over && round.lost;
            let icon = '';
            if (here) icon = dead ? '🍗💥' : '🐔';
            else if (lane < steps) icon = '✅';
            else if (over) icon = cars[lane - 1] ? '🚗💥' : '🌿';
            html += `
                <div class="road-lane ${lane < steps ? 'lane-passed' : ''} ${here ? (dead ? 'lane-dead' : 'lane-active') : ''}">
                    <span class="lane-number">Lane ${lane}</span>
                    <span class="lane-mult">${this.x(STEP_GAMES.multiplier('chicken_road', lane, this.option))}</span>
                    <div class="lane-character ${here && !isBusy && (dead || isPlaying) ? 'hop' : ''}">${icon}</div>
                </div>`;
        }
        document.getElementById('chicken-road-lanes').innerHTML = `${html}
            <div class="road-lane lane-start"><span>Start Zone</span><div>${steps === 0 ? '🐔' : ''}</div></div>`;

        document.getElementById('chicken-current-mult').textContent = this.x(this.multiplier);
        document.getElementById('chicken-diff-select').disabled = isPlaying || isBusy;
        const show = (id, visible, off, text) => {
            const btn = document.getElementById(id);
            btn.style.display = visible ? 'inline-block' : 'none';
            btn.disabled = off;
            if (text) btn.textContent = text;
        };
        show('chicken-start-btn', !isPlaying, isBusy, this.buttonText);
        show('chicken-hop-btn', isPlaying, isBusy);
        show('chicken-cashout-btn', isPlaying, isBusy || steps === 0, `CASH OUT ₹${this.prize.toLocaleString()}`);
    }
}

window.ChickenRoadGame = ChickenRoadGame;
