'use client';
// Coin Flip
import { useState } from 'react';
import { rupees } from '@/lib/api';
import { play } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { useInstant, useResults } from '@/lib/useBets';
import { Chips, GamePage, useChip } from './GamePage';

type Side = 'heads' | 'tails';
const NAMES: Record<Side, string> = { heads: 'Heads', tails: 'Tails' };
const SIDES: Side[] = ['heads', 'tails'];

export function CoinFlip() {
    const { user } = useClub();
    const [chip, setChip] = useChip('coin', 100);
    const [side, setSide] = useState<Side>('heads');
    const [coin, setCoin] = useState({ angle: 0, calm: false });
    const [shown, setShown] = useState({ text: '', look: '' });
    const [results, addResult] = useResults<{ result: Side; won: boolean }>('coin-flip', 10);
    const { busy, bet } = useInstant('Coin Flip');

    async function flip() {
        if (user) setShown({ text: 'Sikka hawa mein hai...', look: '' });
        const done = await bet<{ result: Side }>('games/coin-flip', { side, amount: chip }, async ({ result, payout }) => {
            const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
            // At least five turns, stopping on the side the server gave
            setCoin(({ angle }) => ({ angle: angle + 1800 + ((result === 'heads' ? 0 : 180) - (angle % 360) + 360) % 360, calm }));
            await new Promise(resolve => setTimeout(resolve, calm ? 100 : 1700));
            const won = payout > 0;
            setShown(won ? { text: `${NAMES[result]}! Aapko ${rupees(payout)} mile.`, look: 'won' } : { text: `${NAMES[result]} aaya. Is baar nahi.`, look: 'lost' });
            addResult({ result, won });
            play(won ? 'win' : 'lose');
        });
        if (!done) setShown({ text: '', look: '' });
    }
    return (
        <GamePage id="coin-flip" side={<>Payout: <strong className="gold">1.96x</strong></>}>
            <div className="mines-board-container">
                <div className="coin-flip-history">{results.map((r, i) => <span key={i} className={`aviator-badge ${r.won ? 'badge-high' : 'badge-low'}`} title={r.won ? 'Won' : 'Lost'}>{r.result === 'heads' ? 'H' : 'T'}</span>)}</div>
                <div className="coin-flip-stage" aria-hidden="true">
                    <div className="coin-flip-coin" style={{ transform: `rotateY(${coin.angle}deg)`, transition: coin.calm ? 'none' : undefined }}>
                        <div className="coin-face">H</div>
                        <div className="coin-face coin-tails">T</div>
                    </div>
                </div>
                <div className={`coin-flip-result ${shown.look}`} role="status">{shown.text}</div>
                <div className="coin-pick-row">
                    {SIDES.map(s => <button key={s} className={`btn-secondary coin-pick ${s === side ? 'active' : ''}`} aria-pressed={s === side} disabled={busy} onClick={() => { play('click'); setSide(s); }}>{NAMES[s]}</button>)}
                </div>
                <button className="btn-promo-action btn-block" disabled={busy} onClick={flip}>{user ? `Flip (${rupees(chip)} on ${NAMES[side]})` : 'Log in to play'}</button>
                <Chips value={chip} values={[50, 100, 500, 1000, 5000]} onChange={value => { if (!busy) setChip(value); }} />
            </div>
        </GamePage>
    );
}
