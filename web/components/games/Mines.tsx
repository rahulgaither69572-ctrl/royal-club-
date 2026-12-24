'use client';
// Mines: 25 tiles, find the gems
import { STEP_GAMES } from '@games/stepRules.js';
import { rupees } from '@/lib/api';
import { useClub } from '@/lib/club';
import { times } from '@/lib/useStepGame';
import { StepGame } from './StepGame';

const TILES = Array.from({ length: 25 }, (_, i) => i);

function tile(i: number, picks: number[], mines: number[] | null) {
    const picked = picks.includes(i);
    if (mines?.includes(i)) return [`tile-mine ${picked ? 'exploded' : ''}`, '💣', 'mine'];
    if (picked) return ['tile-gem revealed', '💎', 'gem'];
    if (mines) return ['tile-gem-unclaimed', '💎', 'gem, not opened'];
    return ['', <span key="s" className="tile-icon">★</span>, 'hidden'] as const;
}
// Only chooses for the player; every hidden tile is equally likely to be a mine
const randomTile = (picks: number[]) => {
    const hidden = TILES.filter(i => !picks.includes(i));
    return hidden[Math.floor(Math.random() * hidden.length)];
};

export function Mines() {
    const { toast } = useClub();
    return (
        <StepGame<number[]> id="mines" chip="mines" label="Mines" first={3}
            options={[[1, '1 Mine'], [3, '3 Mines'], [5, '5 Mines'], [10, '10 Mines'], [24, '24 Mines (Hardcore)']]}
            step={{ text: 'Random Tile', look: 'btn-secondary', choice: randomTile }}
            info={({ playing, steps, option, prize, amount }) => (
                <>
                    <span>Next: <strong className="gold">{times(STEP_GAMES.multiplier('mines', Math.min(playing ? steps + 1 : 1, STEP_GAMES.mines.steps(option)), option))}</strong></span>
                    <span>Profit: <strong className="payout-win">{rupees(playing && steps ? prize - amount : 0)}</strong></span>
                </>
            )}>
            {({ round, playing, step }) => (
                <div className="mines-grid-5x5">
                    {TILES.map(i => {
                        const [look, icon, name] = tile(i, round?.picks ?? [], round?.layout ?? null);
                        return (
                            <button key={i} className={`mine-tile ${look}`} aria-label={`Tile ${i + 1}: ${name}`}
                                onClick={() => (!playing ? toast('Pehle START dabayein.') : !round!.picks.includes(i) && step(i))}>{icon}</button>
                        );
                    })}
                </div>
            )}
        </StepGame>
    );
}
