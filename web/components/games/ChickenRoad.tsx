'use client';
// Chicken Road: cross up to 8 lanes
import { STEP_GAMES } from '@games/stepRules.js';
import { times } from '@/lib/useStepGame';
import { StepGame } from './StepGame';

const LANES = [8, 7, 6, 5, 4, 3, 2, 1];

export const ChickenRoad = () => (
    <StepGame<boolean[]> id="chicken-road" chip="chicken" label="Difficulty" first="medium"
        options={[['easy', 'Easy (Max 6.5x)'], ['medium', 'Medium (Max 22x)'], ['hard', 'Hard (Max 100x)']]}
        step={{ text: 'HOP LANE ➔', look: 'btn-tp-action btn-tp-see', choice: () => 0 }} info={() => <span>8 Lanes</span>}>
        {({ round, steps, option }) => {
            const over = !!round && !round.open;
            return (
                <div className="road-lanes-container">
                    {LANES.map(lane => {
                        const here = steps === lane;
                        const dead = here && over && round.lost;
                        const icon = here ? (dead ? '🍗💥' : '🐔') : lane < steps ? '✅' : over ? (round.layout![lane - 1] ? '🚗💥' : '🌿') : '';
                        return (
                            <div key={lane} className={`road-lane ${lane < steps ? 'lane-passed' : ''} ${here ? (dead ? 'lane-dead' : 'lane-active') : ''}`}>
                                <span className="lane-number">Lane {lane}</span>
                                <span className="lane-mult">{times(STEP_GAMES.multiplier('chicken_road', lane, option))}</span>
                                <div className={`lane-character ${here ? 'hop' : ''}`}>{icon}</div>
                            </div>
                        );
                    })}
                    <div className="road-lane lane-start"><span>Start Zone</span><div>{steps === 0 ? '🐔' : ''}</div></div>
                </div>
            );
        }}
    </StepGame>
);
