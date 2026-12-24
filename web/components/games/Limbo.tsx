'use client';
// Limbo: the random multiplier has to reach the chosen target. Multipliers are whole hundredths
import { useState } from 'react';
import { LIMBO } from '@games/limboRules.js';
import { rupees } from '@/lib/api';
import { play } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { sha256 } from '@/lib/sha256';
import { useInstant, useResults } from '@/lib/useBets';
import { FairLink } from './FairLink';
import { Chips, GamePage, useChip } from './GamePage';

interface Played { target: number; result: number }
const x = (value: number) => `${(value / 100).toFixed(2)}x`;
const box = (target: number) => (target / 100).toFixed(2);

export function Limbo() {
    const { user } = useClub();
    const [chip, setChip] = useChip('limbo', 100);
    const [text, setText] = useState(box(200));
    const [shown, setShown] = useState({ result: 100, text: '', look: '' });
    const [results, addResult] = useResults<{ result: number; won: boolean }>('limbo', 10);
    const { busy, bet } = useInstant('Limbo');
    const target = Math.min(LIMBO.MAX_TARGET, Math.max(LIMBO.MIN_TARGET, Math.round(parseFloat(text) * 100) || LIMBO.MIN_TARGET));

    function start() {
        setText(box(target)); // the target that is really used
        void bet<Played>('games/limbo', { target, amount: chip }, r => {
            const won = r.payout > 0;
            setShown({ result: r.result, text: won ? `Jeet! ${rupees(r.payout)} mile.` : `Target ${x(r.target)} tak nahi pahuncha.`, look: won ? 'won' : 'lost' });
            addResult({ result: r.result, won });
            play(won ? 'win' : 'lose');
        });
    }
    return (
        <GamePage id="limbo" side={<>RTP: <strong className="gold">99%</strong></>}>
            <div className="mines-board-container">
                <div className="coin-flip-history">{results.map((r, i) => <span key={i} className={`aviator-badge ${r.won ? 'badge-high' : 'badge-low'}`} title={r.won ? 'Won' : 'Lost'}>{x(r.result)}</span>)}</div>
                <div className="limbo-result-box">
                    <div className={`limbo-result ${shown.look}`}>{x(shown.result)}</div>
                    <div className="limbo-outcome" role="status">{shown.text}</div>
                </div>
                <label htmlFor="limbo-target" className="field-label">Target multiplier (1.01x - 1000x)</label>
                <input type="number" id="limbo-target" className="field-input field-large" inputMode="decimal" step="0.01" min="1.01" max="1000" value={text} disabled={busy}
                    onChange={e => setText(e.target.value)} onBlur={() => setText(box(target))} />
                <div className="limbo-presets">
                    {[150, 200, 300, 500, 1000, 10000].map(t => <button key={t} className={t === target ? 'active' : ''} disabled={busy} onClick={() => { play('click'); setText(box(t)); }}>{t / 100}x</button>)}
                </div>
                <dl className="limbo-odds">
                    <div><dt>Win chance</dt><dd>{LIMBO.winChance(target).toFixed(2)}%</dd></div>
                    <div><dt>Jeetne par milega</dt><dd>{rupees(LIMBO.payout(chip, target))}</dd></div>
                </dl>
                <button className="btn-promo-action btn-block" disabled={busy} onClick={start}>{user ? `Bet ${rupees(chip)}` : 'Log in to play'}</button>
                <Chips value={chip} onChange={value => { if (!busy) setChip(value); }} />
                <FairLink<Played> game="limbo" title="Limbo" columns={['Target', 'Result']} cells={r => [x(r.target), x(r.result)]}
                    verify={(seeds, r) => LIMBO.resultFromHash(sha256(LIMBO.roundText(seeds.serverSeed, seeds.clientSeed, seeds.nonce))) === r.result} />
            </div>
        </GamePage>
    );
}
