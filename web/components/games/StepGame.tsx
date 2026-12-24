'use client';
// The frame around the board of Mines, Chicken Road and Tower Rush, and the fairness check of all step games
import type { ReactNode } from 'react';
import { STEP_GAMES } from '@games/stepRules.js';
import type { StepName } from '@games/stepRules.js';
import { rupees } from '@/lib/api';
import { useClub } from '@/lib/club';
import { sha256 } from '@/lib/sha256';
import { times, useStepGame } from '@/lib/useStepGame';
import { FairLink } from './FairLink';
import { Chips, GamePage, useChip } from './GamePage';

interface FairRound { option: string | number; amount: number; picks: number[]; lost: boolean; multiplier: number; payout: number }

export const StepFair = ({ name }: { name: StepName }) => (
    <FairLink<FairRound> game={name} title={STEP_GAMES[name].title} columns={['Bet', 'Steps', 'Mila']}
        cells={r => [rupees(r.amount), `${r.picks.length}${r.lost ? ' (haar)' : ''}`, rupees(r.payout)]}
        verify={(seeds, r) => {
            const again = STEP_GAMES.play(name, seeds, r.option, r.picks, sha256);
            return again.lost === r.lost && again.multiplier === r.multiplier && STEP_GAMES.payout(r.amount, again.multiplier) === r.payout;
        }} />
);

export function StepGame<L>({ id, chip: chipName, label, options, first, info, step, children }: {
    id: string; chip: string;
    label: string; options: [value: string | number, text: string][]; first: string | number; // what is chosen before the round
    info(game: ReturnType<typeof useStepGame<L>>): ReactNode;
    step?: { text: string; look: string; choice(picks: number[]): number };                  // the button that goes on
    children(game: ReturnType<typeof useStepGame<L>>): ReactNode;                              // the board
}) {
    const name = id.replaceAll('-', '_') as StepName;
    const { user, toast } = useClub();
    const [chip, setChip] = useChip(chipName, 100);
    const game = useStepGame<L>(name, first, chip);
    const { playing, busy, steps, option } = game;
    return (
        <GamePage id={id} side={<strong className="game-mult">{times(game.multiplier)}</strong>}>
            <div className="mines-board-container">
                <div className="step-info">
                    <label>{label}: <select className="field-input" value={option} disabled={playing || busy} onChange={e => game.choose(options.find(([v]) => String(v) === e.target.value)![0])}>
                        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                    </select></label>
                    {info(game)}
                </div>
                {children(game)}
                <div className="step-actions">
                    {!playing && <button className="btn-promo-action" disabled={busy} onClick={() => game.start()}>{user ? `START (${rupees(chip)})` : 'LOG IN TO PLAY'}</button>}
                    {playing && step && <button className={step.look} disabled={busy} onClick={() => game.step(step.choice(game.round!.picks))}>{step.text}</button>}
                    {playing && <button className="btn-cashout-glow" disabled={busy || steps === 0} onClick={game.cashOut}>CASH OUT {rupees(game.prize)}</button>}
                </div>
                <Chips value={game.amount} onChange={value => (playing ? value !== game.amount && toast('Pehle yeh round poora karein.', 'warning') : setChip(value))} />
                <StepFair name={name} />
            </div>
        </GamePage>
    );
}
