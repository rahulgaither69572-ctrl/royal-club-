'use client';
// Dragon vs Tiger. Everyone plays the same round, run by the server (server/sideBets.js)
import { useEffect, useRef, useState } from 'react';
import { DRAGON_TIGER } from '@games/dragonTigerRules.js';
import type { Cards, Side } from '@games/dragonTigerRules.js';
import { rupees } from '@/lib/api';
import { play, saveBet } from '@/lib/browser';
import { useClub } from '@/lib/club';
import type { RoomState } from '@/lib/room';
import { useRoom, useSeconds } from '@/lib/useRoom';
import { Chips, GamePage, useChip } from './GamePage';
import { FairRounds } from './Lottery';
import type { Round } from './Lottery';
import { BigCard, cardText } from './numberedCards';

type Stakes = Partial<Record<Side, number>>;
interface State extends RoomState {
    round: number; commit: string; history: Round<Cards>[]; historyBase: string; result: Cards | null; totals: Stakes;
    mine: { stakes: Stakes; amount: number; payout: number } | null;
}
const BOXES: [side: Side, name: string, odds: string][] = [['dragon', 'DRAGON', '1 : 1 (2x)'], ['tie', 'TIE', '1 : 8 (9x)'], ['tiger', 'TIGER', '1 : 1 (2x)']];
const WINS: Record<Side, string> = { dragon: 'Dragon jeeta', tiger: 'Tiger jeeta', tie: 'Tie' };
const BADGES: Record<Side, string> = { dragon: 'D', tiger: 'T', tie: 'TIE' };

const Betting = ({ deadline }: { deadline: number }) => <>Bet: {useSeconds(deadline)}s</>;

export function DragonTiger() {
    const { user, ready, toast, open: openDialog, addWallet } = useClub();
    const [chip, setChip] = useChip('dt', 50);
    const [open, setOpen] = useState(0); // cards turned over: 0, 1 or 2
    const [flying, setFlying] = useState<{ id: number; side: Side; amount: number }[]>([]);
    const [showFair, setShowFair] = useState(false);
    const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
    const held = useRef({ playerId: '', prize: 0 }); // already in the balance, but shown when the cards are open
    const chipId = useRef(0);

    const stopReveal = () => {
        timers.current.forEach(clearTimeout);
        timers.current = [];
        const { playerId, prize } = held.current;
        held.current = { playerId: '', prize: 0 };
        if (prize) addWallet(playerId, prize);
    };
    useEffect(() => () => timers.current.forEach(clearTimeout), []);

    function reveal({ mine, result }: State) {
        if (mine && user) {
            saveBet(user.playerId, 'Dragon vs Tiger', mine.amount, mine.payout / mine.amount, mine.payout);
            held.current = { playerId: user.playerId, prize: mine.payout };
        }
        const turn = (count: number, ms: number) => timers.current.push(setTimeout(() => {
            setOpen(count);
            play('cardFlip');
            if (count < 2) return;
            stopReveal();
            if (!mine) return;
            const won = !!mine.stakes[DRAGON_TIGER.winner(result!)];
            play(won ? 'win' : 'lose');
            toast(won ? `Aapko ${rupees(mine.payout)} mile!` : mine.payout > 0 ? `Tie. Aadhi bet wapas: ${rupees(mine.payout)}` : 'Is baar nahi.', won ? 'success' : 'info');
        }, ms));
        turn(1, 550);
        turn(2, 1300);
    }

    const { table: t, notice, deadline, waiting, send } = useRoom<State>(DRAGON_TIGER.GAME, false, {
        state(before, now) {
            if (now.phase !== 'result') {
                stopReveal();
                setOpen(0);
            } else if (!before) setOpen(2); // came in after the cards were opened
            else if (before.phase !== 'result') reveal(now);
            if (before?.round !== now.round || !now.mine) return;
            // Shows the chip that was just added
            for (const side of DRAGON_TIGER.SIDES) {
                const amount = (now.mine.stakes[side] ?? 0) - (before.mine?.stakes[side] ?? 0);
                if (amount <= 0) continue;
                const id = ++chipId.current;
                setFlying(list => [...list, { id, side, amount }]);
                setTimeout(() => setFlying(list => list.filter(f => f.id !== id)), 1200);
            }
        },
        heldBack: () => held.current.prize,
        left() { /* there are no seats */ },
        leaving(last) { if (last.mine && last.phase === 'betting') toast('Aap bahar aaye, isliye bet wapas ho rahi hai.'); }
    });

    const bet = (side: Side) => {
        if (!user) return openDialog('login');
        if (!t) return;
        if (t.phase !== 'betting') return toast('Is round ki bets band hain. Agle round ka intezaar karein.', 'warning');
        play('chip');
        send({ type: 'bet', side, amount: chip });
    };
    const result = t?.result ?? null;
    const winner = result && open === 2 ? DRAGON_TIGER.winner(result) : null;
    const hint = notice || (!ready ? '' : !user ? 'Khelne ke liye login karein' : !t ? 'Jud rahe hain...'
        : t.phase === 'betting' ? <Betting deadline={deadline} /> : winner ? WINS[winner] : 'Cards khul rahe hain');
    const fighter = (side: 'dragon' | 'tiger', at: number, back: string) => (
        <div className="dt-fighter-side">
            <span className={`dt-fighter-title title-${side}`}>{side.toUpperCase()}</span>
            <BigCard card={result && open >= at ? result[side] : null} back={back} flip />
        </div>
    );
    return (
        <GamePage id="dragon-tiger" side={<span className="game-round-timer" role="status">{hint}</span>}>
            <div className="dt-table-container">
                <div className="dt-versus-display">
                    {fighter('dragon', 1, '🐉')}
                    <div className="dt-vs-icon">VS</div>
                    {fighter('tiger', 2, '🐅')}
                </div>
                <div className="dt-bet-areas-grid">
                    {BOXES.map(([side, name, odds]) => (
                        <button key={side} className={`dt-bet-box dt-bet-${side} ${winner === side ? 'winner-glow' : ''}`} onClick={() => bet(side)}>
                            <span className="bet-label">{name}</span>
                            <span className="bet-odds">{odds}</span>
                            <span className="bet-amounts-info">
                                <span>Total: {rupees(t?.totals[side] ?? 0)}</span>
                                <span className="my-bet-amt">My: {rupees(t?.mine?.stakes[side] ?? 0)}</span>
                            </span>
                            {flying.filter(f => f.side === side).map(f => <span key={f.id} className="floating-chip">{rupees(f.amount)}</span>)}
                        </button>
                    ))}
                </div>
                <Chips value={chip} onChange={setChip} />
                <div className="dt-clear"><button className="btn-secondary" disabled={waiting || !t?.mine || t.phase !== 'betting'} onClick={() => send({ type: 'clear' })}>Bets hatayein</button></div>
                <div className="history-bar">
                    <span className="history-label">Road:</span>
                    <div className="history-badges-wrap">
                        {/* The newest result stays off the road until its cards are open */}
                        {t?.history.slice(result && open < 2 ? 1 : 0).slice(0, 12).reverse().map(r => {
                            const side = DRAGON_TIGER.winner(r.result);
                            return <span key={r.round} className={`hist-badge badge-${side}`}>{BADGES[side]}</span>;
                        })}
                    </div>
                </div>
                <button className="btn-guest-link limbo-fair-link" onClick={() => (t ? setShowFair(true) : toast('Pehle login karke round se judein.'))}>Provably fair: rounds jaanchein</button>
            </div>
            {showFair && t && <FairRounds<Cards> title="Dragon vs Tiger" text={r => `${cardText(r.dragon)} – ${cardText(r.tiger)}`} rules={DRAGON_TIGER} table={t} onClose={() => setShowFair(false)} />}
        </GamePage>
    );
}
