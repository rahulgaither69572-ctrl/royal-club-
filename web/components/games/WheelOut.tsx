'use client';
// Wheel Out: one spin, ten slices that are not equally likely
import { useState } from 'react';
import { INSTANT_GAMES } from '@games/instantRules.js';
import type * as PhaserTypes from 'phaser';
import { rupees } from '@/lib/api';
import { play } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { useInstant } from '@/lib/useBets';
import { Chips, GamePage, useChip } from './GamePage';
import { InstantFair } from './InstantFair';
import { confetti, drawWheel, fit, turnWheel } from './sceneTools';
import { isCalm, Stage, useDirector } from './Stage';
import type { Director, MakeScene } from './Stage';

const { slices } = INSTANT_GAMES.wheelout;
const COLORS = [0x262c31, 0x31507a, 0x3b434a, 0x2f7a5f, 0x4d5a8c, 0xc98a3a, 0x2b3137, 0x9c4353, 0x6b4a7d, 0xdcb15c];
const label = (slice: number) => `${slices[slice].multiplier / 100}x`;
interface WheelScene { spin(slice: number): Promise<void>; cheer(amount: number): void }

const wheelScene = (director: Director<WheelScene>): MakeScene => P => class extends P.Scene implements WheelScene {
    private wheel!: PhaserTypes.GameObjects.Container;
    private pointer!: PhaserTypes.GameObjects.Triangle;
    private burst!: (x: number, y: number, amount?: number) => void;
    create() {
        fit(this, 340, 340);
        this.scale.on('resize', () => fit(this, 340, 340));
        this.add.graphics().fillStyle(0x8a6a2c).fillCircle(170, 178, 158).fillStyle(0xdcb15c).fillCircle(170, 178, 154);
        this.wheel = drawWheel(this, slices.map((_, i) => ({ label: label(i), color: COLORS[i], ink: i === 5 || i === 9 ? '#1c1408' : '#ffffff' })), 147, 0, 17).setPosition(170, 178);
        const lamps = this.add.graphics();
        for (let i = 0; i < 20; i++) lamps.fillStyle(i % 2 ? 0xfff3cf : 0x9c2f35).fillCircle(170 + Math.sin(i * Math.PI / 10) * 151, 178 - Math.cos(i * Math.PI / 10) * 151, 3.5);
        this.add.graphics().fillStyle(0x15191c).fillCircle(170, 178, 24).lineStyle(4, 0xdcb15c).strokeCircle(170, 178, 24);
        this.pointer = this.add.triangle(170, 4, 0, 0, 30, 0, 15, 34, 0xf6efe0).setStrokeStyle(2, 0x15191c).setOrigin(0.5, 0);
        this.burst = confetti(this);
        director.ready(this);
    }
    // Stops with the middle of the slice, or a little beside it, under the pointer
    spin(slice: number) {
        const target = 1 - (slice + 0.5 + (Math.random() - 0.5) * 0.4) / slices.length;
        return turnWheel(this, this.wheel, target, 6, 4100, slices.length, () => {
            play('tick');
            if (!isCalm()) this.tweens.add({ targets: this.pointer, angle: { from: -16, to: 0 }, duration: 90 });
        });
    }
    cheer(amount: number) { this.burst(170, 60, amount); }
};

export function WheelOut() {
    const { user } = useClub();
    const [chip, setChip] = useChip('wheelout', 100);
    const [shown, setShown] = useState({ text: 'Bet chunein aur wheel ghumayein.', look: '' });
    const { busy, bet } = useInstant('Wheel Out');
    const director = useDirector<WheelScene>();
    const [make] = useState(() => wheelScene(director));
    const spin = () => bet<{ slice: number }>('games/play/wheelout', { amount: chip }, async ({ slice, amount, payout }) => {
        setShown({ text: 'Wheel ghoom raha hai...', look: '' });
        await director.act(scene => scene.spin(slice));
        const profit = payout > amount;
        setShown({ text: payout > 0 ? `${label(slice)}: ${rupees(payout)} ${profit ? 'mile!' : 'wapas aaye.'}` : '0x: is baar nahi.', look: profit ? 'payout-win' : 'payout-loss' });
        if (profit) void director.act(scene => scene.cheer(Math.min(120, 20 + payout / amount * 4)));
        play(profit ? 'win' : 'lose');
    });
    return (
        <GamePage id="wheelout" side={<>RTP: <strong className="gold">97%</strong></>}>
            <div className="mines-board-container center">
                <div className="square-stage"><Stage make={make} director={director} /></div>
                <div className={`stage-result ${shown.look}`} role="status">{shown.text}</div>
                <button className="btn-promo-action btn-block" disabled={busy} onClick={spin}>{user ? `SPIN WHEEL (${rupees(chip)})` : 'LOG IN TO PLAY'}</button>
                <Chips value={chip} onChange={value => { if (!busy) setChip(value); }} />
                <InstantFair game="wheelout" />
                <p className="paytable-note">Sab hisse barabar chance ke nahi hain: 0x lagbhag 40% baar aata hai, aur 50x lagbhag 1,000 spins mein ek baar.</p>
            </div>
        </GamePage>
    );
}
