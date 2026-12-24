// The machine of Gem Temple: three reels, the special reel and the lucky wheel
import type * as PhaserTypes from 'phaser';
import { GEM_TEMPLE } from '@games/gemTempleRules.js';
import type { Gem, Special } from '@games/gemTempleRules.js';
import { play } from '@/lib/browser';
import { animate, confetti, drawWheel, fit, FONT, loadArt, paint, pause, Reel, text, turnWheel } from './sceneTools';
import { isCalm, sizeOf } from './Stage';
import type { Director, MakeScene } from './Stage';

export interface GemScene {
    spin(grid: Gem[], special: Special, extra: boolean, fast: boolean): Promise<void>;
    showWins(cells: number[][], special: boolean, big: boolean): void;
    turnWheel(prize: number): Promise<void>;
}
const NAMES = Object.keys(GEM_TEMPLE.SYMBOLS) as Gem[];
const CIRCLES: Record<string, string> = { 1: '#56606f', 2: '#2b7a3c', 3: '#177f91', 5: '#2457b0', 10: '#7a2a93', 15: '#b3202f', wheel: '#dcb15c' };
const PRIZES = GEM_TEMPLE.WHEEL.map(w => w[0]);
const SEGMENTS = PRIZES.map((_, i) => PRIZES[i * 4 % PRIZES.length]); // small and large prizes alternate round the wheel
const COLORS = [0x1d5f9e, 0x6d4524, 0x7a2a93, 0x27633f];
const random = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const GOLD = 0xffd566;

// Two drawings: wheel beside the reels, and on phones above them
const WIDE = { w: 736, h: 412, wheel: { x: 125, y: 206, r: 125, font: 15, grow: 1.12 }, frame: { x: 216, y: 0, w: 520, h: 412 }, heads: { y: 28, h: 28, font: 14 }, x: 232, y: 50, cell: 116, special: 122 };
const TALL = { w: 340, h: 380, wheel: { x: 170, y: 76, r: 76, font: 11, grow: 1.6 }, frame: { x: 0, y: 106, w: 340, h: 274 }, heads: { y: 126, h: 24, font: 12 }, x: 10, y: 144, cell: 75, special: 77 };

export const gemTempleScene = (director: Director<GemScene>): MakeScene => P => class extends P.Scene implements GemScene {
    private look = WIDE;
    private all!: PhaserTypes.GameObjects.Container;
    private wheelBox!: PhaserTypes.GameObjects.Container;
    private wheel!: PhaserTypes.GameObjects.Container;
    private pointer!: PhaserTypes.GameObjects.Triangle;
    private marks!: PhaserTypes.GameObjects.Graphics;
    private reels: Reel[] = [];
    private busy = 0;
    private faces: string[][] = [['ruby', 'wild', 'q'], ['k', 'wild', 'emerald'], ['sapphire', 'wild', 'a'], ['x5', 'x3', 'x10']];
    private burst!: (x: number, y: number, amount?: number) => void;

    async create() {
        const arts = await Promise.all(NAMES.map(name => loadArt(`gem-${name}`)));
        if (!this.sys.game) return; // the page was left meanwhile
        NAMES.forEach((name, i) => {
            const art = arts[i];
            paint(this, name, 116, 116, g => {
                g.fillStyle = name === 'wild' ? '#7c4a1c' : '#e2c793';
                g.fillRect(0, 0, 116, 116);
                g.strokeStyle = '#9b7540';
                g.strokeRect(0.5, 0.5, 115, 115);
                g.drawImage(art, 8, 8, 100, 100);
            });
        });
        for (const [value, color] of Object.entries(CIRCLES)) paint(this, value === 'wheel' ? 'xwheel' : `x${value}`, 122, 116, g => {
            g.fillStyle = '#7d2028';
            g.fillRect(0, 0, 122, 116);
            g.strokeStyle = '#4f1218';
            g.strokeRect(0.5, 0.5, 121, 115);
            g.beginPath();
            g.arc(61, 58, 44, 0, Math.PI * 2);
            g.fillStyle = color;
            g.fill();
            g.lineWidth = 4;
            g.strokeStyle = '#c8922e';
            g.stroke();
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillStyle = value === 'wheel' ? '#5a1016' : '#fff2c9';
            g.font = `800 ${value === 'wheel' ? 21 : 34}px ${FONT}`;
            g.fillText(value === 'wheel' ? 'WHEEL' : `${value}x`, 61, 60);
        });
        this.burst = confetti(this, [0xffd566, 0xfff0c2, 0xf0b93a]);
        this.build();
        this.scale.on('resize', () => { if (!this.busy) this.build(); });
        director.ready(this);
    }

    private build() {
        const { w, h } = sizeOf(this);
        this.look = w > h * 1.2 ? WIDE : TALL;
        const { wheel, frame, heads, x, y, cell, special } = this.look;
        fit(this, this.look.w, this.look.h);
        this.all?.destroy();

        const ring = this.add.graphics().fillStyle(0x7d5313).fillCircle(0, 0, wheel.r).fillStyle(0xc8922e).fillCircle(0, 0, wheel.r - 4);
        this.wheel = drawWheel(this, SEGMENTS.map((prize, i) => ({ label: `${prize}x`, color: i === SEGMENTS.length - 1 ? 0x9c2f35 : COLORS[i % 4] })), wheel.r - 12, -0.5, wheel.font);
        const hub = this.add.graphics().fillStyle(0xa8791f).fillCircle(0, 0, wheel.r * 0.24).fillStyle(GOLD).fillCircle(0, 0, wheel.r * 0.2);
        this.pointer = this.add.triangle(0, 0, 0, 0, 26, 0, 13, 26, 0xd8263f).setStrokeStyle(3, GOLD).setOrigin(0.5, 0).setPosition(0, -wheel.r - 4).setScale(wheel.r / 125);
        this.wheelBox = this.add.container(wheel.x, wheel.y, [ring, this.wheel, hub, this.pointer]);

        const specialX = x + 3 * cell + 18;
        const board = this.add.graphics();
        board.fillStyle(0x6d3d20).fillRoundedRect(frame.x, frame.y, frame.w, frame.h, 12).fillStyle(0xa9683f).fillRoundedRect(frame.x + 4, frame.y + 4, frame.w - 8, frame.h - 8, 9);
        board.fillStyle(0x7a4526).fillRoundedRect(x, heads.y - heads.h / 2, 3 * cell + 8, heads.h, 6).fillStyle(0x7d2028).fillRoundedRect(specialX, heads.y - heads.h / 2, special, heads.h, 6);
        const titles = [text(this, x + 1.5 * cell + 4, heads.y, '5 lines', heads.font, '#ffe9b0'), text(this, specialX + special / 2, heads.y, 'Special reel', heads.font, '#ffe9b0')];
        this.all = this.add.container(0, 0, [this.wheelBox, board, ...titles]);
        this.reels = [0, 1, 2, 3].map(i => new Reel(this, this.all, i < 3 ? x + i * (cell + 4) : specialX, y, i < 3 ? cell : special, cell));
        this.marks = this.add.graphics();
        this.all.add(this.marks);
        this.faces.forEach((keys, i) => this.reels[i].show(keys));
        this.reels[3].light([1]);
        this.mark(false);
    }

    // The special reel only counts in the middle
    private mark(lit: boolean) {
        const { x, y, cell, special } = this.look;
        const left = x + 3 * cell + 18;
        this.marks.clear();
        if (lit) this.marks.lineStyle(12, 0xffe04d, 0.3).strokeRoundedRect(left, y + cell, special, cell, 6);
        this.marks.lineStyle(4, lit ? 0xffe04d : 0xc8922e).strokeRoundedRect(left + 2, y + cell + 2, special - 4, cell - 4, 6);
    }

    async spin(grid: Gem[], special: Special, extra: boolean, fast: boolean) {
        this.busy++;
        this.mark(false);
        const values = GEM_TEMPLE.SPECIAL[extra ? 'extra' : 'normal'].map(o => o[0]);
        const other = () => `x${random(values.filter(v => v !== special))}`; // the neighbours are decoration
        this.faces = [...[0, 1, 2].map(col => [0, 1, 2].map(row => grid[row * 3 + col] as string)), [other(), `x${special}`, other()]];
        await Promise.all(this.reels.map(async (reel, i) => {
            const passing = Array.from({ length: 12 + i * 5 }, () => (i < 3 ? random(NAMES) : `x${random(values)}`));
            await reel.spin(this.faces[i], passing, (900 + i * 350) * (fast ? 0.35 : 1));
            play('tick');
        }));
        this.reels[3].light([1]);
        this.busy--;
    }

    showWins(lines: number[][], special: boolean, big: boolean) {
        const { x, y, cell } = this.look;
        const at = (i: number) => ({ x: x + (i % 3) * (cell + 4) + cell / 2, y: y + Math.floor(i / 3) * cell + cell / 2 });
        this.mark(special);
        if (!lines.length) return;
        const cells = new Set(lines.flat());
        this.reels.slice(0, 3).forEach((reel, col) => reel.light([0, 1, 2].filter(row => cells.has(row * 3 + col))));
        for (const line of lines) {
            const [from, , to] = line.map(at);
            this.marks.lineStyle(5, GOLD, 0.75).lineBetween(from.x, from.y, to.x, to.y);
        }
        for (const i of cells) {
            this.marks.lineStyle(4, GOLD).strokeRect(at(i).x - cell / 2 + 2, at(i).y - cell / 2 + 2, cell - 4, cell - 4);
            this.burst(at(i).x, at(i).y, big ? 22 : 7);
        }
    }

    async turnWheel(prize: number) {
        this.busy++;
        const { wheel, w } = this.look;
        this.all.bringToTop(this.wheelBox);
        const down = w === TALL.w ? { y: 190 } : {};
        await animate(this, { targets: this.wheelBox, scale: wheel.grow, ...down, duration: 300, ease: 'Back.easeOut' });
        const target = 1 - SEGMENTS.indexOf(prize) / SEGMENTS.length;
        await turnWheel(this, this.wheel, target, 5, 3600, SEGMENTS.length, () => {
            play('tick');
            if (!isCalm()) this.tweens.add({ targets: this.pointer, angle: { from: -14, to: 0 }, duration: 90 });
        });
        this.burst(this.wheelBox.x, this.wheelBox.y - wheel.r, 40);
        await pause(this, 800);
        await animate(this, { targets: this.wheelBox, scale: 1, y: wheel.y, duration: 250 });
        this.all.sendToBack(this.wheelBox);
        this.busy--;
    }
};
