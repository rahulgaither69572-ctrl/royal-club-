// What the Phaser scenes share: fixed drawing sizes, textures from SVG and canvas, reels, wheels and confetti
import type * as PhaserTypes from 'phaser';
import { ART } from '@/lib/art';
import { density, isCalm, sizeOf } from './Stage';

type Scene = PhaserTypes.Scene;
type Container = PhaserTypes.GameObjects.Container;
type Draw = (g: CanvasRenderingContext2D) => void;
export const FONT = 'Archivo, sans-serif';

// Shows a drawing of w x h units as large as the stage allows, in its middle. Without w: as wide as the stage is.
// Returns the width in units
export function fit(scene: Scene, w: number | null, h: number) {
    const size = sizeOf(scene);
    const scale = w === null ? size.h / h : Math.min(size.w / w, size.h / h);
    const width = w ?? size.w / scale;
    scene.cameras.main.setOrigin(0, 0).setZoom(scale * density()).setScroll((width - size.w / scale) / 2, (h - size.h / scale) / 2);
    return width;
}

const SHARP = () => Math.ceil(density() * 1.5); // drawings can be shown larger than their size in units
export function paint(scene: Scene, key: string, w: number, h: number, draw: Draw) {
    const sharp = SHARP();
    const texture = scene.textures.createCanvas(key, Math.ceil(w * sharp), Math.ceil(h * sharp))!;
    texture.context.scale(sharp, sharp);
    draw(texture.context);
    texture.refresh();
}
export async function loadArt(name: string, w = 100, h = 100) {
    const image = new Image(w * 4, h * 4);
    image.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 4}" height="${h * 4}">${ART[name]}</svg>`)}`;
    await image.decode();
    return image;
}
export const text = (scene: Scene, x: number, y: number, words: string, size: number, color = '#ffffff', weight = '800') =>
    scene.add.text(x, y, words, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: weight, color, resolution: SHARP() }).setOrigin(0.5);

// Animations as promises. Players who asked for less motion see the end at once
export const animate = (scene: Scene, config: PhaserTypes.Types.Tweens.TweenBuilderConfig) => new Promise<void>(resolve => {
    scene.tweens.add({ ...config, ...(isCalm() ? { duration: 1, delay: 0 } : {}), onComplete: () => resolve() });
});
export const count = (scene: Scene, from: number, to: number, duration: number, ease: string, onValue: (value: number) => void) => new Promise<void>(resolve => {
    scene.tweens.addCounter({
        from, to, ease, duration: isCalm() ? 1 : duration,
        onUpdate: tween => onValue(tween.getValue() ?? to),
        onComplete: () => { onValue(to); resolve(); }
    });
});
export const pause = (scene: Scene, ms: number) => new Promise<void>(resolve => { scene.time.delayedCall(isCalm() ? Math.min(ms, 100) : ms, resolve); });

export function confetti(scene: Scene, colors = [0xffd566, 0xef6a6a, 0x45c486, 0x6ea6f5, 0xf6efe0]) {
    if (!scene.textures.exists('bit')) paint(scene, 'bit', 6, 6, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 6, 6); });
    const emitter = scene.add.particles(0, 0, 'bit', {
        emitting: false, lifespan: { min: 700, max: 1300 }, speed: { min: 80, max: 340 }, angle: { min: 200, max: 340 }, gravityY: 520, rotate: { start: 0, end: 540 },
        scale: { start: 1 / SHARP(), end: 0.4 / SHARP() }, alpha: { start: 1, end: 0 }, tint: colors
    }).setDepth(50);
    return (x: number, y: number, amount = 30) => { if (!isCalm()) emitter.explode(amount, x, y); };
}

// Three cells of a slot column. Cells that are half outside are cut off
export class Reel {
    private cells: PhaserTypes.GameObjects.Image[];
    private strip: string[] = [];
    constructor(private scene: Scene, parent: Container, x: number, private y: number, private w: number, private h: number) {
        this.cells = [0, 1, 2, 3].map(() => scene.add.image(x, y, '__DEFAULT').setOrigin(0, 0).setVisible(false));
        parent.add(this.cells);
    }
    get shown() { return this.strip.slice(0, 3); }
    show(keys: string[]) {
        this.strip = keys;
        this.draw(0);
    }
    async spin(keys: string[], passing: string[], ms: number) {
        this.light(null);
        this.strip = [...keys, ...passing, ...this.shown];
        const from = (keys.length + passing.length) * this.h;
        this.draw(from);
        await count(this.scene, from, 0, ms, 'Cubic.easeOut', at => this.draw(at));
        this.show(keys);
    }
    // Darkens every cell that is not in the list
    light(rows: number[] | null) {
        this.cells.forEach((cell, row) => (rows && !rows.includes(row) ? cell.setTint(0x6a6a6a) : cell.clearTint()));
    }
    private draw(offset: number) {
        const first = Math.floor(offset / this.h);
        this.cells.forEach((cell, i) => {
            const key = this.strip[first + i];
            const y = i * this.h - (offset - first * this.h);
            const top = Math.max(0, -y);
            const bottom = Math.max(0, y + this.h - 3 * this.h);
            cell.setVisible(!!key && top + bottom < this.h);
            if (!cell.visible) return;
            cell.setTexture(key).setDisplaySize(this.w, this.h).setY(this.y + y);
            const scale = cell.frame.height / this.h;
            cell.setCrop(0, top * scale, cell.frame.width, (this.h - top - bottom) * scale);
        });
    }
}

export interface Slice { label: string; color: number; ink?: string }
// start: where the first slice begins, in slices clockwise from the top
export function drawWheel(scene: Scene, slices: Slice[], radius: number, start: number, fontSize: number) {
    const step = Math.PI * 2 / slices.length;
    const face = scene.add.graphics();
    const parts: PhaserTypes.GameObjects.GameObject[] = [face];
    slices.forEach(({ label, color, ink }, i) => {
        const from = (i + start) * step - Math.PI / 2;
        face.fillStyle(color).slice(0, 0, radius, from, from + step).fillPath();
        face.lineStyle(1.5, 0x15191c, 0.7).lineBetween(0, 0, Math.cos(from) * radius, Math.sin(from) * radius);
        const middle = from + step / 2;
        parts.push(text(scene, Math.cos(middle) * radius * 0.78, Math.sin(middle) * radius * 0.78, label, fontSize, ink ?? '#fff3cf').setRotation(middle + Math.PI / 2));
    });
    return scene.add.container(0, 0, parts);
}

// Turns clockwise to an angle (0 to 1 of a turn). onSlice is called when an edge passes the pointer
export async function turnWheel(scene: Scene, wheel: Container, target: number, turns: number, ms: number, slices: number, onSlice: () => void) {
    const from = wheel.getData('turn') ?? 0;
    const to = from + turns + ((target - from) % 1 + 1) % 1;
    let edge = Math.floor(from * slices);
    let last = 0;
    await count(scene, from, to, ms, 'Quint.easeOut', at => {
        wheel.setRotation(at * Math.PI * 2);
        const now = Math.floor(at * slices);
        if (now !== edge && scene.time.now - last > 55) {
            last = scene.time.now;
            onSlice();
        }
        edge = now;
    });
    wheel.setData('turn', to % 1);
}
