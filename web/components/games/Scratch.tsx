'use client';
// Scratch & Win. The ticket is settled on the server when it is bought; the player only uncovers it
import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { INSTANT_GAMES } from '@games/instantRules.js';
import type * as PhaserTypes from 'phaser';
import { rupees } from '@/lib/api';
import { play } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { useInstant } from '@/lib/useBets';
import { Chips, GamePage, useChip } from './GamePage';
import { InstantFair } from './InstantFair';
import { confetti, fit, FONT, text } from './sceneTools';
import { density, Stage, useDirector } from './Stage';
import type { Director, MakeScene } from './Stage';

const RULES = INSTANT_GAMES.scratch;
const TILES = Array.from({ length: 9 }, (_, i) => i);
const [SIZE, CELL, GAP, RUB] = [380, 122, 7, 19];
const corner = (tile: number) => ({ x: (tile % 3) * (CELL + GAP), y: Math.floor(tile / 3) * (CELL + GAP) });
const DOTS = 6; // the tile counts as open when half of 6 x 6 points are rubbed off
interface ScratchScene {
    ticket(prizes: string[]): void;
    rub(from: { x: number; y: number }, to: { x: number; y: number }): number[]; // the tiles that opened. Places are 0 to 1
    open(tiles: number[]): void;
    cheer(tiles: number[]): void;
}

const scratchScene = (director: Director<ScratchScene>): MakeScene => P => class extends P.Scene implements ScratchScene {
    private paper!: PhaserTypes.GameObjects.Graphics;
    private words: PhaserTypes.GameObjects.Text[] = [];
    private foil!: PhaserTypes.Textures.CanvasTexture;
    private rubbed: Set<number>[] = [];
    private dust!: PhaserTypes.GameObjects.Particles.ParticleEmitter;
    private burst!: (x: number, y: number, amount?: number) => void;
    create() {
        fit(this, SIZE, SIZE);
        this.scale.on('resize', () => fit(this, SIZE, SIZE));
        this.paper = this.add.graphics();
        this.words = TILES.map(i => text(this, corner(i).x + CELL / 2, corner(i).y + CELL / 2, '', 21, '#3a2a0c'));
        this.foil = this.textures.createCanvas('foil', SIZE * density(), SIZE * density())!;
        this.add.image(0, 0, 'foil').setOrigin(0, 0).setDisplaySize(SIZE, SIZE);
        this.burst = confetti(this);
        this.dust = this.add.particles(0, 0, 'bit', { emitting: false, lifespan: 500, speed: { min: 20, max: 90 }, gravityY: 300, scale: 0.35, tint: [0xa9aca9, 0xc4c7c4], alpha: { start: 1, end: 0 } });
        this.cover();
        director.ready(this);
    }
    private drawPaper(winners: number[]) {
        this.paper.clear();
        for (const i of TILES) this.paper.fillStyle(winners.includes(i) ? 0x45c486 : 0xf6ead0).fillRoundedRect(corner(i).x, corner(i).y, CELL, CELL, 8);
    }
    private cover() {
        this.rubbed = TILES.map(() => new Set());
        this.drawPaper([]);
        const g = this.foil.context;
        g.setTransform(density(), 0, 0, density(), 0, 0);
        g.globalCompositeOperation = 'source-over';
        g.clearRect(0, 0, SIZE, SIZE);
        for (const i of TILES) {
            const { x, y } = corner(i);
            const shine = g.createLinearGradient(x, y, x + CELL, y + CELL);
            [['#8f9391', 0], ['#c9ccca', 0.45], ['#a4a8a6', 0.6], ['#b8bbb9', 1]].forEach(([color, at]) => shine.addColorStop(at as number, color as string));
            g.fillStyle = shine;
            g.beginPath();
            g.roundRect(x, y, CELL, CELL, 8);
            g.fill();
            g.fillStyle = '#59605d';
            g.font = `700 16px ${FONT}`;
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText('Scratch', x + CELL / 2, y + CELL / 2);
        }
        this.foil.refresh();
    }
    ticket(prizes: string[]) {
        this.cover();
        prizes.forEach((prize, i) => this.words[i].setText(prize));
    }
    rub(from: { x: number; y: number }, to: { x: number; y: number }) {
        const [a, b] = [from, to].map(p => ({ x: p.x * SIZE, y: p.y * SIZE }));
        const g = this.foil.context;
        g.globalCompositeOperation = 'destination-out';
        g.lineWidth = RUB * 2;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x + 0.01, b.y);
        g.stroke();
        this.foil.refresh();
        this.dust.explode(2, b.x, b.y);
        const length = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
        return TILES.filter(i => {
            const seen = this.rubbed[i];
            if (seen.size > DOTS * DOTS / 2) return false; // open already
            for (let dot = 0; dot < DOTS * DOTS; dot++) {
                const x = corner(i).x + (dot % DOTS + 0.5) * CELL / DOTS;
                const y = corner(i).y + (Math.floor(dot / DOTS) + 0.5) * CELL / DOTS;
                const along = length ? Math.min(1, Math.max(0, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / length)) : 0;
                if (Math.hypot(a.x + along * (b.x - a.x) - x, a.y + along * (b.y - a.y) - y) <= RUB) seen.add(dot);
            }
            return seen.size > DOTS * DOTS / 2;
        });
    }
    open(tiles: number[]) {
        this.foil.context.globalCompositeOperation = 'source-over';
        for (const i of tiles) {
            for (let dot = 0; dot < DOTS * DOTS; dot++) this.rubbed[i].add(dot);
            this.foil.context.clearRect(corner(i).x - 1, corner(i).y - 1, CELL + 2, CELL + 2);
            this.dust.explode(10, corner(i).x + CELL / 2, corner(i).y + CELL / 2);
        }
        this.foil.refresh();
    }
    cheer(tiles: number[]) {
        this.drawPaper(tiles);
        for (const i of tiles) this.burst(corner(i).x + CELL / 2, corner(i).y + CELL / 2, 18);
    }
};

export function Scratch() {
    const { user, toast } = useClub();
    const [chip, setChip] = useChip('scratch', 100);
    const [tiles, setTiles] = useState<number[] | null>(null); // prizes of the bought ticket
    const [open, setOpen] = useState<number[]>([]);
    const { busy, bet } = useInstant('Scratch & Win');
    const director = useDirector<ScratchScene>();
    const [make] = useState(() => scratchScene(director));
    const opened = useRef(new Set<number>());
    const finish = useRef<(() => void) | null>(null); // set while a ticket is being scratched
    const hand = useRef<{ x: number; y: number; moved: boolean } | null>(null);
    const prize = (tile: number) => rupees(RULES.prizes[tile].multiplier / 100 * chip);

    async function buy() {
        await bet<{ tiles: number[] }>('games/play/scratch', { amount: chip }, async result => {
            opened.current = new Set();
            setOpen([]);
            setTiles(result.tiles);
            await director.act(scene => scene.ticket(result.tiles.map(prize)));
            await new Promise<void>(resolve => { finish.current = resolve; });
            finish.current = null;
            const won = RULES.winner(result.tiles);
            if (won !== null) void director.act(scene => scene.cheer(TILES.filter(i => result.tiles[i] === won)));
            play(result.payout > 0 ? 'win' : 'lose');
            toast(result.payout > 0 ? `3 match! ${rupees(result.payout)} mile!` : 'Is baar 3 match nahi hue.', result.payout > 0 ? 'success' : 'info');
        });
    }
    function reveal(list: number[]) {
        const fresh = list.filter(i => !opened.current.has(i));
        if (!finish.current || !fresh.length) return;
        fresh.forEach(i => opened.current.add(i));
        setOpen([...opened.current]);
        director.now?.open(fresh);
        play('cardFlip');
        if (opened.current.size === 9) finish.current();
    }
    const place = (e: PointerEvent<HTMLElement>) => {
        const box = e.currentTarget.getBoundingClientRect();
        return { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
    };
    const tap = (tile: number) => (finish.current ? reveal([tile]) : toast('Pehle ticket kharidein.'));
    return (
        <GamePage id="scratch" side={<>RTP: <strong className="gold">97%</strong></>}>
            <div className="mines-board-container center">
                <div className="square-stage scratch-area"
                    onPointerDown={e => {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        hand.current = { ...place(e), moved: false };
                    }}
                    onPointerMove={e => {
                        if (!hand.current || !finish.current) return;
                        const to = place(e);
                        if (!hand.current.moved && Math.hypot(to.x - hand.current.x, to.y - hand.current.y) < 0.02) return; // still a tap
                        reveal(director.now?.rub(hand.current, to) ?? []);
                        hand.current = { ...to, moved: true };
                    }}
                    onPointerUp={e => {
                        if (hand.current && !hand.current.moved) {
                            const { x, y } = place(e);
                            const at = (v: number) => Math.min(2, Math.max(0, Math.floor(v * 3)));
                            tap(at(y) * 3 + at(x));
                        }
                        hand.current = null;
                    }}
                    onPointerCancel={() => { hand.current = null; }}>
                    <Stage make={make} director={director} />
                    <div className="scratch-keys">
                        {TILES.map(i => <button key={i} aria-label={`Tile ${i + 1}: ${tiles && open.includes(i) ? prize(tiles[i]) : 'band'}`} onClick={e => { if (e.detail === 0) tap(i); }} />)}
                    </div>
                </div>
                <p className="paytable-note">Ungli ya mouse se ragdein, ya tile par tap karein.</p>
                <div className="step-actions">
                    <button className="btn-promo-action" disabled={busy} onClick={buy}>{user ? `BUY TICKET (${rupees(chip)})` : 'LOG IN TO PLAY'}</button>
                    <button className="btn-secondary" disabled={!busy || !tiles || open.length === 9} onClick={() => reveal(TILES)}>SCRATCH ALL</button>
                </div>
                <Chips value={chip} onChange={value => { if (!busy) setChip(value); }} />
                <InstantFair game="scratch" />
                <p className="paytable-note">3 match par ticket ka 2x, 5x, 10x, 50x, 250x ya 1,000x milta hai. Bada inaam kam aata hai.</p>
            </div>
        </GamePage>
    );
}
