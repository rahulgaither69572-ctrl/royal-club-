'use client';
// 5D Lotre: five digits, A to E, and their sum
import { useState } from 'react';
import { LOTTERIES } from '@games/lotteryRules.js';
import { GamePage } from './GamePage';
import { BetButton, Lottery, NumberButtons } from './Lottery';
import type { Look } from './Lottery';

interface Result { digits: number[] }
const LOOK: Look<Result> = {
    title: '5D Lotre',
    text: ({ digits }) => `${digits.join(' ')} (sum ${LOTTERIES.total(digits)})`,
    sideText: side => `[${side.split(':')[0]}] ${side.split(':')[1].toUpperCase()}`,
    sideClass: () => 'bg-green',
    columns: ['Result (A B C D E)', 'Sum'],
    cells: ({ digits }) => [<strong key="d" className="fived-result">{digits.join(' ')}</strong>, LOTTERIES.total(digits)]
};
const PLACES = ['A', 'B', 'C', 'D', 'E', 'SUM'];

export function FiveD() {
    const [place, setPlace] = useState('A');
    return (
        <GamePage id="5d">
            <Lottery room="5d" chip="fived" look={LOOK}>{({ bet, latest, fresh }) => (
                <div className="mines-board-container">
                    <div className="fived-balls-row" key={fresh}>
                        {PLACES.map((p, i) => (
                            <div key={p} className="fived-ball-wrap"><span>{p}</span>
                                <div className={`fived-ball ${p === 'SUM' ? 'sum' : ''} ${fresh ? 'result-pop' : ''}`}>{latest ? p === 'SUM' ? LOTTERIES.total(latest.digits) : latest.digits[i] : '–'}</div>
                            </div>
                        ))}
                    </div>
                    <div className="wingo-mode-tabs">
                        {PLACES.map(p => <button key={p} className={`fived-pos-tab ${p === place ? 'active' : ''}`} aria-pressed={p === place} onClick={() => setPlace(p)}>{p}</button>)}
                    </div>
                    <p className="lottery-line">{place === 'SUM' ? 'Total sum (0–45, Big 23 se)' : `Position ${place} (0–9, Big 5 se)`}</p>
                    <div className="k3-quick-grid">
                        <BetButton look="btn-big" name="Big" prize="1.9x" onClick={() => bet(`${place}:big`)} />
                        <BetButton look="btn-small" name="Small" prize="1.9x" onClick={() => bet(`${place}:small`)} />
                        <BetButton look="btn-green" name="Odd" prize="1.9x" onClick={() => bet(`${place}:odd`)} />
                        <BetButton look="btn-violet" name="Even" prize="1.9x" onClick={() => bet(`${place}:even`)} />
                    </div>
                    <NumberButtons disabled={place === 'SUM'} onBet={n => bet(`${place}:${n}`)} />
                </div>
            )}</Lottery>
        </GamePage>
    );
}
