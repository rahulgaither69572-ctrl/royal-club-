'use client';
// What every game page has: title, the way back, the chip bar, and staying out of closed games
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { rupees } from '@/lib/api';
import { play, rememberGame } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { GAMES } from '@/lib/games';
import { NOTICE } from '@/lib/leave';
import { Icon } from '../Icon';

export function GamePage({ id, side, children }: { id: string; side?: ReactNode; children: ReactNode }) {
    const allowed = useClub().canEnter(id);
    useEffect(() => rememberGame(id), [id]);
    useEffect(() => {
        if (allowed) return;
        sessionStorage.setItem(NOTICE, 'Yeh game abhi band hai.');
        location.replace('/');
    }, [allowed]);
    return (
        <div className="view-screen active-view">
            <div className="game-view-header">
                <a className="btn-back" href="/"><Icon name="back" />Lobby</a>
                <h1 className="game-view-title">{GAMES.find(g => g.id === id)!.title}</h1>
                <div>{side}</div>
            </div>
            {children}
        </div>
    );
}

// The chosen chip is kept until the tab is closed
export function useChip(name: string, first: number) {
    const [chip, setChip] = useState(first);
    useEffect(() => setChip(Number(sessionStorage.getItem(`rc_chip_${name}`)) || first), [name, first]);
    return [chip, (value: number) => {
        play('chip');
        sessionStorage.setItem(`rc_chip_${name}`, String(value));
        setChip(value);
    }] as const;
}

const VALUES = [10, 50, 100, 500, 1000, 5000];
export const Chips = ({ value, onChange, values = VALUES }: { value: number; onChange(value: number): void; values?: number[] }) => (
    <div className="chip-selector-bar">
        {values.map(v => <button key={v} className={`chip-btn ${v === value ? 'active' : ''}`} aria-pressed={v === value} onClick={() => onChange(v)}>{rupees(v)}</button>)}
    </div>
);
