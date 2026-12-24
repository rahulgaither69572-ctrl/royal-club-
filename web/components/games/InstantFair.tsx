'use client';
// "Provably fair" of the games in games/instantRules.js
import { INSTANT_GAMES } from '@games/instantRules.js';
import type { InstantName } from '@games/instantRules.js';
import { rupees } from '@/lib/api';
import { sha256 } from '@/lib/sha256';
import { FairLink } from './FairLink';

interface Round { amount: number; payout: number; [key: string]: unknown }

export const InstantFair = ({ game }: { game: InstantName }) => (
    <FairLink<Round> game={game} title={INSTANT_GAMES[game].title} columns={['Bet', 'Mila']} cells={r => [rupees(r.amount), rupees(r.payout)]}
        verify={(seeds, r) => Object.entries(INSTANT_GAMES.play(game, seeds, r, sha256)).every(([key, value]) => JSON.stringify(value) === JSON.stringify(r[key]))} />
);
