'use client';
// What the four lotteries share. Everyone in a room plays the same round, run by the server (server/sideBets.js, prizes in games/lotteryRules.js)
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { LOTTERIES } from '@games/lotteryRules.js';
import { rupees } from '@/lib/api';
import { play, saveBet } from '@/lib/browser';
import { useClub } from '@/lib/club';
import type { RoomState } from '@/lib/room';
import { sha256 } from '@/lib/sha256';
import { useRoom, useSeconds } from '@/lib/useRoom';
import { Dialog } from '../Dialog';
import { Chips, useChip } from './GamePage';

export interface Round<R> { round: number; seed: string; result: R }
interface Mine { stakes: Record<string, number>; amount: number; payout: number }
interface State<R> extends RoomState { round: number; commit: string; history: Round<R>[]; historyBase: string; result: R | null; players: number; mine: Mine | null }

// What one lottery looks like
export interface Look<R> {
    title: string;
    text(result: R): string;
    sideText(side: string): string;
    sideClass(side: string): string;
    columns: string[];
    cells(result: R): ReactNode[];
    won?(result: R, payout: number): ReactNode; // a window of its own for the player's result, instead of a message
}
interface Parts<R> {
    bet(side: string): void;
    latest: R | null;
    fresh: number;    // the round that was drawn in front of the player, 0 before the first
    canSwitch: boolean; // nothing is open in this round
}

// The seed must hash to the seed of the round before, and give the result that was shown
interface FairRules { resultFromSeed(seed: string, sha256: (text: string) => string): unknown }
const isFair = (rules: FairRules, r: Round<unknown>, seedBefore: string) =>
    sha256(r.seed) === seedBefore && JSON.stringify(rules.resultFromSeed(r.seed, sha256)) === JSON.stringify(r.result);

export function FairRounds<R>({ title, text, rules, table: t, onClose }: { title: string; text(result: R): string; rules: FairRules; table: Pick<State<R>, 'commit' | 'history' | 'historyBase'>; onClose(): void }) {
    return (
        <Dialog label="Provably fair" className="wide" onClose={onClose}>
            <h2 className="modal-title">{title}: provably fair</h2>
            <p className="modal-text">Saare rounds ke seeds ek chain mein pehle se bane hain: har round ke seed ka SHA-256 pichhle round ka seed hota hai. Isliye koi bhi round shuru hone se pehle hi tay hota hai aur bets dekhkar badla nahi ja sakta. Aapka browser neeche ke rounds khud ginta hai.</p>
            <dl className="fair-list"><div><dt>Is round ke seed ka hash</dt><dd className="mono">{t.commit}</dd></div></dl>
            <table className="record-table">
                <thead><tr><th>Round</th><th>Result</th><th>Seed</th><th>Jaanch</th></tr></thead>
                <tbody>
                    {t.history.length === 0 && <tr><td colSpan={4}>Abhi koi round poora nahi hua.</td></tr>}
                    {t.history.map((r, i) => (
                        <tr key={r.round}><td>{r.round}</td><td>{text(r.result)}</td><td className="mono">{r.seed}</td>
                            <td>{isFair(rules, r, t.history[i + 1]?.seed ?? t.historyBase) ? <span className="payout-win">Sahi</span> : <span className="payout-loss">Galat</span>}</td></tr>
                    ))}
                </tbody>
            </table>
        </Dialog>
    );
}

function Countdown({ phase, deadline }: { phase?: string; deadline: number }) {
    const seconds = useSeconds(deadline);
    const ending = phase === 'betting' && seconds <= 5;
    useEffect(() => { if (ending && seconds > 0) play('tick'); }, [ending, seconds]);
    const two = (n: number) => String(n).padStart(2, '0');
    return <span className={ending ? 'ending' : ''}>{phase === 'betting' ? `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}` : phase ? 'Result' : '--:--'}</span>;
}

export function Lottery<R>({ room: name, chip: chipName, look, tabs, under, children }: {
    room: string; chip: string; look: Look<R>;
    tabs?(canSwitch: boolean): ReactNode;          // above everything
    under?(latest: R | null): ReactNode;           // under the period number
    children(parts: Parts<R>): ReactNode;          // the bets
}) {
    const { user, ready, toast, open } = useClub();
    const [chip, setChip] = useChip(chipName, 50);
    const [fresh, setFresh] = useState(0);
    const [showFair, setShowFair] = useState(false);
    const [window, setWindow] = useState<ReactNode>(null);
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    useEffect(() => () => clearTimeout(timer.current), []);

    const { table: t, notice, deadline, waiting, send } = useRoom<State<R>>(name, false, {
        state(before, now) {
            if (now.phase !== 'result' || !before || before.phase === 'result') return;
            setFresh(now.round);
            const { mine, result } = now;
            if (!mine || !result || !user) return;
            saveBet(user.playerId, look.title, mine.amount, mine.payout / mine.amount, mine.payout);
            play(mine.payout > 0 ? 'win' : 'lose');
            if (!look.won) return toast(`${look.text(result)}. ${mine.payout > 0 ? `Aapko ${rupees(mine.payout)} mile!` : 'Is baar nahi.'}`, mine.payout > 0 ? 'success' : 'info');
            setWindow(look.won(result, mine.payout));
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setWindow(null), 3200);
        },
        left() { /* there are no seats */ },
        leaving(last) { if (last.mine && last.phase === 'betting') toast('Aap bahar aaye, isliye bet wapas ho rahi hai.'); }
    });

    const bet = (side: string) => {
        if (!user) return open('login');
        if (!t) return;
        if (t.phase !== 'betting') return toast('Is round ki bets band hain. Agle round ka intezaar karein.', 'warning');
        play('chip');
        send({ type: 'bet', side, amount: chip });
    };
    const canSwitch = !waiting && !(t?.mine && t.phase !== 'result');
    const latest = t ? t.result ?? t.history[0]?.result ?? null : null;
    const stakes = Object.entries(t?.mine?.stakes ?? {});
    const hint = notice || (!ready ? '' : !user ? 'Khelne ke liye login karein.' : !t ? 'Round se jud rahe hain...'
        : t.phase === 'betting' ? `Is round mein aapki koi bet nahi hai. ${t.players} player khel rahe hain.` : 'Agle round mein bet lagayein.');
    return (
        <>
            {tabs?.(canSwitch)}
            <div className="color-game-header">
                <div className="period-info"><h2>Period</h2><span>{t?.round ?? '–'}</span>{under?.(latest)}</div>
                <div className="color-countdown"><h2>Count Down</h2><Countdown phase={t?.phase} deadline={deadline} /></div>
            </div>
            {children({ bet, latest, fresh, canSwitch })}
            <Chips value={chip} onChange={setChip} />
            <div className="mybets-list" aria-live="polite">
                {stakes.length === 0 && <div className="empty-bet-hint">{hint}</div>}
                {stakes.map(([side, amount]) => (
                    <div key={side} className="bet-chip-row"><span className={`bet-label-badge ${look.sideClass(side)}`}>{look.sideText(side)}</span><span className="bet-amt">{rupees(amount)}</span></div>
                ))}
                {stakes.length > 0 && t?.phase === 'betting' && <button className="btn-guest-link" onClick={() => send({ type: 'clear' })}>Bets hatayein</button>}
            </div>
            <div className="record-table-wrap">
                <h2>Pichhle results</h2>
                <table className="record-table">
                    <thead><tr><th>Period</th>{look.columns.map(c => <th key={c}>{c}</th>)}</tr></thead>
                    <tbody>{t?.history.slice(0, 10).map(r => <tr key={r.round}><td>{r.round}</td>{look.cells(r.result).map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
                </table>
                <button className="btn-guest-link limbo-fair-link" onClick={() => (t ? setShowFair(true) : toast('Pehle login karke round se judein.'))}>Provably fair: rounds jaanchein</button>
            </div>
            {showFair && t && <FairRounds title={look.title} text={look.text} rules={LOTTERIES.rooms[name]} table={t} onClose={() => setShowFair(false)} />}
            {window && <div className="app-modal-overlay active" onClick={() => setWindow(null)}><div className="modal-card center" role="status">{window}</div></div>}
        </>
    );
}

// Buttons with the prizes of games/lotteryRules.js
export const BetButton = ({ look, onClick, name, prize }: { look: string; onClick(): void; name: string; prize: string }) => (
    <button className={`btn-color-bet ${look}`} onClick={onClick}><span>{name}</span><small>{prize}</small></button>
);
export const NumberButtons = ({ onBet, colors, disabled }: { onBet(number: number): void; colors?: boolean; disabled?: boolean }) => (
    <div className="numbers-grid">
        {Array.from({ length: 10 }, (_, n) => <button key={n} className={`btn-number-bet ${colors ? `num-${n}` : ''}`} disabled={disabled} onClick={() => onBet(n)}>{n} (9x)</button>)}
    </div>
);
