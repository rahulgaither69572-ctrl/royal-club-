'use client';
// Dice: roll 0-99 over or under a chosen number
import { useState } from 'react';
import { STEP_GAMES } from '@games/stepRules.js';
import { rupees } from '@/lib/api';
import { play } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { sha256 } from '@/lib/sha256';
import { useInstant, useResults } from '@/lib/useBets';
import { FairLink } from './FairLink';
import { Chips, GamePage, useChip } from './GamePage';

interface Roll { target: number; over: boolean; result: number; amount: number }

export function Dice() {
    const { user, toast } = useClub();
    const [chip, setChip] = useChip('dice', 100);
    const [target, setTarget] = useState(50);
    const [over, setOver] = useState(false);
    const [number, setNumber] = useState({ value: 50, look: '' });
    const [results, addResult] = useResults<{ val: number; won: boolean }>('dice', 10);
    const { busy, bet } = useInstant('Dice');

    const roll = () => bet<Roll>('games/dice', { target, over, amount: chip }, async ({ result, payout }) => {
        for (let i = 0; i < 8; i++) {
            setNumber({ value: Math.floor(Math.random() * 100), look: '' });
            play('tick');
            await new Promise(resolve => setTimeout(resolve, 45));
        }
        const won = payout > 0;
        setNumber({ value: result, look: won ? 'win-glow' : 'lose-glow' });
        addResult({ val: result, won });
        play(won ? 'win' : 'lose');
        toast(won ? `${result} aaya. ${rupees(payout)} mile!` : `${result} aaya. Is baar nahi.`, won ? 'success' : 'info');
    });
    return (
        <GamePage id="dice" side={<>Payout: <strong className="gold">{STEP_GAMES.dice.multiplier(target, over) / 100}x</strong></>}>
            <div className="mines-board-container">
                <div className="coin-flip-history">{results.map((r, i) => <span key={i} className={`aviator-badge ${r.won ? 'badge-high' : 'badge-low'}`} title={r.won ? 'Won' : 'Lost'}>{r.val}</span>)}</div>
                <div className="dice-result-box">
                    <div className={`dice-result ${number.look}`}>{number.value}</div>
                    <small>{over ? `Win on ${target} - 99` : `Win on 0 - ${target - 1}`}</small>
                </div>
                <input type="range" aria-label="Roll target" min={2} max={98} value={target} disabled={busy} className="dice-slider-input" onChange={e => setTarget(Number(e.target.value))} />
                <div className="step-info">
                    <button className="btn-secondary" disabled={busy} onClick={() => setOver(!over)}>Roll {over ? '≥' : '<'} {target}</button>
                    <span>Win Chance: <strong className="payout-win">{STEP_GAMES.dice.chance(target, over)}%</strong></span>
                </div>
                <button className="btn-promo-action btn-block" disabled={busy} onClick={roll}>{user ? `ROLL DICE (${rupees(chip)})` : 'LOG IN TO PLAY'}</button>
                <Chips value={chip} onChange={value => { if (!busy) setChip(value); }} />
                <FairLink<Roll> game="dice" title="Dice" columns={['Bet', 'Jeet', 'Aaya']}
                    cells={r => [rupees(r.amount), r.over ? `${r.target}-99` : `0-${r.target - 1}`, r.result]}
                    verify={(seeds, r) => STEP_GAMES.dice.roll(seeds, sha256) === r.result} />
            </div>
        </GamePage>
    );
}
