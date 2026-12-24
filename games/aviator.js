// Aviator screen: played like Crash (games/crash.js), with a plane on the curve
class AviatorGame extends CrashGame {
    constructor() {
        super(AVIATOR, 'Aviator', 'aviator');
        this.crashedAt = -Infinity;
    }

    showState(before, state) {
        if (state.phase === 'crashed' && before && before.phase === 'running') this.crashedAt = performance.now();
        super.showState(before, state);
    }

    hintText(secs) {
        return this.table && this.table.phase === 'crashed' ? `Plane ud gaya! Agla round ${secs}s mein` : super.hintText(secs);
    }

    // Afterwards the plane leaves the screen, the curve stays
    drawTip(g, x, y, ms, { slope, w, h, crashed }) {
        const away = crashed ? Math.min(1, (performance.now() - this.crashedAt) / 700) : 0;
        if (away >= 1) return;
        const angle = Math.min(0.9, Math.atan(slope));
        const exit = away * away * (w + h);
        const bob = crashed ? 0 : Math.sin(ms * 0.003) * 2;
        g.save();
        g.translate(x + Math.cos(angle) * exit, y - Math.sin(angle) * exit + bob);
        g.rotate(-angle);
        const shape = points => {
            g.beginPath();
            points.forEach(([px, py]) => g.lineTo(px, py));
            g.closePath();
            g.fillStyle = '#dcb15c';
            g.fill();
        };
        shape([[2, 0], [-8, -20], [0, -20], [14, 0], [0, 20], [-8, 20]]);
        shape([[-16, 0], [-22, -9], [-16, -9], [-8, 0], [-16, 9], [-22, 9]]);
        g.beginPath();
        g.ellipse(3, 0, 23, 5, 0, 0, Math.PI * 2);
        g.fillStyle = '#f6efe0';
        g.fill();
        g.restore();
    }
}

window.AviatorGame = AviatorGame;
