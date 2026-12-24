// Tower Rush screen: pick a safe door on each of 8 floors
class TowerRushGame extends StepGame {
    constructor() {
        super('tower_rush', 'normal');
        this.optionInput = 'tower-diff-select';
    }

    setDifficulty(difficulty) { this.setOption(difficulty); }
    pickDoor(door) { this.step(door); }

    render() {
        const { round, isPlaying, isBusy, steps } = this;
        const over = !!round && !round.open;
        const lost = over && round.lost;
        const cleared = lost ? steps - 1 : steps;
        let html = '';
        for (let f = this.rules.steps() - 1; f >= 0; f--) {
            const current = isPlaying && f === steps;
            const doors = Array.from({ length: this.rules.doors(this.option) }, (_, d) => {
                let icon = '🚪';
                if (f < steps) {
                    const chosen = round.picks[f] === d;
                    if (chosen) icon = lost && f === steps - 1 ? '💥' : '💰';
                    else if (over) icon = round.layout[f].includes(d) ? '💣' : '💎';
                }
                return `<button class="tower-door-btn" aria-label="Floor ${f + 1}, door ${d + 1}" ${current && !isBusy ? '' : 'disabled'} onclick="window.towerRushGame.pickDoor(${d})">${icon}</button>`;
            }).join('');
            html += `
                <div class="tower-floor-row ${current ? 'floor-active' : ''} ${f < cleared ? 'floor-cleared' : ''} ${lost && f === cleared ? 'floor-collapsed' : ''}">
                    <span class="floor-badge">F${f + 1} <em>${this.x(STEP_GAMES.multiplier('tower_rush', f + 1, this.option))}</em></span>
                    <div class="floor-doors-wrap">${doors}</div>
                </div>`;
        }
        document.getElementById('tower-floors-list').innerHTML = html;

        document.getElementById('tower-current-mult').textContent = this.x(this.multiplier);
        document.getElementById('tower-diff-select').disabled = isPlaying || isBusy;
        const start = document.getElementById('tower-start-btn');
        start.style.display = isPlaying ? 'none' : 'inline-block';
        start.disabled = isBusy;
        start.textContent = this.buttonText;
        const cash = document.getElementById('tower-cashout-btn');
        cash.style.display = isPlaying ? 'inline-block' : 'none';
        cash.disabled = isBusy || steps === 0;
        cash.textContent = `CASH OUT ₹${this.prize.toLocaleString()}`;
    }
}

window.TowerRushGame = TowerRushGame;
