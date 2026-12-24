'use client';
// Win Go and TRX Win Go: a number from 0 to 9, its colours and its size
import { useState } from 'react';
import { LOTTERIES } from '@games/lotteryRules.js';
import { rupees } from '@/lib/api';
import { play } from '@/lib/browser';
import { useClub } from '@/lib/club';
import { GamePage } from './GamePage';
import { BetButton, Lottery, NumberButtons } from './Lottery';
import type { Look } from './Lottery';

interface Result { number: number; hash?: string }
const size = (number: number) => (number >= 5 ? 'Big' : 'Small');
const isNumber = (side: string) => /^\d$/.test(side);
const Dots = ({ number }: { number: number }) => <div className="dot-wrap">{LOTTERIES.colors(number).map(c => <span key={c} className={`color-dot dot-${c}`} />)}</div>;

const common = {
    text: ({ number }: Result) => `${number} (${size(number)})`,
    sideText: (side: string) => (isNumber(side) ? `#${side}` : side.toUpperCase()),
    sideClass: (side: string) => `bg-${isNumber(side) ? LOTTERIES.colors(Number(side)).at(-1) : side}`
};

const Bets = ({ bet }: { bet(side: string): void }) => (
    <>
        <div className="color-action-buttons">
            <BetButton look="btn-green" name="Green" prize="2x" onClick={() => bet('green')} />
            <BetButton look="btn-violet" name="Violet" prize="4.5x" onClick={() => bet('violet')} />
            <BetButton look="btn-red" name="Red" prize="2x" onClick={() => bet('red')} />
        </div>
        <div className="wingo-size-buttons">
            <BetButton look="btn-big" name="Big (5–9)" prize="1.9x" onClick={() => bet('big')} />
            <BetButton look="btn-small" name="Small (0–4)" prize="1.9x" onClick={() => bet('small')} />
        </div>
        <NumberButtons colors onBet={n => bet(String(n))} />
    </>
);

const WIN_GO: Look<Result> = {
    ...common,
    title: 'Win Go',
    columns: ['Number', 'Big/Small', 'Color'],
    cells: ({ number }) => [<strong key="n" className={`number-badge val-${number}`}>{number}</strong>, size(number), <Dots key="d" number={number} />],
    won: ({ number }, payout) => (
        <>
            <h2 className="modal-title">Round result</h2>
            <div className="crm-number">{number}</div>
            {LOTTERIES.colors(number).map(c => <span key={c} className={`tag-color tag-${c}`}>{c.toUpperCase()}</span>)} <span className="tag-color tag-size">{size(number).toUpperCase()}</span>
            <p className={`crm-payout ${payout > 0 ? 'payout-win' : 'payout-loss'}`}>{payout > 0 ? `Aapko ${rupees(payout)} mile!` : 'Is baar nahi.'}</p>
        </>
    )
};

const MODES = [[30, '30s'], [60, '1 Min'], [180, '3 Min'], [300, '5 Min']] as const;
export function WinGo() {
    const { toast } = useClub();
    const [seconds, setSeconds] = useState<number>(30);
    // Every timer is a room of its own on the server, so the key starts a new connection
    return (
        <GamePage id="color">
            <Lottery key={seconds} room={`color_${seconds}`} chip="color" look={WIN_GO} tabs={canSwitch => (
                <div className="wingo-mode-tabs">
                    {MODES.map(([value, label]) => (
                        <button key={value} className={`wingo-mode-tab ${value === seconds ? 'active' : ''}`} aria-pressed={value === seconds} onClick={() => {
                            if (!canSwitch) return toast('Pehle yeh round poora karein ya bets hatayein.', 'warning');
                            play('click');
                            setSeconds(value);
                        }}>Win Go {label}</button>
                    ))}
                </div>
            )}>{({ bet }) => <Bets bet={bet} />}</Lottery>
        </GamePage>
    );
}

// Marks the digit that decides the round
function HashTail({ hash = '' }: Result) {
    const at = hash.search(/\d(?=\D*$)/);
    return <span className="mono">...{hash.slice(-10, at)}<strong className="trx-digit">{hash[at]}</strong>{hash.slice(at + 1)}</span>;
}
const TRX: Look<Result> = {
    ...common,
    title: 'TRX Win Go',
    columns: ['Hash', 'Result', 'Color'],
    cells: r => [<HashTail key="h" {...r} />, <span key="r"><strong>{r.number}</strong> ({size(r.number)})</span>, <Dots key="d" number={r.number} />]
};
export const TrxWinGo = () => (
    <GamePage id="trx">
        <Lottery room="trx" chip="trx" look={TRX} under={latest => latest && <div className="trx-hash">Hash <HashTail {...latest} />: aakhri digit hi number hai</div>}>
            {({ bet }) => <Bets bet={bet} />}
        </Lottery>
    </GamePage>
);
