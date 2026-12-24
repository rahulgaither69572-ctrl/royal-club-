'use client';
// 3 Patti screen. The server deals, keeps the turns and moves the chips (server/teenPatti.js)
import { useRef } from 'react';
import { rupees } from '@/lib/api';
import { play, saveBet } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { useRoom } from '@/lib/useRoom';
import { TableCard } from './cards';
import type { Card } from './cards';
import { Chips, GamePage, useChip } from './GamePage';
import { myself, others, TableButton, useStatus } from './seats';
import type { Seat, TableState } from './seats';

interface Player extends Seat { seen: boolean; packed: boolean; staked: number; won: number; action: string; cards: Card[] | null; handType: string | null }
type Bet = 'chaal' | 'raise' | 'show' | 'side';
interface State extends TableState<Player> {
    pot: number; potLimit: number; canSee: boolean;
    side: { from: string; to: string; turn: number; forYou: boolean } | null;
    options: ({ turn: number; chaal: number } & Record<Bet, number | null>) | null; // what each move costs; null: not possible
}

function seatStatus(p: Player, { phase }: State) {
    if (!p.inHand) return phase === 'starting' || phase === 'waiting' ? 'READY' : 'NEXT HAND';
    if (p.won > 0) return `WON ${rupees(p.won)}`;
    if (p.packed) return (p.action || 'Packed').toUpperCase();
    return `${p.seen ? 'SEEN' : 'BLIND'}${p.action ? ` · ${p.action}` : ''}`;
}

const SeatView = ({ p, table }: { p: Player; table: State }) => (
    <div className={`tp-seat ${p.turn ? 'tp-turn' : ''}`}>
        <div className={`tp-player-tag ${p.you ? 'you' : ''}`}>{p.you ? 'You' : p.name}{p.offline && ' (offline)'}</div>
        <span className={`player-tag ${p.packed ? 'packed' : ''}`}>{seatStatus(p, table)}</span>
        {/* A new key deals or turns the cards, which plays their animation once */}
        <div className={`tp-cards-row ${p.packed ? 'folded' : ''}`} key={`${table.handId}:${p.cards ? 'open' : 'closed'}`}>
            {p.inHand && (p.cards || [null, null, null]).map((card, i) => <TableCard key={i} card={card} />)}
        </div>
    </div>
);

export function TeenPatti() {
    const { user, ready, toast, open } = useClub();
    const [boot, setBoot] = useChip('tp', 50);
    const recorded = useRef<string | null>(null);

    // Adds the hand to the player's bets once its result is known. leaving: the hand counts as folded
    const record = (t: State, leaving: boolean) => {
        const me = myself(t);
        if (!user || !me.inHand || recorded.current === t.handId || (!leaving && !me.packed && t.phase !== 'show')) return;
        recorded.current = t.handId;
        saveBet(user.playerId, '3 Patti', me.staked, me.won / me.staked, me.won);
    };
    const room = useRoom<State>('teen_patti', true, {
        state(before, now) {
            const me = myself(now);
            if (now.handId && before?.handId !== now.handId) play('cardFlip');
            else if (before && now.pot > before.pot) play('chip');
            if (now.phase === 'show' && before?.phase === 'betting' && me.inHand && !me.packed) {
                play(me.won > 0 ? 'win' : 'lose');
                if (me.won > 0) toast(`Aapne ${rupees(me.won)} jeete!`, 'success');
            }
            record(now, false);
        },
        left: last => record(last, true),
        leaving(last) {
            record(last, true);
            const me = myself(last);
            if (me.inHand && !me.packed && last.phase === 'betting') toast('Aapne table chhod diya, isliye hand pack ho gaya.');
        }
    });

    const { table: t, connected, waiting, send } = room;
    const me = t && myself(t);
    const options = t?.options;
    const status = useStatus(room, secs => {
        if (!t || !me) return `Boot chunein aur table join karein. Kam se kam ${rupees(boot * 80)} chips chahiye. Join karne par har hand ka boot apne aap katega.`;
        const current = t.players.find(p => p.turn);
        return [
            t.side ? `${t.side.from} ne ${t.side.forYou ? 'aap' : t.side.to} se side show maanga: ${secs}s` : options ? `Aapki baari: ${secs}s` : current ? `${current.name} ki baari: ${secs}s` : '',
            me.handType && `Aapka hand: ${me.handType}`,
            !me.inHand && 'Aap agle hand se khelenge.'
        ].filter(Boolean).join(' · ');
    });

    const disabled = waiting || (!!user && !connected);
    const act = (action: string) => { if (options) send({ type: 'action', action, turn: options.turn, cost: options[action as Bet] }); };
    const answer = (action: string) => { if (t?.side?.forYou) send({ type: 'action', action, turn: t.side.turn }); };
    const bet = (action: Bet, label: string, look: 'chaal' | 'show' = 'show') => !!options?.[action] && (
        <TableButton look={look} disabled={disabled} onClick={() => act(action)}>{label} ({rupees(options[action])})</TableButton>
    );
    return (
        <GamePage id="teen-patti">
            <div className="tp-table-container">
                <div className="tp-pot-display">
                    <div className="tp-pot-label">TOTAL POT</div>
                    <div className="tp-pot-value">{rupees(t?.pot ?? 0)}</div>
                    <div className="tp-pot-label">Show at {rupees(t?.potLimit ?? boot * 60)}</div>
                </div>
                <div className="tp-opponents-row">{t && others(t).map(p => <SeatView key={`${p.seat}:${p.name}`} p={p} table={t} />)}</div>
                {t && me && <SeatView p={me} table={t} />}
                <div className="tp-hint" role="status">{status}</div>
                <div className="tp-controls-bar">
                    {t?.canSee && <TableButton look="see" disabled={disabled} onClick={() => send({ type: 'action', action: 'see' })}>See Cards</TableButton>}
                    {bet('chaal', me?.seen ? 'Chaal' : 'Blind', 'chaal')}
                    {bet('raise', '2x Raise')}
                    {bet('show', 'Show')}
                    {bet('side', 'Side show')}
                    {t?.side?.forYou && <>
                        <TableButton look="chaal" disabled={disabled} onClick={() => answer('accept')}>Accept side show</TableButton>
                        <TableButton look="pack" disabled={disabled} onClick={() => answer('decline')}>Decline</TableButton>
                    </>}
                    {options && <TableButton look="pack" disabled={disabled} onClick={() => act('pack')}>Pack</TableButton>}
                    {t ? <TableButton look="pack" disabled={disabled} onClick={() => send({ type: 'leave' })}>Leave table</TableButton>
                        : <TableButton look="chaal" disabled={disabled || !ready} onClick={() => (user ? send({ type: 'join', boot }) : open('login'))}>{user ? `Join table (${rupees(boot)} boot)` : 'Log in to play'}</TableButton>}
                </div>
                {!t && <><p className="stake-label">Boot</p><Chips value={boot} onChange={setBoot} /></>}
            </div>
        </GamePage>
    );
}
