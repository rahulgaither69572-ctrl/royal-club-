'use client';
// A picture drawn by Phaser. It only shows what the game's component knows: buttons and texts stay in React
import { useEffect, useRef, useState } from 'react';
import type * as PhaserTypes from 'phaser';

export type PhaserLib = typeof PhaserTypes;
export type MakeScene = (P: PhaserLib) => new () => PhaserTypes.Scene;

export const density = () => Math.min(2, window.devicePixelRatio || 1);
export const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// The size of a scene in CSS pixels, whatever the density of the display is
export const sizeOf = (scene: PhaserTypes.Scene) => ({ w: scene.scale.width / density(), h: scene.scale.height / density() });

// Lets a component tell its scene what to play. A game must go on without its picture, so nothing here can fail or wait forever
export class Director<S> {
    now: S | null = null; // the scene, once it is on screen
    private opened!: (scene: S | null) => void;
    private scene = new Promise<S | null>(resolve => { this.opened = resolve; });
    private gaveUp = false;

    ready(scene: S | null) {
        this.now = scene;
        this.opened(scene);
    }
    async act(work: (scene: S) => unknown) {
        const scene = this.now ?? (this.gaveUp ? null : await Promise.race([this.scene, new Promise<null>(resolve => setTimeout(resolve, 8000, null))]));
        if (!scene) {
            this.gaveUp = true;
            return;
        }
        try {
            await Promise.race([work(scene), new Promise(resolve => setTimeout(resolve, 12000))]);
        } catch (err) { console.warn('The picture stopped; the game goes on.', err); }
    }
}
export function useDirector<S>() {
    return useState(() => new Director<S>())[0];
}

// make: decided once, when the stage appears
export function Stage<S>({ make, director }: { make: MakeScene; director?: Director<S> }) {
    const box = useRef<HTMLDivElement>(null);
    const first = useRef({ make, director });
    useEffect(() => {
        const parent = box.current!;
        let gone = false;
        let game: PhaserTypes.Game | undefined;
        const size = () => ({ width: Math.max(1, Math.round(parent.clientWidth * density())), height: Math.max(1, Math.round(parent.clientHeight * density())) });
        const watcher = new ResizeObserver(() => {
            const { width, height } = size();
            if (game?.isBooted && (game.scale.width !== width || game.scale.height !== height)) game.scale.resize(width, height);
        });
        void (async () => {
            // Only here, so that pages without a stage do not load Phaser
            const fonts = ['12px Archivo', '800 12px Archivo'].map(font => document.fonts.load(font).catch(() => []));
            const [P] = await Promise.all([import('phaser'), ...fonts]);
            if (gone) return;
            game = new P.Game({
                type: P.AUTO, parent, transparent: true, banner: false, autoFocus: false, input: false, disableContextMenu: false,
                audio: { noAudio: true }, scale: { mode: P.Scale.NONE, zoom: 1 / density(), ...size() }, scene: first.current.make(P as unknown as PhaserLib)
            });
            watcher.observe(parent);
        })().catch(err => {
            console.warn('The picture could not start; the game works without it.', err);
            first.current.director?.ready(null);
        });
        return () => {
            gone = true;
            watcher.disconnect();
            game?.destroy(true);
        };
    }, []);
    return <div className="stage" ref={box} aria-hidden="true" />;
}
