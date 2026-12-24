'use client';
// Tower Rush: pick a safe door on each of 8 floors
import { STEP_GAMES } from '@games/stepRules.js';
import { times } from '@/lib/useStepGame';
import { StepGame } from './StepGame';

const FLOORS = [7, 6, 5, 4, 3, 2, 1, 0];

export const TowerRush = () => (
    <StepGame<number[][]> id="tower-rush" chip="tower" label="Risk" first="normal"
        options={[['easy', 'Easy (4 Doors / 1 Bomb)'], ['normal', 'Normal (3 Doors / 1 Bomb)'], ['hard', 'Hard (3 Doors / 2 Bombs)']]}
        info={() => <span>8 Floors</span>}>
        {({ round, playing, busy, steps, option, step }) => {
            const over = !!round && !round.open;
            const lost = over && round.lost;
            const cleared = lost ? steps - 1 : steps;
            const icon = (floor: number, door: number) => {
                if (floor >= steps) return '🚪';
                if (round!.picks[floor] === door) return lost && floor === steps - 1 ? '💥' : '💰';
                return over ? (round.layout![floor].includes(door) ? '💣' : '💎') : '🚪';
            };
            return (
                <div className="tower-floors-list">
                    {FLOORS.map(floor => {
                        const current = playing && floor === steps;
                        return (
                            <div key={floor} className={`tower-floor-row ${current ? 'floor-active' : ''} ${floor < cleared ? 'floor-cleared' : ''} ${lost && floor === cleared ? 'floor-collapsed' : ''}`}>
                                <span className="floor-badge">F{floor + 1} <em>{times(STEP_GAMES.multiplier('tower_rush', floor + 1, option))}</em></span>
                                <div className="floor-doors-wrap">
                                    {Array.from({ length: STEP_GAMES.tower_rush.doors(option) }, (_, door) => (
                                        <button key={door} className="tower-door-btn" aria-label={`Floor ${floor + 1}, door ${door + 1}`} disabled={!current || busy} onClick={() => step(door)}>{icon(floor, door)}</button>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            );
        }}
    </StepGame>
);
