'use client';
// What the tables with seats share: 3 Patti and Rummy
import type { ReactNode } from 'react';
import { useClub } from '@/lib/club';
import type { RoomState, RoomView } from '@/lib/room';
import { useSeconds } from '@/lib/useRoom';

export interface Seat { seat: number; name: string; you: boolean; offline: boolean; inHand: boolean; turn?: boolean }
export interface TableState<P extends Seat> extends RoomState { boot: number; handId: string | null; message: string; players: P[] }

export const myself = <P extends Seat>(table: TableState<P>) => table.players.find(p => p.you)!;

// The other players, starting from the seat after yours
export function others<P extends Seat>(table: TableState<P>) {
    const mine = myself(table).seat;
    const from = (p: P) => (p.seat - mine + 10) % 10;
    return table.players.filter(p => !p.you).sort((a, b) => from(a) - from(b));
}

// The status line, including the countdown. text says what to show while a hand is played or no seat is taken
export function useStatus<P extends Seat>({ table: t, notice, deadline }: RoomView<TableState<P>>, text: (seconds: number) => string) {
    const { user, ready } = useClub();
    const seconds = useSeconds(deadline);
    if (notice) return notice;
    if (!ready) return '';
    if (!user) return 'Real players ke saath khelne ke liye login karein.';
    if (t?.phase === 'waiting') return 'Doosre player ka intezaar hai...';
    if (t?.phase === 'starting') return `Hand ${seconds}s mein shuru hoga.`;
    if (t?.phase === 'show') return `${t.message} Agla hand ${seconds}s mein.`;
    return text(seconds);
}

export const TableButton = ({ look, onClick, disabled, children }: { look: 'chaal' | 'show' | 'see' | 'pack' | 'show btn-ready'; onClick(): void; disabled: boolean; children: ReactNode }) => (
    <button className={`btn-tp-action btn-tp-${look}`} onClick={onClick} disabled={disabled}>{children}</button>
);
