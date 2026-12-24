'use client';
// Aim & Win: a free game. It depends on the player's hand and runs in the browser, so it never touches chips
import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import type * as PhaserTypes from 'phaser';
import { play } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { useBest } from '@/lib/useBest';
import { GamePage } from './GamePage';
import { confetti, fit, paint, text } from './sceneTools';
import { isCalm, Stage, useDirector } from './Stage';
import type { Director, MakeScene } from './Stage';

const ARROWS = 10;
const HEIGHT = 340;
// Places are in percent of the arena, speeds in percent for each 60th of a second
const TARGETS = [
    { x: 20, y: 30, vx: 0.25, vy: 0.18, points: 2, size: 50, color: '#3f6ea8' },
    { x: 60, y: 65, vx: -0.35, vy: 0.28, points: 5, size: 40, color: '#2f7a5f' },
    { x: 80, y: 25, vx: -0.48, vy: -0.35, points: 10, size: 34, color: '#b87a2c' },
    { x: 45, y: 20, vx: 0.62, vy: 0.45, points: 25, size: 28, color: '#b34549' }
];
interface AimScene { shoot(x: number, y: number): number; cheer(): void } // where, in pixels; returns the points

const aimScene = (director: Director<AimScene>): MakeScene => P => class extends P.Scene implements AimScene {
    private targets: (typeof TARGETS[number] & { box: PhaserTypes.GameObjects.Container })[] = [];
    private wood!: PhaserTypes.GameObjects.Graphics;
    private width = 0;
    private burst!: (x: number, y: number, amount?: number) => void;
    create() {
        this.wood = this.add.graphics();
        this.width = fit(this, null, HEIGHT);
        this.drawWood();
        this.scale.on('resize', () => {
            this.width = fit(this, null, HEIGHT);
            this.drawWood();
        });
        this.targets = TARGETS.map((target, i) => {
            const { size, color, points } = target;
            paint(this, `target${i}`, size, size, g => [['#f6f1e6', 1], [color, 0.88], ['#f6f1e6', 0.66], [color, 0.56]].forEach(([fill, part]) => {
                g.fillStyle = fill as string;
                g.beginPath();
                g.arc(size / 2, size / 2, size / 2 * (part as number), 0, Math.PI * 2);
                g.fill();
            }));
            const face = this.add.image(0, 0, `target${i}`).setDisplaySize(size, size);
            return { ...target, box: this.add.container(0, 0, [face, text(this, 0, 0, String(points), size * 0.3)]) };
        });
        paint(this, 'arrow', 46, 12, g => {
            g.fillStyle = '#d8c39a';
            g.fillRect(6, 5, 34, 2);
            g.fillStyle = '#e8edf0';
            g.beginPath();
            g.moveTo(0, 6);
            g.lineTo(9, 1);
            g.lineTo(9, 11);
            g.fill();
            g.fillStyle = '#c5423f';
            for (const y of [0, 7]) g.fillRect(34, y, 11, 4.5);
        });
        this.burst = confetti(this);
        director.ready(this);
    }
    private drawWood() {
        const g = this.wood.clear();
        g.fillStyle(0x24311f).fillRect(0, 0, this.width, HEIGHT);
        for (const [color, size, y] of [[0x2c3a26, 120, 250], [0x35472d, 86, 300]]) {
            for (let x = -size / 3; x < this.width + size; x += size * 0.62) {
                g.fillStyle(color).fillTriangle(x, y - size * 1.5, x - size / 2, y, x + size / 2, y).fillRect(x - 5, y - 2, 10, HEIGHT);
            }
        }
        g.fillStyle(0x435a37).fillRect(0, 316, this.width, 24);
    }
    update(_time: number, delta: number) {
        const frames = Math.min(6, delta * 60 / 1000);
        for (const t of this.targets) {
            t.x += t.vx * frames;
            t.y += t.vy * frames;
            const right = Math.min(86, 100 - t.size / this.width * 100);
            if ((t.x < 2 && t.vx < 0) || (t.x > right && t.vx > 0)) t.vx *= -1;
            if ((t.y < 4 && t.vy < 0) || (t.y > 80 && t.vy > 0)) t.vy *= -1;
            t.box.setPosition(t.x / 100 * this.width + t.size / 2, t.y / 100 * HEIGHT + t.size / 2);
        }
    }
    shoot(x: number, y: number) {
        // The one drawn last is on top
        const hit = this.targets.findLast(t => Math.hypot(t.box.x - x, t.box.y - y) <= t.size / 2);
        const arrow = this.add.image(x, y, 'arrow').setOrigin(0, 0.5).setDisplaySize(46, 12).setRotation(0.7);
        if (hit) { // stays in the target and moves with it
            hit.box.add(arrow.setPosition(x - hit.box.x, y - hit.box.y));
            this.burst(x, y, 8 + hit.points);
            if (!isCalm()) this.tweens.add({ targets: hit.box, scale: { from: 1.25, to: 1 }, duration: 220 });
        }
        this.tweens.add({ targets: arrow, alpha: 0, delay: 700, duration: 300, onComplete: () => arrow.destroy() });
        const mark = text(this, x, y - 16, hit ? `+${hit.points}` : '✕', 22, hit ? '#ffe9a8' : '#d9ded6');
        this.tweens.add({ targets: mark, alpha: 0, y: y - (isCalm() ? 16 : 46), duration: 800, onComplete: () => mark.destroy() });
        return hit?.points ?? 0;
    }
    cheer() { this.burst(this.width / 2, 110, 70); }
};

export function AimAndWin() {
    const { toast } = useClub();
    const [arrows, setArrows] = useState(ARROWS);
    const [score, setScore] = useState(0);
    const [best, addBest] = useBest('aim');
    const director = useDirector<AimScene>();
    const [make] = useState(() => aimScene(director));
    const game = useRef({ arrows: ARROWS, score: 0 }); // two quick shots can come before React shows the first

    // On press, not on release: a moving target would be gone by then
    function shoot(e: PointerEvent<HTMLElement>) {
        const now = game.current;
        if (now.arrows === 0) return toast('Teer khatam. "Naya game" dabayein.');
        if (!director.now) return;
        const box = e.currentTarget.getBoundingClientRect();
        const points = director.now.shoot(e.clientX - box.left, e.clientY - box.top);
        now.arrows--;
        now.score += points;
        setArrows(now.arrows);
        setScore(now.score);
        play(points ? 'win' : 'tick');
        if (now.arrows > 0) return;
        const isBest = now.score > best;
        addBest(now.score);
        if (isBest) director.now.cheer();
        toast(isBest ? `Naya best score: ${now.score}!` : `Game khatam. Score: ${now.score}`, isBest ? 'success' : 'info');
    }
    function restart() {
        game.current = { arrows: ARROWS, score: 0 };
        setArrows(ARROWS);
        setScore(0);
        play('click');
    }
    return (
        <GamePage id="aim-and-win" side={<span className="arcade-score">Teer: {arrows} · Score: {score} · Best: {best}</span>}>
            <div className="aviator-container">
                <div className="aim-arena" onPointerDown={shoot}><Stage make={make} director={director} /></div>
                <div className="arcade-end"><button className="btn-promo-action" onClick={restart}>Naya game</button></div>
                <p className="paytable-note">Free game: na bet lagti hai, na chips milte hain. {ARROWS} teer hain. Chhota aur tez target zyada points deta hai.</p>
            </div>
        </GamePage>
    );
}
