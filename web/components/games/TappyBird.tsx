'use client';
// Tappy Bird: a free game. It depends on the player's hand and runs in the browser, so it never touches chips
import { useEffect, useRef, useState } from 'react';
import type * as PhaserTypes from 'phaser';
import { play } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { useBest } from '@/lib/useBest';
import { GamePage } from './GamePage';
import { confetti, fit, paint, text } from './sceneTools';
import { isCalm, Stage, useDirector } from './Stage';
import type { Director, MakeScene } from './Stage';

const [W, H] = [400, 320];
const [GRAVITY, JUMP, SPEED, HOLE, STEP] = [0.36, -6.2, 2.3, 46, 1000 / 60]; // per step; there are 60 a second
interface Gate { x: number; y: number; passed: boolean; top: PhaserTypes.GameObjects.Image; bottom: PhaserTypes.GameObjects.Image }
interface BirdScene { start(): void; flap(): void; say(words: string): void; cheer(): void }
interface Events { onPoint(points: number): void; onOver(points: number): void }

const birdScene = (director: Director<BirdScene>, events: Events): MakeScene => P => class extends P.Scene implements BirdScene {
    private bird!: PhaserTypes.GameObjects.Container;
    private wing!: PhaserTypes.GameObjects.Ellipse;
    private hills: { image: PhaserTypes.GameObjects.TileSprite; speed: number }[] = [];
    private gates: Gate[] = [];
    private words!: PhaserTypes.GameObjects.Text;
    private paper!: PhaserTypes.GameObjects.Graphics;
    private burst!: (x: number, y: number, amount?: number) => void;
    private state: 'idle' | 'ready' | 'flying' | 'over' = 'idle'; // ready: the bird hovers until the first flap
    private y = 150;
    private velocity = 0;
    private points = 0;
    private pending = 0;

    create() {
        fit(this, W, H);
        this.scale.on('resize', () => fit(this, W, H));
        paint(this, 'gate', 44, 320, g => {
            const side = g.createLinearGradient(0, 0, 44, 0);
            [['#2f7552', 0], ['#5cc08c', 0.3], ['#3f9468', 0.6], ['#265f43', 1]].forEach(([color, at]) => side.addColorStop(at as number, color as string));
            g.fillStyle = side;
            g.fillRect(4, 0, 36, 320);
            g.fillRect(0, 0, 44, 16);
            g.fillStyle = 'rgba(0, 0, 0, 0.25)';
            g.fillRect(4, 16, 36, 3);
        });
        const hill = (key: string, color: string, height: number, waves: number) => paint(this, key, W, 120, g => {
            g.fillStyle = color;
            g.beginPath();
            g.moveTo(0, 120);
            for (let x = 0; x <= W; x += 4) g.lineTo(x, 120 - height * (0.6 + 0.4 * Math.sin(x / W * Math.PI * 2 * waves)));
            g.lineTo(W, 120);
            g.fill();
        });
        hill('far', '#326a83', 100, 2);
        hill('near', '#3c7c74', 58, 3);
        this.add.graphics().fillGradientStyle(0x1f4a60, 0x1f4a60, 0x5b9cb0, 0x5b9cb0).fillRect(0, 0, W, H);
        this.add.graphics().fillStyle(0xf6e3a8, 0.9).fillCircle(330, 60, 22);
        this.hills = [['far', 0.25], ['near', 0.6]].map(([key, speed]) => {
            const image = this.add.tileSprite(0, H - 120, W, 120, key as string).setOrigin(0, 0);
            const scale = 120 / this.textures.get(key as string).getSourceImage().height;
            return { image: image.setTileScale(scale), speed: speed as number };
        });
        this.wing = this.add.ellipse(-5, -2, 14, 9, 0xc8953a);
        const beak = this.add.triangle(0, 0, 10, -3, 21, 2, 10, 6, 0xe2693f).setOrigin(0, 0);
        this.bird = this.add.container(90, this.y, [beak, this.add.ellipse(0, 0, 28, 22, 0xe9bd55), this.add.ellipse(1, 5, 18, 10, 0xf6dc94), this.wing, this.add.circle(6, -4, 4, 0xffffff), this.add.circle(7.5, -4, 1.8, 0x1c1f22)]).setDepth(5);
        this.paper = this.add.graphics().setDepth(10);
        this.words = text(this, W / 2, 54, '', 17, '#f2f0ea', '700').setDepth(11);
        this.burst = confetti(this);
        this.gate(290, 150);
        this.say('Shuru karein, phir udaan bharein');
        director.ready(this);
    }
    private gate(x: number, y: number) {
        const top = this.add.image(x, y - HOLE, 'gate').setOrigin(0, 0).setDisplaySize(44, 320).setFlipY(true).setY(y - HOLE - 320);
        const bottom = this.add.image(x, y + HOLE, 'gate').setOrigin(0, 0).setDisplaySize(44, 320);
        this.gates.push({ x, y, passed: false, top, bottom });
    }
    say(words: string) {
        this.words.setText(words);
        this.paper.clear();
        if (words) this.paper.fillStyle(0x101316, 0.85).fillRoundedRect(W / 2 - this.words.width / 2 - 16, 34, this.words.width + 32, 40, 8);
    }
    start() {
        this.gates.forEach(g => { g.top.destroy(); g.bottom.destroy(); });
        this.gates = [];
        this.gate(320, 130);
        this.gate(520, 175);
        this.y = 150;
        this.velocity = this.points = this.pending = 0;
        this.state = 'ready';
        this.say('Udne ke liye dabayein');
        this.show(0);
    }
    flap() {
        if (this.state === 'ready') {
            this.state = 'flying';
            this.say('');
        }
        if (this.state === 'flying') this.velocity = JUMP;
    }
    cheer() { this.burst(W / 2, 90, 60); }

    // Always 60 steps a second, whatever the display shows
    update(time: number, delta: number) {
        if (this.state === 'flying') {
            this.pending += Math.min(100, delta);
            while (this.state === 'flying' && this.pending >= STEP) {
                this.pending -= STEP;
                this.step();
            }
        } else if (this.state !== 'over' && !isCalm()) this.bird.setY(this.y + Math.sin(time / 300) * 4);
        if (this.state !== 'over') this.show(time);
    }
    private step() {
        this.velocity += GRAVITY;
        this.y += this.velocity;
        if (this.y < 14 || this.y > 306) return this.crash();
        for (const gate of this.gates) {
            gate.x -= SPEED;
            if (!gate.passed && gate.x + 40 < 78) {
                gate.passed = true;
                events.onPoint(++this.points);
            }
            if (gate.x < 102 && gate.x + 40 > 78 && (this.y - 11 < gate.y - HOLE || this.y + 11 > gate.y + HOLE)) return this.crash();
        }
        if (!isCalm()) this.hills.forEach(({ image, speed }) => { image.tilePositionX += speed / image.tileScaleX; });
        if (this.gates[0].x < -60) {
            const { top, bottom } = this.gates.shift()!;
            top.destroy();
            bottom.destroy();
            this.gate(this.gates.at(-1)!.x + 205, Math.floor(Math.random() * 140 + 90));
        }
    }
    private show(time: number) {
        this.gates.forEach(g => { g.top.setX(g.x - 2); g.bottom.setX(g.x - 2); });
        if (this.state === 'flying') this.bird.setY(this.y);
        this.bird.setRotation(Math.max(-0.4, Math.min(0.9, this.velocity * 0.07)));
        this.wing.setY(this.state === 'flying' && this.velocity < 0 ? 4 : -2 + (isCalm() ? 0 : Math.sin(time / 70) * 2));
    }
    private crash() {
        this.show(0);
        this.state = 'over';
        if (!isCalm()) {
            this.cameras.main.shake(200, 0.01);
            this.tweens.add({ targets: this.bird, y: H + 30, rotation: 2.4, duration: 650, ease: 'Quad.easeIn' });
        }
        events.onOver(this.points);
    }
};

export function TappyBird() {
    const { toast } = useClub();
    const [playing, setPlaying] = useState(false);
    const [score, setScore] = useState(0);
    const [best, addBest] = useBest('tappy');
    const before = useRef(0); // the best when this flight began
    const director = useDirector<BirdScene>();
    const events = useRef<Events>(null!);
    events.current = {
        onPoint(points) {
            setScore(points);
            addBest(points);
            play('tick');
        },
        onOver(points) {
            const isBest = points > before.current;
            setPlaying(false);
            play(isBest ? 'win' : 'lose');
            director.now?.say(isBest ? `Naya best: ${points}!` : `Score: ${points}`);
            if (isBest) director.now?.cheer();
        }
    };
    const [make] = useState(() => birdScene(director, { onPoint: n => events.current.onPoint(n), onOver: n => events.current.onOver(n) }));

    function start() {
        if (!director.now) return toast('Game khul raha hai. Ek pal mein phir dabayein.');
        before.current = best;
        setScore(0);
        setPlaying(true);
        director.now.start();
    }
    const flap = () => {
        if (!playing) return;
        director.now?.flap();
        play('tick');
    };
    const fly = useRef(flap);
    fly.current = flap;
    useEffect(() => {
        if (!playing) return;
        const press = (e: KeyboardEvent) => {
            if (e.code !== 'Space') return;
            e.preventDefault();
            if (!e.repeat) fly.current();
        };
        document.addEventListener('keydown', press);
        return () => document.removeEventListener('keydown', press);
    }, [playing]);
    return (
        <GamePage id="tappy-bird" side={<span className="arcade-score">Score: {score} · Best: {best}</span>}>
            <div className="mines-board-container center">
                <div className="tappy-stage" onPointerDown={flap}><Stage make={make} director={director} /></div>
                <div className="step-actions">
                    {playing ? <button className="btn-cashout-glow" onPointerDown={flap}>Udaan</button> : <button className="btn-promo-action" onClick={start}>Shuru karein</button>}
                </div>
                <p className="paytable-note">Free game: na bet lagti hai, na chips milte hain. Har gate ka 1 point. Space bhi daba sakte hain.</p>
            </div>
        </GamePage>
    );
}
