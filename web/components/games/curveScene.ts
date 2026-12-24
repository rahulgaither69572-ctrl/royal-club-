// The rising curve of Crash and Aviator
import type * as PhaserTypes from 'phaser';
import type { CrashRules } from '@games/crashRules.js';
import { density, isCalm, sizeOf } from './Stage';
import type { MakeScene } from './Stage';

export interface Flight { phase: 'waiting' | 'running' | 'crashed'; ms: number } // ms since the start, or until the crash
type Tip = 'spark' | 'plane';

const GREEN = 0x45c486, RED = 0xef6a6a, GOLD = 0xdcb15c, CREAM = 0xf6efe0, GREY = 0x9aa0a3, LINE = 0x2b3137;
const POINTS = 80;

// Grid steps of 1, 2 or 5 times a power of ten
function gridStep(span: number) {
    const unit = 10 ** Math.floor(Math.log10(span / 4));
    return [1, 2, 5, 10].map(n => n * unit).find(step => span / step <= 5)!;
}

export const curveScene = (rules: CrashRules, tip: Tip, read: () => Flight): MakeScene => P => class extends P.Scene {
    private sky!: PhaserTypes.GameObjects.Graphics;
    private curve!: PhaserTypes.GameObjects.Graphics;
    private front!: PhaserTypes.GameObjects.Container;
    private propeller?: PhaserTypes.GameObjects.Graphics;
    private trail!: PhaserTypes.GameObjects.Particles.ParticleEmitter;
    private burst!: PhaserTypes.GameObjects.Particles.ParticleEmitter;
    private labels: PhaserTypes.GameObjects.Text[] = [];
    private stars = Array.from({ length: 36 }, () => ({ x: Math.random(), y: Math.random(), depth: 0.3 + Math.random() * 0.7 }));
    private before: Flight['phase'] | null = null;
    private crashedFor = Infinity; // ms since the crash was seen here
    private calm = isCalm();

    create() {
        this.cameras.main.setOrigin(0, 0).setZoom(density());
        const dot = this.make.graphics({}, false).fillStyle(0xffffff).fillCircle(8, 8, 8);
        dot.generateTexture('dot', 16, 16).destroy();
        this.sky = this.add.graphics();
        this.curve = this.add.graphics();
        this.trail = this.add.particles(0, 0, 'dot', tip === 'plane'
            ? { emitting: false, frequency: 45, lifespan: 900, speedX: { min: -50, max: -20 }, speedY: { min: 0, max: 18 }, scale: { start: 0.25, end: 0.9 }, alpha: { start: 0.22, end: 0 }, tint: CREAM }
            : { emitting: false, frequency: 30, lifespan: 500, speed: { min: 10, max: 45 }, scale: { start: 0.35, end: 0 }, alpha: { start: 0.7, end: 0 }, tint: GREEN });
        this.burst = this.add.particles(0, 0, 'dot', { emitting: false, lifespan: 800, speed: { min: 60, max: 260 }, gravityY: 260, scale: { start: 0.6, end: 0 }, alpha: { start: 1, end: 0 }, tint: [RED, GOLD, CREAM] });
        this.front = this.add.container(0, 0, tip === 'plane' ? this.plane() : [this.add.graphics()]);
    }

    private plane() {
        const body = this.add.graphics();
        const shape = (points: number[][]) => body.fillPoints(points.map(([x, y]) => ({ x, y })) as PhaserTypes.Math.Vector2[], true);
        body.fillStyle(GOLD);
        shape([[2, 0], [-8, -20], [0, -20], [14, 0], [0, 20], [-8, 20]]);
        shape([[-16, 0], [-22, -9], [-16, -9], [-8, 0], [-16, 9], [-22, 9]]);
        body.fillStyle(CREAM).fillEllipse(3, 0, 46, 10, 32);
        this.propeller = this.add.graphics().fillStyle(GREY).fillEllipse(0, 0, 3, 20, 16);
        this.propeller.setPosition(27, 0);
        return [body, this.propeller];
    }

    update(time: number, delta: number) {
        const { phase, ms } = read();
        const { w, h } = sizeOf(this);
        const [left, right, top, bottom] = [44, w - 24, 20, h - 28];
        const value = (at: number) => Math.exp(rules.GROWTH * at);
        const spanMs = Math.max(8000, ms);
        const spanValue = Math.max(1, (value(ms) - 1) * 1.15);
        const x = (at: number) => left + (right - left) * at / spanMs;
        const y = (v: number) => bottom - (bottom - top) * (v - 1) / spanValue;

        this.drawSky(phase, delta, value(ms), w, h);
        this.drawGrid({ left, right, h }, x, y, spanMs, spanValue);
        this.curve.clear();
        const at = { x: x(ms), y: y(value(ms)) };
        if (ms > 0) {
            const line = Array.from({ length: POINTS + 1 }, (_, i) => ({ x: x(ms * i / POINTS), y: y(value(ms * i / POINTS)) })) as PhaserTypes.Math.Vector2[];
            const color = phase === 'crashed' ? RED : GREEN;
            this.curve.fillStyle(color, 0.15).fillPoints([...line, { x: at.x, y: bottom } as PhaserTypes.Math.Vector2], true);
            this.curve.lineStyle(4, color).strokePoints(line);
        }

        if (phase === 'crashed' && this.before === 'running') this.crash(at);
        else if (phase !== 'crashed' || this.before === null) this.crashedFor = Infinity;
        else this.crashedFor += delta;
        this.before = phase;

        const moving = phase === 'running' && !this.calm;
        if (moving !== this.trail.emitting) moving ? this.trail.start() : this.trail.stop();
        const slope = rules.GROWTH * value(ms) * (bottom - top) / spanValue / ((right - left) / spanMs);
        if (tip === 'plane') this.fly(phase, at, Math.min(0.9, Math.atan(slope)), ms, w + h);
        else this.shine(phase, at, time);
    }

    private crash(at: { x: number; y: number }) {
        this.crashedFor = 0;
        if (this.calm || tip === 'plane') return;
        this.burst.explode(28, at.x, at.y);
        this.cameras.main.shake(180, 0.006);
    }

    // Small lights that pass by faster the higher the multiplier is
    private drawSky(phase: Flight['phase'], delta: number, height: number, w: number, h: number) {
        const speed = phase === 'running' && !this.calm ? delta * (0.00004 + 0.00003 * Math.log(height)) : 0;
        this.sky.clear();
        for (const star of this.stars) {
            star.x -= speed * star.depth;
            star.y += speed * star.depth * 0.5;
            if (star.x < 0) star.x = 1;
            if (star.y > 1) star.y = 0;
            this.sky.fillStyle(CREAM, 0.25 * star.depth).fillCircle(star.x * w, star.y * h, 1.4 * star.depth);
        }
    }

    private drawGrid({ left, right, h }: { left: number; right: number; h: number }, x: (at: number) => number, y: (v: number) => number, spanMs: number, spanValue: number) {
        let used = 0;
        const label = (text: string, lx: number, ly: number) => {
            const el = this.labels[used] ??= this.add.text(0, 0, '', { fontFamily: 'Archivo, sans-serif', fontSize: '12px', color: '#9aa0a3', resolution: density() }).setDepth(-1);
            used++;
            el.setPosition(lx, ly).setVisible(true);
            if (el.text !== text) el.setText(text);
        };
        const rise = gridStep(spanValue);
        this.sky.lineStyle(1, LINE);
        for (let v = 1; v <= 1 + spanValue; v += rise) {
            this.sky.lineBetween(left, y(v), right, y(v));
            label(`${+v.toFixed(2)}x`, 6, y(v) - 7);
        }
        const seconds = gridStep(spanMs / 1000);
        for (let s = seconds; s <= spanMs / 1000; s += seconds) label(`${+s.toFixed(1)}s`, x(s * 1000) - 8, h - 20);
        this.labels.slice(used).forEach(el => el.setVisible(false));
    }

    private shine(phase: Flight['phase'], at: { x: number; y: number }, time: number) {
        this.trail.setPosition(at.x, at.y);
        const light = (this.front.list[0] as PhaserTypes.GameObjects.Graphics).clear();
        this.front.setPosition(at.x, at.y).setVisible(phase !== 'waiting');
        const color = phase === 'crashed' ? RED : GREEN;
        light.fillStyle(color, 0.25).fillCircle(0, 0, phase === 'running' && !this.calm ? 14 + Math.sin(time * 0.008) * 3 : 12);
        light.fillStyle(color).fillCircle(0, 0, 7);
    }

    // After the crash the plane leaves the picture and the curve stays
    private fly(phase: Flight['phase'], at: { x: number; y: number }, angle: number, ms: number, far: number) {
        const away = phase === 'crashed' ? Math.min(1, this.crashedFor / 700) : 0;
        const exit = away * away * far;
        const bob = phase === 'running' && !this.calm ? Math.sin(ms * 0.003) * 2 : 0;
        this.front.setPosition(at.x + Math.cos(angle) * exit, at.y - Math.sin(angle) * exit + bob).setRotation(-angle).setVisible(phase !== 'waiting' && away < 1);
        this.trail.setPosition(at.x - Math.cos(angle) * 20, at.y + Math.sin(angle) * 20);
        this.propeller!.scaleY = this.calm ? 1 : Math.cos(ms * 0.05);
    }
};
