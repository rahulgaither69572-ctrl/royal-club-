'use client';
// K3 Lotre: three dice
import { LOTTERIES } from '@games/lotteryRules.js';
import { GamePage } from './GamePage';
import { BetButton, Lottery } from './Lottery';
import type { Look } from './Lottery';

interface Result { dice: number[] }
const kind = (sum: number) => `${sum >= 11 ? 'Big' : 'Small'} / ${sum % 2 ? 'Odd' : 'Even'}`;
const LOOK: Look<Result> = {
    title: 'K3 Lotre',
    text: ({ dice }) => `${dice.join('-')} (sum ${LOTTERIES.total(dice)})`,
    sideText: side => (side === 'triple' ? 'ANY TRIPLE' : side.toUpperCase().replace('SUM', 'SUM ')),
    sideClass: () => 'bg-violet',
    columns: ['Sum', 'Size / Parity', 'Dice'],
    cells: ({ dice }) => [<strong key="s">{LOTTERIES.total(dice)}</strong>, kind(LOTTERIES.total(dice)), dice.join(' - ')]
};
const SUMS = [['3', '207x'], ['4', '69x'], ['5', '34x'], ['6', '20x'], ['7', '13.8x'], ['8', '9.8x'], ['9', '8.2x'], ['10', '7.6x'], ['11', '7.6x'], ['12', '8.2x'], ['13', '9.8x'], ['14', '13.8x'], ['15', '20x'], ['16', '34x'], ['17', '69x'], ['18', '207x']];

export const K3 = () => (
    <GamePage id="k3">
        <Lottery room="k3" chip="k3" look={LOOK}>{({ bet, latest, fresh }) => (
            <div className="mines-board-container">
                <div className="k3-dice-tray" key={fresh}>
                    {(latest?.dice ?? [1, 1, 1]).map((value, i) => <div key={i} className={`k3-die ${fresh ? 'result-pop' : ''}`}>{'⚀⚁⚂⚃⚄⚅'[value - 1]}</div>)}
                </div>
                <p className="lottery-line">{latest ? `Sum: ${LOTTERIES.total(latest.dice)} (${kind(LOTTERIES.total(latest.dice))})` : '\u00a0'}</p>
                <div className="k3-quick-grid">
                    <BetButton look="btn-big" name="Big (11–18)" prize="1.9x" onClick={() => bet('big')} />
                    <BetButton look="btn-small" name="Small (3–10)" prize="1.9x" onClick={() => bet('small')} />
                    <BetButton look="btn-green" name="Odd" prize="1.9x" onClick={() => bet('odd')} />
                    <BetButton look="btn-violet" name="Even" prize="1.9x" onClick={() => bet('even')} />
                </div>
                <button className="btn-promo-action btn-block" onClick={() => bet('triple')}>Koi bhi 3 same (triple): 34x</button>
                <div className="k3-sums-grid">{SUMS.map(([sum, prize]) => <button key={sum} className="k3-sum-btn" onClick={() => bet(`sum${sum}`)}>{sum}<small>{prize}</small></button>)}</div>
            </div>
        )}</Lottery>
    </GamePage>
);
