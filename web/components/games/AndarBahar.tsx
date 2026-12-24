'use client';
// Andar Bahar. The joker comes from the server before the bet, the rest of the deal after it
import { useCallback, useEffect, useRef, useState } from 'react';
import { INSTANT_GAMES } from '@games/instantRules.js';
import type { Pile } from '@games/instantRules.js';
import { STEP_GAMES } from '@games/stepRules.js';
import { request, rupees } from '@/lib/api';
import { play } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { sha256 } from '@/lib/sha256';
import { useInstant, useResults } from '@/lib/useBets';
import { FairLink } from './FairLink';
import { Chips, GamePage, useChip } from './GamePage';
import { BigCard, cardText, SmallCard } from './numberedCards';

const RULES = INSTANT_GAMES.andar_bahar;
const PILES: Pile[] = ['andar', 'bahar'];
const NO_BETS: Record<Pile, number> = { andar: 0, bahar: 0 };
interface Deal { joker: number; cards: number[]; winner: Pile }

function PileCards({ dealt, side, joker, over }: { dealt: number[]; side: Pile; joker: number; over: boolean }) {
    const pile = useRef<HTMLDivElement>(null);
    useEffect(() => { pile.current!.scrollLeft = pile.current!.scrollWidth; }, [dealt]);
    const first = RULES.firstSide(joker) === side ? 0 : 1; // the sides get cards in turn
    return (
        <div className="ab-cards-pile" ref={pile}>
            {dealt.map((card, i) => i % 2 === first && (
                <SmallCard key={card} card={card} look={`${card % 13 === joker % 13 ? 'match-glow' : ''} ${i === dealt.length - 1 && !over ? 'dealing-anim' : ''}`} />
            ))}
        </div>
    );
}

export function AndarBahar() {
    const { user, ready, toast, open } = useClub();
    const playerId = user?.playerId;
    const [chip, setChip] = useChip('ab', 50);
    const [joker, setJoker] = useState<number | null>(null);
    const [bets, setBets] = useState(NO_BETS);
    const [dealt, setDealt] = useState<number[]>([]);
    const [over, setOver] = useState(false); // the last round is still on the table
    const [status, setStatus] = useState('');
    const [results, addResult] = useResults<Pile>('andar-bahar', 15);
    const { busy, bet } = useInstant('Andar Bahar');
    const asked = useRef(0);
    const total = bets.andar + bets.bahar;

    const newRound = useCallback(async () => {
        const question = ++asked.current;
        setOver(false);
        setDealt([]);
        setJoker(null);
        setStatus('Joker aa raha hai...');
        const res = await request<{ joker: number }>('games/andar-bahar');
        if (question !== asked.current) return;
        if (!res.ok) return setStatus('Joker nahi mila. "Naya round" dabayein.');
        setJoker(res.joker);
        setStatus(`Joker ${cardText(res.joker)}. Pehla card ${RULES.firstSide(res.joker).toUpperCase()} par. Bet lagayein!`);
    }, []);
    useEffect(() => {
        if (!playerId) return;
        void newRound();
        return () => {
            asked.current++;
            setBets(NO_BETS);
            setDealt([]);
            setJoker(null);
        };
    }, [playerId, newRound]);

    function place(side: Pile) {
        if (!user) return open('login');
        if (busy) return;
        if (over || joker === null) return toast('Pehle "Naya round" dabakar joker dekhein.', 'warning');
        if (total + chip > STEP_GAMES.MAX_BET) return toast(`Ek round mein kul ${rupees(STEP_GAMES.MAX_BET)} tak laga sakte hain.`, 'warning');
        if (total + chip > user.wallet) return toast('Itne chips nahi hain.', 'error');
        play('chip');
        setBets({ ...bets, [side]: bets[side] + chip });
    }
    async function deal() {
        if (!user) return open('login');
        if (busy) return;
        if (over || joker === null) {
            setBets(NO_BETS);
            return newRound();
        }
        if (total === 0) return toast('Pehle Andar ya Bahar par bet lagayein.', 'warning');
        const played = await bet<Deal>('games/play/andar_bahar', { ...bets, joker }, async ({ cards, winner, payout }) => {
            setStatus('Cards bant rahe hain...');
            for (const card of cards) {
                await new Promise(resolve => setTimeout(resolve, 320));
                setDealt(list => [...list, card]);
                play('cardFlip');
            }
            setOver(true);
            addResult(winner);
            setStatus(`${winner.toUpperCase()} jeeta! ${payout > 0 ? `Aapko ${rupees(payout)} mile.` : 'Is baar nahi.'}`);
            play(payout > 0 ? 'win' : 'lose');
        });
        // The joker changes when another game was played or the seeds were changed meanwhile. The bets stay
        if (!played) void newRound();
    }
    return (
        <GamePage id="andar-bahar">
            <div className="ab-table-container">
                <div className="ab-joker-section">
                    <div className="ab-joker-title">Opening Joker Card</div>
                    <BigCard card={joker} back="?" />
                </div>
                <div className="ab-piles-grid">
                    {PILES.map(side => (
                        <div key={side} className="ab-side-card">
                            <div className="ab-side-header">
                                <span className={`ab-side-title ab-title-${side}`}>{side.toUpperCase()}{joker !== null && ` (${(RULES.multiplier(side, joker) / 100).toFixed(2)}x)`}</span>
                                <strong className="payout-win">{rupees(bets[side])}</strong>
                            </div>
                            <PileCards dealt={dealt} side={side} joker={joker ?? 0} over={over} />
                        </div>
                    ))}
                </div>
                <div className="ab-status-banner" role="status">{user ? status : ready ? 'Khelne ke liye login karein.' : '\u00a0'}</div>
                <div className="ab-controls">
                    <button className="btn-ab-bet btn-ab-andar" onClick={() => place('andar')}>Bet ANDAR</button>
                    <button className="btn-ab-deal" disabled={busy} onClick={deal}>{!user ? 'Log in' : busy ? 'Bant rahe hain...' : over || joker === null ? 'Naya round' : 'Deal Cards'}</button>
                    <button className="btn-secondary" onClick={() => { if (!busy && !over) setBets(NO_BETS); }}>Clear Bets</button>
                    <button className="btn-ab-bet btn-ab-bahar" onClick={() => place('bahar')}>Bet BAHAR</button>
                </div>
                <Chips value={chip} onChange={setChip} />
                <div className="history-bar">
                    <span className="history-label">Trend:</span>
                    <div className="history-badges-wrap">{results.toReversed().map((side, i) => <span key={i} className={`hist-badge badge-${side}`}>{side[0].toUpperCase()}</span>)}</div>
                </div>
                <FairLink<Deal & { amount: number; payout: number }> game="andar_bahar" title="Andar Bahar" columns={['Bet', 'Mila']} cells={r => [rupees(r.amount), rupees(r.payout)]}
                    verify={(seeds, r) => Object.entries(INSTANT_GAMES.play('andar_bahar', seeds, r, sha256)).every(([key, value]) => JSON.stringify(value) === JSON.stringify(r[key as keyof Deal]))} />
            </div>
        </GamePage>
    );
}
