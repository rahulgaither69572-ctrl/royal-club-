'use client';
// Rummy screen. The server deals, keeps the turns and judges hands (server/rummy.js); this file shows the table,
// arranges the player's own cards and gives hints
import { useMemo, useRef, useState } from 'react';
import { analyzeRummyHand } from '@games/rummyHand.js';
import type { HandInfo } from '@games/rummyHand.js';
import { rupees } from '@/lib/api';
import { play, saveBet } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { useRoom } from '@/lib/useRoom';
import { cardColor, MiniCard } from './cards';
import type { Card } from './cards';
import { Chips, GamePage, useChip } from './GamePage';
import { myself, others, TableButton, useStatus } from './seats';
import type { Seat, TableState } from './seats';

interface Player extends Seat { out: boolean; action: string; won: number; points: number; lost: number; cards: Card[] | null }
interface State extends TableState<Player> {
    joker: Card | null; open: Card | null; stock: number; cards: Card[]; leaveCost: number;
    options: { turn: number; picked: string | null; blocked: string | null } | null;
}
// How the player sees their own hand
interface Own {
    order: string[];                  // card ids
    groups: Record<string, number>;   // card id -> group after "Auto arrange"
    selected: string | null;
    confirming: 'declare' | 'drop' | 'leave' | null; // after the first press; the second one does it
}
const EMPTY: Own = { order: [], groups: {}, selected: null, confirming: null };

const SUITS = '♠♥♣♦';
const bySuit = (a: Card, b: Card) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || a.rank - b.rank;
const ids = (cards: Card[]) => cards.map(c => c.id);

// The discard that leaves the best 13 cards
function findBestFinish({ cards, joker, options }: State) {
    let best: { card: Card; info: HandInfo } | null = null;
    for (const card of cards) {
        if (card.id === options!.blocked) continue;
        const info = analyzeRummyHand(cards.filter(c => c !== card), joker!);
        if (!best || info.points < best.info.points || (info.isValid && !best.info.isValid)) best = { card, info };
    }
    return best;
}

function seatStatus(p: Player, { phase }: State) {
    if (!p.inHand) return phase === 'starting' || phase === 'waiting' ? 'READY' : 'NEXT HAND';
    if (p.won > 0) return `WON ${rupees(p.won)}`;
    if (p.out || phase === 'show') return `${p.out ? `${p.action} · ` : ''}−${rupees(p.lost)}`;
    return p.action || 'PLAYING';
}

// A player's cards after a declare, grouped the way they were counted
function Result({ p, joker }: { p: Player; joker: Card }) {
    const cards = p.cards!;
    const melds = analyzeRummyHand(cards, joker).melds.map(m => m.indexes.map(i => cards[i]));
    const loose = cards.filter(c => !melds.flat().includes(c)).sort(bySuit);
    return (
        <div className="rummy-result-row">
            <p>{p.you ? 'You' : p.name}: {p.won > 0 ? 'jeete' : `${p.points} points`}</p>
            {[...melds, loose].filter(g => g.length).map((g, i) => <div key={i} className="bot-meld">{g.map(c => <MiniCard key={c.id} card={c} />)}</div>)}
        </div>
    );
}

export function Rummy() {
    const { user, ready, toast, open } = useClub();
    const [stake, setStake] = useChip('rummy', 2);
    const [own, setOwn] = useState(EMPTY);
    const recorded = useRef<string | null>(null);

    // Adds the hand to the player's bets once its result is known. leaving: the hand counts as dropped
    const record = (t: State, leaving: boolean) => {
        const me = myself(t);
        if (!user || !me.inHand || recorded.current === t.handId) return;
        const running = t.phase === 'playing' && !me.out;
        if (running && !leaving) return;
        recorded.current = t.handId;
        saveBet(user.playerId, 'Rummy', running ? t.leaveCost : me.lost, 0, me.won);
    };
    const room = useRoom<State>('rummy', true, {
        state(before, now) {
            const newHand = !!now.handId && before?.handId !== now.handId;
            const has = new Set(ids(now.cards));
            // Keep the player's own order; a new card goes to the end
            setOwn(o => (newHand ? { ...EMPTY, order: ids([...now.cards].sort(bySuit)) } : {
                order: [...o.order.filter(id => has.has(id)), ...ids(now.cards).filter(id => !o.order.includes(id))],
                groups: o.groups, selected: o.selected && has.has(o.selected) ? o.selected : null, confirming: null
            }));
            if (newHand || (before && (before.stock !== now.stock || before.open?.id !== now.open?.id))) play('cardFlip');
            const me = myself(now);
            const wasIn = before?.phase === 'playing' && !myself(before).out;
            if (me.inHand && wasIn && (now.phase === 'show' || me.out)) {
                play(me.won > 0 ? 'win' : 'lose');
                if (me.won > 0) toast(`Aapne ${rupees(me.won)} jeete!`, 'success');
                else toast(`Aap ${me.points} points haare (${rupees(me.lost)}).`, 'warning');
            }
            record(now, false);
        },
        left: last => record(last, true),
        leaving(last) {
            record(last, true);
            const me = myself(last);
            if (me.inHand && !me.out && last.phase === 'playing') toast(`Aapne table chhod diya, isliye hand drop ho gaya (${rupees(last.leaveCost)}).`);
        }
    });

    const { table: t, connected, waiting, send } = room;
    const me = t && myself(t);
    const options = t?.options;
    const picked = !!options?.picked;
    const playing = !!t && !!me?.inHand && t.phase === 'playing' && !me.out;
    const finish = useMemo(() => (t?.options?.picked ? findBestFinish(t) : null), [t]);
    const info = useMemo(() => (playing ? finish?.info ?? analyzeRummyHand(t!.cards, t!.joker!) : null), [t, playing, finish]);
    const complete = finish?.info.isValid ? finish.card : null; // the card to finish with
    const cards = own.order.map(id => t?.cards.find(c => c.id === id)).filter(c => c !== undefined);
    const cost = rupees(t?.leaveCost ?? 0);
    const { confirming, selected } = own;

    const status = useStatus(room, secs => {
        if (!t || !me) return `Ek point ki keemat chunein aur table join karein. Har hand mein ${rupees(stake * 80)} hold hote hain, aur haare hue points kaat kar baaki wapas milte hain.`;
        if (confirming === 'declare') return `Yeh hand poora nahi hai. Galat declare par ${rupees(80 * t.boot)} katenge. Pakka ho to dobara dabayein. (${secs}s)`;
        if (confirming === 'drop') return `Drop karne par ${cost} katenge. Pakka ho to dobara dabayein. (${secs}s)`;
        if (confirming === 'leave') return `Table chhodne par hand drop hoga aur ${cost} katenge. Pakka ho to dobara dabayein.`;
        if (options && !picked) return `Aapki baari: open ya closed deck se card uthayein. ${secs}s`;
        if (options && complete) return `Aapka hand poora hai! ${complete.name}${complete.suit} se Declare karein. ${secs}s`;
        if (options) return `Aapki baari: ek card chunkar Discard karein. ${secs}s`;
        const current = t.players.find(p => p.turn);
        return [current && `${current.name} ki baari: ${secs}s`, !me.inHand ? 'Aap agle hand se khelenge.' : me.out && 'Aap is hand se bahar hain.'].filter(Boolean).join(' · ');
    });

    // ---------- Choices ----------
    const act = (action: string, extra?: object) => { if (options) send({ type: 'action', action, turn: options.turn, ...extra }); };
    const change = (part: Partial<Own>) => setOwn(o => ({ ...o, ...part }));
    // True on the second press; the first one only asks
    const confirm = (what: Own['confirming']) => {
        const sure = confirming === what;
        change({ confirming: sure ? null : what });
        return sure;
    };
    const putDown = (action: 'discard' | 'declare') => {
        const card = selected ?? (action === 'declare' ? complete?.id : null);
        if (!t || !card) return toast('Pehle apna ek card chunein.', 'warning');
        if (card === options?.blocked) return toast('Open se uthaya card usi baari mein nahi phenk sakte.', 'warning');
        if (action === 'declare' && !analyzeRummyHand(t.cards.filter(c => c.id !== card), t.joker!).isValid && !confirm('declare')) return;
        act(action, { card });
    };
    // Puts finished sequences and sets first, then the rest by suit
    const arrange = () => {
        if (!t) return;
        const sorted = [...t.cards].sort(bySuit);
        const keep = sorted.filter(c => c !== finish?.card); // with 14 cards, the 13 that are worth keeping
        const melds = analyzeRummyHand(keep, t.joker!).melds.map(m => m.indexes.map(i => keep[i].id));
        change({
            order: [...melds.flat(), ...ids(sorted).filter(id => !melds.flat().includes(id))],
            groups: Object.fromEntries(melds.flatMap((m, g) => m.map(id => [id, g + 1])))
        });
    };

    const disabled = waiting || (!!user && !connected);
    const canPick = !!options && !picked && !disabled;
    const flag = (ok: boolean, label: string) => <span className={`meld-flag ${ok ? 'ok' : ''}`}>{label}</span>;
    const shown = t?.phase === 'show' ? t.players.filter(p => p.inHand && p.cards) : [];
    return (
        <GamePage id="rummy">
            <div className="rummy-table-container">
                <div className="tp-opponents-row">
                    {t && others(t).map(p => (
                        <div key={`${p.seat}:${p.name}`} className={`tp-seat ${p.turn ? 'tp-turn' : ''}`}>
                            <div className="tp-player-tag">{p.name}{p.offline && ' (offline)'}</div>
                            <span className={`player-tag ${p.out ? 'packed' : ''}`}>{seatStatus(p, t)}</span>
                        </div>
                    ))}
                </div>
                {t?.joker && (
                    <div className="rummy-decks-row">
                        <button className={`rummy-deck-slot ${canPick ? 'can-pick' : ''}`} disabled={!canPick} onClick={() => act('pick', { from: 'closed' })}>
                            <div className="mini-card card-back"><div className="card-pattern">♠</div></div>
                            <span className="deck-slot-title">Closed Deck</span><small>{t.stock} cards</small>
                        </button>
                        <button className={`rummy-deck-slot ${canPick ? 'can-pick' : ''}`} disabled={!canPick} onClick={() => act('pick', { from: 'open' })}>
                            <MiniCard card={t.open} />
                            <span className="deck-slot-title">Open Deck</span><small>Tap to pick</small>
                        </button>
                        <div className="rummy-deck-slot"><MiniCard card={t.joker} /><span className="deck-slot-title wild">Wild Joker</span></div>
                    </div>
                )}
                <div className="ab-status-banner" role="status">{status}</div>
                {info && (
                    <div className="meld-info">
                        {flag(info.hasPureSeq, 'Pure sequence')}{flag(info.hasTwoSeqs, 'Second sequence')}
                        {info.isValid ? flag(true, 'Ready to declare') : <span>Points left: <strong>{info.points}</strong></span>}
                    </div>
                )}
                {shown.length > 0 && <div className="rummy-results">{shown.map(p => <Result key={p.seat} p={p} joker={t!.joker!} />)}</div>}
                {playing && (
                    <div className="rummy-hand-area">
                        <div className="rummy-hand-head"><span>Your cards</span><button className="btn-back" onClick={arrange}>Auto arrange</button></div>
                        <div className="rummy-cards-tray">
                            {cards.map((card, i) => {
                                const isJoker = card.rank === t.joker!.rank;
                                const gap = i > 0 && own.groups[cards[i - 1].id] !== own.groups[card.id];
                                return (
                                    <button key={card.id} className={`rummy-card-wrapper ${gap ? 'group-start' : ''} ${complete === card ? 'finish-card' : ''}`}
                                        aria-pressed={selected === card.id} aria-label={`${card.name}${card.suit}${isJoker ? ' joker' : ''}`}
                                        onClick={() => { play('click'); change({ selected: selected === card.id ? null : card.id, confirming: null }); }}>
                                        <div className={`rummy-card ${cardColor(card)} ${selected === card.id ? 'selected-card' : ''} ${isJoker ? 'joker-highlight' : ''}`}>
                                            <div className="rc-corner">{card.name}<span>{card.suit}</span></div>
                                            <div className="rc-center">{isJoker ? '★' : card.suit}</div>
                                            <div className="rc-corner bottom">{card.name}</div>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
                <div className="rummy-controls-bar">
                    {picked && <>
                        <TableButton look="show" disabled={disabled} onClick={() => putDown('discard')}>Discard</TableButton>
                        <TableButton look={complete ? 'show btn-ready' : 'show'} disabled={disabled} onClick={() => putDown('declare')}>{confirming === 'declare' ? 'Phir bhi declare' : 'Declare'}</TableButton>
                    </>}
                    {options && !picked && <TableButton look="pack" disabled={disabled} onClick={() => { if (confirm('drop')) act('drop'); }}>{confirming === 'drop' ? 'Pakka drop' : 'Drop'} ({cost})</TableButton>}
                    {t ? <TableButton look="pack" disabled={disabled} onClick={() => { if (!t.leaveCost || confirm('leave')) send({ type: 'leave' }); }}>{confirming === 'leave' ? `Pakka chhodein (${cost})` : 'Leave table'}</TableButton>
                        : <TableButton look="chaal" disabled={disabled || !ready} onClick={() => (user ? send({ type: 'join', boot: stake }) : open('login'))}>{user ? `Join table (${rupees(stake)}/point)` : 'Log in to play'}</TableButton>}
                </div>
                {!t && <><p className="stake-label">Ek point ki keemat</p><Chips value={stake} onChange={setStake} values={[1, 2, 5, 10]} /></>}
            </div>
        </GamePage>
    );
}
