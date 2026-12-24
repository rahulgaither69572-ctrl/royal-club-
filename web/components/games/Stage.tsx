'use client';
// A picture drawn by Phaser. It only shows what the game's component knows: buttons and texts stay in React
import { useEffect, useRef } from 'react';
import type * as PhaserTypes from 'phaser';

export type PhaserLib = typeof PhaserTypes;
export type MakeScene = (P: PhaserLib) => new () => PhaserTypes.Scene;

// Scenes work in CSS pixels, whatever the density of the display is
export const sizeOf = (scene: PhaserTypes.Scene) => ({ w: scene.scale.width / density(), h: scene.scale.height / density() });
export const density = () => Math.min(2, window.devicePixelRatio || 1);
export const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// make: decided once, when the stage appears
export function Stage({ make }: { make: MakeScene }) {
    const box = useRef<HTMLDivElement>(null);
    const first = useRef(make);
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
            const [P] = await Promise.all([import('phaser'), document.fonts.load('12px Archivo').catch(() => [])]);
            if (gone) return;
            game = new P.Game({
                type: P.AUTO, parent, transparent: true, banner: false, autoFocus: false, input: false, disableContextMenu: false,
                audio: { noAudio: true }, scale: { mode: P.Scale.NONE, zoom: 1 / density(), ...size() }, scene: first.current(P as unknown as PhaserLib)
            });
            watcher.observe(parent);
        })().catch(err => console.warn('The picture could not start; the game works without it.', err));
        return () => {
            gone = true;
            watcher.disconnect();
            game?.destroy(true);
        };
    }, []);
    return <div className="stage" ref={box} aria-hidden="true" />;
}
