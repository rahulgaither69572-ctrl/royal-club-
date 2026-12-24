// The building site of Sky Builder: a crane drops floors on the tower, and the view moves up with it
import type * as PhaserTypes from 'phaser';
import type { Floor } from '@games/skyBuilderRules.js';
import { animate, confetti, fit, loadArt, paint, pause } from './sceneTools';
import { isCalm } from './Stage';
import type { Director, MakeScene } from './Stage';

export interface SkyScene {
    show(floors: Floor[]): void; // the tower as it is, with a new floor on the crane
    drop(floor: Floor): Promise<void>;
}
const HEIGHT = 470;
const W = 116, H = 96;
const GROUND = HEIGHT - 30 - H; // top of the ground floor
const ROPE = 60 + 52;           // from the point the crane turns around to the top of the floor it holds
const FLOORS = ['floor0', 'floor1', 'floor2', 'gold', 'gift', 'bonus', 'base'];
const artOf = (kind: Floor['kind'], storey: number) => (kind === 'floor' || kind === 'triple' || kind === 'fall' ? `floor${storey % 3}` : kind);

export const skyScene = (director: Director<SkyScene>): MakeScene => P => class extends P.Scene implements SkyScene {
    private world!: PhaserTypes.GameObjects.Container; // x = 0 is the middle of the tower
    private land!: PhaserTypes.GameObjects.Image;
    private crane!: PhaserTypes.GameObjects.Container;
    private held!: PhaserTypes.GameObjects.Image;
    private clouds: PhaserTypes.GameObjects.Image[] = [];
    private storeys: PhaserTypes.GameObjects.Image[] = [];
    private width = 0;
    private burst!: (x: number, y: number, amount?: number) => void;
    private dust!: (x: number, y: number, amount?: number) => void;

    async create() {
        const [land, ...arts] = await Promise.all([loadArt('sky-land', 800, 300), ...FLOORS.map(name => loadArt(`sky-${name}`, 120, 100))]);
        if (!this.sys.game) return; // the page was left meanwhile
        paint(this, 'land', 800, 300, g => g.drawImage(land, 0, 0, 800, 300));
        FLOORS.forEach((name, i) => paint(this, name, W, H, g => g.drawImage(arts[i], 0, 0, W, H)));
        paint(this, 'cloud', 120, 50, g => {
            g.fillStyle = 'rgba(255, 255, 255, 0.75)';
            for (const [x, y, r] of [[30, 34, 15], [52, 24, 20], [78, 28, 17], [95, 36, 12]]) {
                g.beginPath();
                g.arc(x, y, r, 0, Math.PI * 2);
                g.fill();
            }
        });
        this.clouds = [0, 1, 2, 3].map(i => this.add.image(0, 0, 'cloud').setDisplaySize(120 - i * 18, 50 - i * 7));
        this.land = this.add.image(0, HEIGHT, 'land').setOrigin(0.5, 1);
        this.world = this.add.container(0, 0, [this.land, this.add.image(0, GROUND, 'base').setOrigin(0.5, 0).setDisplaySize(W, H)]);
        const rope = this.add.graphics().lineStyle(3, 0x4a3520).lineBetween(0, 0, 0, ROPE - 26).lineBetween(0, ROPE - 26, -W / 2 + 4, ROPE).lineBetween(0, ROPE - 26, W / 2 - 4, ROPE);
        this.held = this.add.image(0, ROPE, 'floor0').setOrigin(0.5, 0).setDisplaySize(W, H);
        this.crane = this.add.container(0, -60, [rope, this.held]);
        this.burst = confetti(this, [0xffe04d, 0xffd566, 0xfff6cf]);
        this.dust = (x, y, amount = 12) => { if (!isCalm()) puffs.explode(amount, x, y); };
        const puffs = this.add.particles(0, 0, 'bit', { emitting: false, lifespan: 500, speedX: { min: -120, max: 120 }, speedY: { min: -50, max: 10 }, scale: { start: 0.6, end: 0.1 }, alpha: { start: 0.7, end: 0 }, tint: 0xefe3c8 });
        const place = () => {
            this.width = fit(this, null, HEIGHT);
            this.world.setX(this.width / 2);
            this.crane.setX(this.width / 2);
            this.land.setScale(this.land.scaleY).setDisplaySize(Math.max(800, this.width), 300 * Math.max(1, this.width / 800));
        };
        place();
        this.scale.on('resize', place);
        director.ready(this);
    }

    update(time: number) {
        if (!this.crane) return;
        const calm = isCalm();
        this.crane.setRotation(calm ? 0 : Math.sin(time / 950) * 0.12);
        const range = this.width + 160;
        // Far away, so they pass more slowly than the tower
        this.clouds.forEach((cloud, i) => cloud.setPosition((i * 0.31 * range + (calm ? 0 : time * (0.006 + i * 0.002))) % range - 80, (60 + i * 83 + this.world.y * (0.25 - i * 0.04)) % (HEIGHT + 60) - 30));
    }

    private top() { return GROUND - this.storeys.length * H; }
    private view() { return Math.max(0, this.storeys.length - 1) * H; } // keeps the top of the tower in sight
    private add3(floor: Floor) {
        for (let i = 0; i < (floor.kind === 'triple' ? 3 : 1); i++) {
            const storey = this.add.image(0, this.top() - H, artOf(floor.kind, this.storeys.length)).setOrigin(0.5, 0).setDisplaySize(W, H);
            this.world.add(storey);
            this.storeys.push(storey);
        }
    }

    show(floors: Floor[]) {
        this.tweens.killAll();
        this.storeys.forEach(s => s.destroy());
        this.storeys = [];
        floors.filter(f => f.kind !== 'fall').forEach(f => this.add3(f));
        this.world.setY(this.view());
        this.held.setVisible(true).setTexture(artOf('floor', this.storeys.length)).setDisplaySize(W, H);
    }

    async drop(floor: Floor) {
        const turn = this.crane.rotation;
        const pieces = Array.from({ length: floor.kind === 'triple' ? 3 : 1 }, (_, i) => this.add.image(0, -i * H, artOf(floor.kind, this.storeys.length + i)).setOrigin(0.5, 0.5).setDisplaySize(W, H));
        const reach = ROPE + H / 2;
        const block = this.add.container(-Math.sin(turn) * reach, -60 + Math.cos(turn) * reach - this.world.y, pieces).setRotation(turn);
        this.world.add(block);
        this.held.setVisible(false);
        const y = this.top() - H / 2;

        if (floor.kind === 'fall') {
            const side = Math.random() < 0.5 ? -1 : 1;
            await animate(this, { targets: block, x: side * W * 0.55, y, rotation: side * 0.12, duration: 420, ease: 'Quad.easeIn' });
            this.dust(this.width / 2 + side * W * 0.4, this.world.y + y + H / 2, 26);
            if (!isCalm()) this.cameras.main.shake(260, 0.008);
            const last = this.storeys.slice(-3);
            await Promise.all([
                animate(this, { targets: block, x: side * W * 1.9, y: y + 460, rotation: side * 2.8, duration: 700, ease: 'Quad.easeIn' }),
                ...last.map((storey, i) => animate(this, { targets: storey, x: -side * (120 + i * 60), y: storey.y + 460, rotation: -side * (1.2 + i * 0.5), duration: 750, delay: 60 * (last.length - i), ease: 'Quad.easeIn' }))
            ]);
            [block, ...last].forEach(o => o.setVisible(false));
            return;
        }
        await animate(this, { targets: block, x: 0, y, rotation: 0, duration: 420, ease: 'Quad.easeIn' });
        block.destroy();
        this.add3(floor);
        this.dust(this.width / 2, this.world.y + y + H / 2, 14);
        if (floor.kind !== 'floor') this.burst(this.width / 2, this.world.y + y, 34);
        const newest = this.storeys.at(-1)!;
        const scale = newest.scaleY;
        void animate(this, { targets: newest, scaleY: { from: scale * 0.9, to: scale }, y: { from: newest.y + H * 0.1, to: newest.y }, duration: 180 });
        this.tweens.add({ targets: this.world, y: this.view(), duration: isCalm() ? 1 : 350, ease: 'Cubic.easeOut' });
        this.held.setTexture(artOf('floor', this.storeys.length)).setDisplaySize(W, H).setVisible(true);
        await pause(this, 60);
    }
};
