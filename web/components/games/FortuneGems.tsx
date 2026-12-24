'use client';
// Fortune Gems: a 3x3 slot with 5 lines
import { useState } from 'react';
import { INSTANT_GAMES } from '@games/instantRules.js';
import type * as PhaserTypes from 'phaser';
import { rupees } from '@/lib/api';
import { play } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { useInstant } from '@/lib/useBets';
import { Chips, GamePage, useChip } from './GamePage';
import { InstantFair } from './InstantFair';
import { confetti, fit, paint, Reel } from './sceneTools';
import { Stage, useDirector } from './Stage';
import type { Director, MakeScene } from './Stage';

const RULES = INSTANT_GAMES.fortune_gems;
const START = [3, 2, 1, 4, 6, 4, 0, 3, 2];
interface SlotScene { spin(grid: number[]): Promise<void>; showWins(lines: number[][]): void }

const slotScene = (director: Director<SlotScene>): MakeScene => P => class extends P.Scene implements SlotScene {
    private reels: Reel[] = [];
    private marks!: PhaserTypes.GameObjects.Graphics;
    private burst!: (x: number, y: number, amount?: number) => void;
    create() {
        fit(this, 340, 340);
        this.scale.on('resize', () => fit(this, 340, 340));
        RULES.symbols.forEach(({ icon }, i) => paint(this, `s${i}`, 100, 100, g => {
            g.fillStyle = '#f5ead4';
            g.beginPath();
            g.roundRect(2, 2, 96, 96, 8);
            g.fill();
            g.font = '52px sans-serif';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(icon, 50, 54);
        }));
        const board = this.add.graphics().fillStyle(0x4f2e10).fillRoundedRect(0, 0, 340, 340, 16).fillStyle(0x3a200a).fillRect(12, 16, 316, 308);
        const all = this.add.container(0, 0, [board]);
        this.reels = [0, 1, 2].map(col => new Reel(this, all, 16 + col * 104, 20, 100, 100));
        this.reels.forEach((reel, col) => reel.show([0, 1, 2].map(row => `s${START[row * 3 + col]}`)));
        this.marks = this.add.graphics();
        this.burst = confetti(this);
        director.ready(this);
    }
    async spin(grid: number[]) {
        this.marks.clear();
        // The symbols that pass by are only for show
        await Promise.all(this.reels.map(async (reel, col) => {
            await reel.spin([0, 1, 2].map(row => `s${grid[row * 3 + col]}`), Array.from({ length: 12 + col * 5 }, () => `s${RULES.draw(Math.random)}`), 700 + col * 300);
            play('tick');
        }));
    }
    showWins(lines: number[][]) {
        if (!lines.length) return;
        const at = (i: number) => ({ x: 66 + (i % 3) * 104, y: 70 + Math.floor(i / 3) * 100 });
        const cells = new Set(lines.flat());
        this.reels.forEach((reel, col) => reel.light([0, 1, 2].filter(row => cells.has(row * 3 + col))));
        for (const line of lines) this.marks.lineStyle(5, 0xdcb15c, 0.8).lineBetween(at(line[0]).x, at(line[0]).y, at(line[2]).x, at(line[2]).y);
        for (const i of cells) {
            this.marks.lineStyle(4, 0xdcb15c).strokeRoundedRect(at(i).x - 48, at(i).y - 48, 96, 96, 8);
            this.burst(at(i).x, at(i).y, 9);
        }
    }
};

export function FortuneGems() {
    const { user, toast } = useClub();
    const [chip, setChip] = useChip('fg', 50);
    const { busy, bet } = useInstant('Fortune Gems');
    const director = useDirector<SlotScene>();
    const [make] = useState(() => slotScene(director));
    const spin = () => bet<{ grid: number[] }>('games/play/fortune_gems', { amount: chip }, async ({ grid, payout }) => {
        await director.act(scene => scene.spin(grid));
        await director.act(scene => scene.showWins(RULES.wins(grid).map(w => w.line)));
        play(payout > 0 ? 'win' : 'lose');
        toast(payout > 0 ? `${rupees(payout)} mile!` : 'Is baar nahi.', payout > 0 ? 'success' : 'info');
    });
    return (
        <GamePage id="fortune-gems" side={<>RTP: <strong className="gold">97%</strong></>}>
            <div className="mines-board-container center">
                <div className="square-stage"><Stage make={make} director={director} /></div>
                <div className="paytable">{RULES.symbols.toReversed().map(({ icon, multiplier }, i) => <span key={icon}>{icon} {multiplier / 100}x{i === 0 && ', also wild'}</span>)}</div>
                <p className="paytable-note">Ek line par teen same symbols par inaam milta hai. 5 lines: 3 rows aur 2 diagonals.</p>
                <button className="btn-promo-action btn-block" disabled={busy} onClick={spin}>{user ? `SPIN (${rupees(chip)})` : 'LOG IN TO PLAY'}</button>
                <Chips value={chip} onChange={value => { if (!busy) setChip(value); }} />
                <InstantFair game="fortune_gems" />
            </div>
        </GamePage>
    );
}
