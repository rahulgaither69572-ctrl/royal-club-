'use client';
// Crash and Aviator. The server runs the rounds (server/crash.js); this file sends bets and shows the state
import { useEffect, useRef, useState } from 'react';
import { AVIATOR, CRASH } from '@games/crashRules.js';
import type { CrashRules } from '@games/crashRules.js';
import { rupees } from '@/lib/api';
import { play, saveBet } from '@/lib/browser';
import { useClub } from '@/lib/club';
import type { RoomState } from '@/lib/room';
import { useRoom, useSeconds } from '@/lib/useRoom';
import { curveScene } from './curveScene';
import type { Flight } from './curveScene';
import { GamePage } from './GamePage';
import { FairRounds } from './Lottery';
import type { Round } from './Lottery';
import { Stage } from './Stage';

interface Bet { amount: number; auto: number | null; cashed: number | null; payout: number }
interface State extends RoomState {
    round: number; chain: string | number; commit: string; history: Round<number>[]; historyBase: string;
    phase: 'betting' | 'closing' | 'running' | 'crashed'; crash: number | null; elapsed: number;
    betCount: number; bets: { name: string; you: boolean; amount: number; cashed: number | null; payout: number }[]; mine: (Bet | null)[];
}
interface Panel { amount: string; auto: string; repeat: boolean; queued: boolean; busy: boolean }
const EMPTY: Panel = { amount: '100', auto: '', repeat: false, queued: false, busy: false };
const SLOTS = [0, 1];
const x = (multiplier: number) => `${(multiplier / 100).toFixed(2)}x`;
const isOpen = (bet: Bet | null) => !!bet && !bet.cashed;

// The values that will really be used
const read = (rules: CrashRules, panel: Panel) => {
    const auto = Math.round(parseFloat(panel.auto) * 100);
    return {
        amount: Math.min(rules.MAX_BET, Math.max(rules.MIN_BET, Math.round(Number(panel.amount)) || rules.MIN_BET)),
        auto: auto ? Math.min(rules.MAX, Math.max(rules.MIN_AUTO, auto)) : null
    };
};

// A text that changes with every frame, without drawing the page again
function Live({ text }: { text(): string }) {
    const el = useRef<HTMLSpanElement>(null);
    const latest = useRef(text);
    latest.current = text;
    useEffect(() => {
        let frame = 0;
        const draw = () => {
            const now = latest.current();
            if (el.current!.textContent !== now) el.current!.textContent = now;
            frame = requestAnimationFrame(draw);
        };
        draw();
        return () => cancelAnimationFrame(frame);
    }, []);
    return <span ref={el} />;
}

function Status({ phase, deadline, over }: { phase: State['phase']; deadline: number; over: string }) {
    const seconds = useSeconds(deadline);
    if (phase === 'betting') return <>Bet lagayein: round {seconds}s mein shuru hoga</>;
    if (phase === 'closing') return <>Shuru ho raha hai...</>;
    return phase === 'crashed' ? <>{over} Agla round {seconds}s mein</> : null;
}

function RisingGame({ id, title, rules, rtp, over, tip }: { id: string; title: string; rules: CrashRules; rtp: string; over: string; tip: 'spark' | 'plane' }) {
    const { user, ready, toast, open } = useClub();
    const [panels, setPanels] = useState([EMPTY, EMPTY]);
    const [showFair, setShowFair] = useState(false);
    const latest = useRef(panels);
    latest.current = panels;
    const startedAt = useRef(0); // on this browser's clock
    const lastRound = useRef('');
    const recorded = useRef(new Set<string>()); // bets already in "My bets"
    const chain = useRef<string | number>('');

    const change = (slot: number, values: Partial<Panel>) => {
        latest.current = latest.current.map((p, i) => (i === slot ? { ...p, ...values } : p));
        setPanels(latest.current);
    };
    // Shows the values that will really be used
    const fix = (slot: number, factor = 1) => {
        const now = read(rules, latest.current[slot]);
        const { amount } = read(rules, { ...EMPTY, amount: String(now.amount * factor) });
        change(slot, { amount: String(amount), auto: now.auto ? (now.auto / 100).toFixed(2) : '' });
    };
    const record = (round: number, slot: number, bet: Pick<Bet, 'amount' | 'payout'>) => {
        const key = `${chain.current}:${round}:${slot}`;
        if (!user || recorded.current.has(key)) return;
        recorded.current.add(key);
        saveBet(user.playerId, title, bet.amount, bet.payout / bet.amount, bet.payout);
    };

    const { table: t, connected, notice, deadline, sendNow } = useRoom<State>(rules.GAME, false, {
        state(before, now) {
            chain.current = now.chain;
            SLOTS.forEach(slot => change(slot, { busy: false }));
            if (now.phase === 'running') startedAt.current = performance.now() - now.elapsed;
            const sameRound = before?.round === now.round && before.chain === now.chain;
            now.mine.forEach((bet, slot) => {
                if (!bet) return;
                if (bet.cashed && !(sameRound && before.mine[slot]?.cashed)) {
                    play('win');
                    toast(`${x(bet.cashed)} par cash out: ${rupees(bet.payout)}`, 'success');
                }
                if (bet.cashed || now.phase === 'crashed') record(now.round, slot, bet);
            });
            if (now.phase === 'crashed' && !(sameRound && before.phase === 'crashed') && now.mine.some(isOpen)) play('lose');

            // A new round takes the bets that were waiting for it
            const key = `${now.chain}:${now.round}`;
            if (now.phase !== 'betting' || lastRound.current === key) return;
            lastRound.current = key;
            for (const slot of SLOTS) {
                const { queued, repeat } = latest.current[slot];
                if (!now.mine[slot] && (queued || repeat)) bet(slot);
                change(slot, { queued: false });
            }
        },
        refused() { SLOTS.forEach(slot => change(slot, { busy: false, repeat: false })); }, // the same bet is not tried again
        left() { /* there are no seats */ },
        leaving(last) {
            if (last.phase !== 'crashed' && last.mine.some(isOpen)) toast(`Aap ${title} se bahar aaye, isliye bet ${last.phase === 'running' ? 'cash out' : 'cancel'} ho rahi hai.`);
        },
        settled: bets => bets.forEach(b => record(b.round, b.slot, b))
    });

    // Both panels may send at the same time, so each one waits only for itself
    const sendFor = (slot: number, message: object) => {
        change(slot, { busy: true });
        sendNow({ ...message, slot });
    };
    function bet(slot: number) {
        fix(slot);
        sendFor(slot, { type: 'bet', ...read(rules, latest.current[slot]) });
    }
    function press(slot: number) {
        if (!user) return open('login');
        if (!t || !connected || latest.current[slot].busy) return;
        const mine = t.mine[slot];
        if (t.phase === 'betting') {
            play('chip');
            if (mine) sendFor(slot, { type: 'cancel' });
            else bet(slot);
        } else if (t.phase === 'running' && isOpen(mine)) sendFor(slot, { type: 'cashout' });
        else {
            play('click');
            change(slot, { queued: !latest.current[slot].queued });
        }
    }

    // What the picture and the big number show right now
    const flight = useRef<() => Flight>(undefined);
    flight.current = () => {
        if (t?.phase === 'running') return { phase: 'running', ms: Math.max(0, performance.now() - startedAt.current) };
        return t?.phase === 'crashed' ? { phase: 'crashed', ms: rules.msUntil(t.crash!) } : { phase: 'waiting', ms: 0 };
    };
    const [make] = useState(() => curveScene(rules, tip, () => flight.current!()));
    const multiplier = () => (t?.phase === 'crashed' ? t.crash! : rules.multiplierAt(flight.current!().ms));

    function button(slot: number) {
        const { queued, busy } = panels[slot];
        const { amount } = read(rules, panels[slot]);
        const mine = t?.mine[slot] ?? null;
        const off = !!user && (!connected || !t || busy || (!!mine && t.phase === 'closing'));
        let text = <>Agle round mein bet {rupees(amount)}</>;
        let look = '';
        if (!user) text = <>Log in to play</>;
        else if (mine && isOpen(mine) && t!.phase === 'running') {
            text = <>Cash out <Live text={() => rupees(rules.payout(mine.amount, multiplier()))} /></>;
            look = 'cash';
        } else if (mine && (t!.phase === 'betting' || t!.phase === 'closing')) {
            text = <>{rupees(mine.amount)} lagi hai{t!.phase === 'betting' && ' · Cancel'}</>;
            look = 'quiet';
        } else if (t?.phase === 'betting') text = <>Bet {rupees(amount)}</>;
        else if (queued) {
            text = <>Agle round mein lagegi · Cancel</>;
            look = 'quiet';
        }
        return <button className={`btn-promo-action btn-block crash-action ${look}`} disabled={off} onClick={() => press(slot)}>{text}</button>;
    }
    const status = notice || (!ready ? '' : !user ? 'Real players ke saath khelne ke liye login karein.' : !t ? 'Round se jud rahe hain...' : <Status phase={t.phase} deadline={deadline} over={over} />);
    return (
        <GamePage id={id} side={<>RTP: <strong className="gold">{rtp}</strong></>}>
            <div className="mines-board-container crash-container">
                <div className="coin-flip-history crash-history">{t?.history.map(h => <span key={h.round} className={`aviator-badge ${h.result >= 200 ? 'badge-high' : 'badge-low'}`}>{x(h.result)}</span>)}</div>
                <div className="crash-graph">
                    <Stage make={make} />
                    <div className="crash-center">
                        <div className={`crash-multiplier ${t?.phase === 'crashed' ? 'crashed' : ''}`}><Live text={() => x(multiplier())} /></div>
                        <div className="crash-status" role="status">{status}</div>
                    </div>
                </div>
                <div className="crash-panels">
                    {SLOTS.map(slot => {
                        const panel = panels[slot];
                        const locked = !!t && t.phase !== 'crashed' && isOpen(t.mine[slot]); // a placed bet cannot be changed any more
                        const onEnter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') fix(slot); };
                        return (
                            <div key={slot} className="crash-panel">
                                <label className="field-label" htmlFor={`amount-${slot}`}>Bet {slot + 1}</label>
                                <div className="crash-amount-row">
                                    <button className="btn-secondary" aria-label={`Bet ${slot + 1} aadhi karein`} disabled={locked} onClick={() => { play('click'); fix(slot, 0.5); }}>½</button>
                                    <input type="number" id={`amount-${slot}`} className="field-input" min={rules.MIN_BET} max={rules.MAX_BET} step="10" inputMode="numeric" value={panel.amount} disabled={locked}
                                        onChange={e => change(slot, { amount: e.target.value })} onBlur={() => fix(slot)} onKeyDown={onEnter} />
                                    <button className="btn-secondary" aria-label={`Bet ${slot + 1} dugni karein`} disabled={locked} onClick={() => { play('click'); fix(slot, 2); }}>2x</button>
                                </div>
                                <label className="field-label" htmlFor={`auto-${slot}`}>Auto cash out (khaali = band)</label>
                                <input type="number" id={`auto-${slot}`} className="field-input" min="1.01" max={rules.MAX / 100} step="0.01" placeholder="2.00" inputMode="decimal" value={panel.auto} disabled={locked}
                                    onChange={e => change(slot, { auto: e.target.value })} onBlur={() => fix(slot)} onKeyDown={onEnter} />
                                <label className="crash-repeat"><input type="checkbox" checked={panel.repeat} onChange={e => change(slot, { repeat: e.target.checked })} /> Har round mein bet lagayein</label>
                                {button(slot)}
                            </div>
                        );
                    })}
                </div>
                <div className="crash-bets">
                    <h2>Is round ki bets{t && ` (${t.betCount})`}</h2>
                    <table className="record-table">
                        <thead><tr><th>Player</th><th>Bet</th><th>Cash out</th><th>Mila</th></tr></thead>
                        <tbody>{t?.bets.map((b, i) => {
                            const lost = t.phase === 'crashed' && !b.cashed;
                            return (
                                <tr key={i}><td>{b.you ? 'Aap' : b.name}</td><td>{rupees(b.amount)}</td>
                                    <td className={b.cashed ? 'payout-win' : lost ? 'payout-loss' : ''}>{b.cashed ? x(b.cashed) : lost ? 'Crash' : '–'}</td>
                                    <td>{b.cashed ? rupees(b.payout) : lost ? '₹0' : '–'}</td></tr>
                            );
                        })}</tbody>
                    </table>
                </div>
                <button className="btn-guest-link limbo-fair-link" onClick={() => (t ? setShowFair(true) : toast('Pehle login karke round se judein.'))}>Provably fair: rounds jaanchein</button>
            </div>
            {showFair && t && <FairRounds<number> title={title} text={x} rules={rules} table={t} onClose={() => setShowFair(false)} />}
        </GamePage>
    );
}

export const Crash = () => <RisingGame id="crash" title="Crash" rules={CRASH} rtp="99%" over="Crash!" tip="spark" />;
export const Aviator = () => <RisingGame id="aviator" title="Aviator" rules={AVIATOR} rtp="97%" over="Plane ud gaya!" tip="plane" />;
