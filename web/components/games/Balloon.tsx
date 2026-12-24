'use client';
// Balloon Mania. The first pump places the bet; holding the button keeps pumping
import { useEffect, useRef, useState } from 'react';
import type * as PhaserTypes from 'phaser';
import { rupees } from '@/lib/api';
import { useClub } from '@/lib/club';
import { times, useStepGame } from '@/lib/useStepGame';
import { Chips, GamePage, useChip } from './GamePage';
import { animate, confetti, fit, paint, text } from './sceneTools';
import { isCalm, Stage, useDirector } from './Stage';
import type { Director, MakeScene } from './Stage';
import { StepFair } from './StepGame';

const HEIGHT = 300;
const KNOT = 262; // the balloon grows upwards from here
interface BalloonScene { reset(): void; blow(multiplier: number): void; pop(): void; fly(multiplier: number): void }

const balloonScene = (director: Director<BalloonScene>): MakeScene => P => class extends P.Scene implements BalloonScene {
    private balloon!: PhaserTypes.GameObjects.Container;
    private skin!: PhaserTypes.GameObjects.Image;
    private words!: PhaserTypes.GameObjects.Text;
    private string!: PhaserTypes.GameObjects.Graphics;
    private pump!: PhaserTypes.GameObjects.Graphics;
    private middle = 0;
    private burst!: (x: number, y: number, amount?: number) => void;
    create() {
        for (const [key, light, main, dark] of [['calm', '#f3a5c0', '#cc5c86', '#8f3158'], ['danger', '#f59a8c', '#c5423f', '#7d1f22']]) paint(this, key, 100, 124, g => {
            const shine = g.createRadialGradient(34, 34, 4, 50, 54, 62);
            shine.addColorStop(0, light);
            shine.addColorStop(0.45, main);
            shine.addColorStop(1, dark);
            g.fillStyle = shine;
            g.beginPath();
            g.moveTo(50, 116);
            g.bezierCurveTo(20, 100, 3, 74, 3, 48);
            g.bezierCurveTo(3, 20, 24, 3, 50, 3);
            g.bezierCurveTo(76, 3, 97, 20, 97, 48);
            g.bezierCurveTo(97, 74, 80, 100, 50, 116);
            g.fill();
            g.beginPath();
            g.moveTo(50, 113);
            g.lineTo(43, 123);
            g.lineTo(57, 123);
            g.fill();
            g.fillStyle = 'rgba(255, 255, 255, 0.35)';
            g.beginPath();
            g.ellipse(30, 32, 7, 15, 0.6, 0, Math.PI * 2);
            g.fill();
        });
        this.string = this.add.graphics().lineStyle(2, 0xdfe3e1, 0.6).lineBetween(0, 0, 0, 26);
        this.pump = this.add.graphics();
        this.pump.fillStyle(0x3b434a).fillRoundedRect(-52, 24, 104, 14, 5).fillStyle(0xdcb15c).fillRoundedRect(-16, 10, 32, 16, 4);
        this.skin = this.add.image(0, 0, 'calm').setOrigin(0.5, 1).setDisplaySize(100, 124);
        this.balloon = this.add.container(0, KNOT, [this.skin]);
        this.words = text(this, 0, 0, '1.00x', 22);
        this.burst = confetti(this, [0xcc5c86, 0xf3a5c0, 0xef6a6a]);
        const place = () => {
            this.middle = fit(this, null, HEIGHT) / 2;
            [this.string, this.pump, this.balloon, this.words].forEach(o => o.setX(this.middle));
        };
        this.string.setY(KNOT);
        this.pump.setY(KNOT);
        place();
        this.scale.on('resize', place);
        director.ready(this);
    }
    update(time: number) {
        if (!isCalm()) this.balloon.setRotation(Math.sin(time / 700) * 0.03);
        this.words.setPosition(this.balloon.x, this.balloon.y - 70 * this.balloon.scale);
    }
    reset() {
        this.tweens.killAll();
        this.balloon.setVisible(true).setAlpha(1).setScale(0.75).setPosition(this.middle, KNOT);
        this.skin.setTexture('calm').setDisplaySize(100, 124);
        this.string.setVisible(true);
        this.words.setText('1.00x').setColor('#ffffff').setAlpha(1).setFontSize(22);
    }
    blow(multiplier: number) {
        this.tweens.killAll();
        this.balloon.setVisible(true).setAlpha(1).setPosition(this.middle, KNOT);
        this.skin.setTexture(multiplier > 350 ? 'danger' : 'calm').setDisplaySize(100, 124);
        this.words.setText(times(multiplier)).setFontSize(Math.min(34, 20 + multiplier / 60)).setColor('#ffffff').setAlpha(1);
        void animate(this, { targets: this.balloon, scale: Math.min(2.05, 0.75 + (multiplier - 100) * 0.003), duration: 240, ease: 'Back.easeOut' });
        if (!isCalm()) this.tweens.add({ targets: this.pump, scaleY: { from: 0.7, to: 1 }, duration: 160 });
    }
    pop() {
        this.tweens.killAll();
        this.burst(this.middle, this.balloon.y - 70 * this.balloon.scale, 70);
        this.balloon.setVisible(false);
        this.string.setVisible(false);
        this.words.setText('POP!').setFontSize(44).setColor('#ef6a6a').setAlpha(1);
        if (!isCalm()) this.cameras.main.shake(180, 0.008);
    }
    // Cashed out: the balloon is let go
    fly(multiplier: number) {
        this.blow(multiplier);
        this.string.setVisible(false);
        this.words.setColor('#8ff0bd');
        if (!isCalm()) this.tweens.add({ targets: this.balloon, y: -40, delay: 500, duration: 1400, ease: 'Sine.easeIn' });
    }
};

export function Balloon() {
    const { user, toast } = useClub();
    const [chip, setChip] = useChip('bm', 100);
    const game = useStepGame<object>('balloon', 0, chip);
    const { round, playing, busy, steps } = game;
    const over = !!round && !round.open; // the last balloon is still shown
    const director = useDirector<BalloonScene>();
    const [make] = useState(() => balloonScene(director));
    const [holding, setHolding] = useState(false);
    const timer = useRef<ReturnType<typeof setInterval>>(undefined);
    const now = useRef(game);
    now.current = game;

    const release = () => {
        clearInterval(timer.current);
        setHolding(false);
    };
    function press() {
        release();
        if (over) return;
        if (playing) game.step(); else game.start(0);
        if (!user) return;
        setHolding(true);
        timer.current = setInterval(() => {
            // Never starts a new bet by itself
            if (now.current.playing) now.current.step();
            else if (!now.current.busy) release();
        }, 280);
    }
    useEffect(() => () => clearInterval(timer.current), []);
    useEffect(() => {
        void director.act(scene => (!round ? scene.reset() : round.lost ? scene.pop() : round.open ? scene.blow(round.multiplier) : scene.fly(round.multiplier)));
        if (!round || round.open) return;
        release();
        const next = setTimeout(() => now.current.choose(0), 2200);
        return () => clearTimeout(next);
    }, [round, director]);

    return (
        <GamePage id="balloon" side={<strong className="game-mult">{times(game.multiplier)}</strong>}>
            <div className="mines-board-container center">
                <div className="balloon-arena"><Stage make={make} director={director} /></div>
                <div className="step-actions">
                    {/* Not disabled while busy: that would end a press that is being held */}
                    <button className="btn-promo-action hold-button" disabled={over}
                        onPointerDown={e => {
                            if (e.button !== 0) return;
                            e.currentTarget.setPointerCapture(e.pointerId);
                            press();
                        }}
                        onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release} onContextMenu={e => e.preventDefault()}
                        onKeyDown={e => {
                            if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
                            e.preventDefault();
                            press();
                            release();
                        }}>
                        {!user ? 'LOG IN TO PLAY' : playing ? 'PUMP MORE!' : `PUMP BALLOON (${rupees(chip)})`}
                    </button>
                    <button className="btn-cashout-glow" disabled={!playing || steps === 0 || (busy && !holding)} onClick={game.cashOut}>{playing ? `CASH OUT ${rupees(game.prize)}` : 'CASH OUT'}</button>
                </div>
                <Chips value={game.amount} onChange={value => (playing ? value !== game.amount && toast('Pehle yeh round poora karein.', 'warning') : setChip(value))} />
                <StepFair name="balloon" />
                <p className="paytable-note">Button dabaye rakhne par hawa bharti rehti hai. Gubbara phatne se pehle cash out karein, warna bet jaati hai.</p>
            </div>
        </GamePage>
    );
}
