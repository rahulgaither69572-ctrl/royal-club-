// Rules that the server and the browser share. They are plain JavaScript in games/
declare module '@games/rummyHand.js' {
    import type { Card } from '@/components/games/cards';
    export interface HandInfo { hasPureSeq: boolean; hasTwoSeqs: boolean; points: number; isValid: boolean; melds: { indexes: number[] }[] }
    export function analyzeRummyHand(cards: Card[], joker: Card): HandInfo;
}
declare module '@games/lotteryRules.js' {
    export interface LotteryRules {
        isSide(side: string): boolean;
        resultFromSeed(seed: string, sha256: (text: string) => string): unknown;
    }
    export const LOTTERIES: { rooms: Record<string, LotteryRules>; colors(number: number): string[]; total(list: number[]): number };
}
declare module '@games/dragonTigerRules.js' {
    export type Side = 'dragon' | 'tie' | 'tiger';
    export interface Cards { dragon: number; tiger: number }
    export const DRAGON_TIGER: { GAME: string; SIDES: Side[]; resultFromSeed(seed: string, sha256: (text: string) => string): Cards; winner(cards: Cards): Side };
}
declare module '@games/limboRules.js' {
    export const LIMBO: {
        MIN_TARGET: number; MAX_TARGET: number;
        roundText(serverSeed: string, clientSeed: string, nonce: number): string;
        resultFromHash(hash: string): number;
        winChance(target: number): number;
        payout(amount: number, target: number): number;
    };
}
declare module '@games/stepRules.js' {
    import type { Seeds } from '@/components/games/FairLink';
    type Sha256 = (text: string) => string;
    export type StepName = 'mines' | 'chicken_road' | 'tower_rush';
    interface Rules { title: string; steps(option: string | number): number; doors(option: string | number): number }
    export const STEP_GAMES: Record<StepName, Rules> & {
        MAX_BET: number;
        multiplier(game: StepName, steps: number, option: string | number): number;
        payout(amount: number, multiplier: number): number;
        play(game: StepName, seeds: Seeds, option: string | number, picks: number[], sha256: Sha256): { lost: boolean; multiplier: number };
        dice: { chance(target: number, over: boolean): number; multiplier(target: number, over: boolean): number; roll(seeds: Seeds, sha256: Sha256): number };
    };
}
declare module '@games/instantRules.js' {
    import type { Seeds } from '@/components/games/FairLink';
    export type Pile = 'andar' | 'bahar';
    export const INSTANT_GAMES: {
        andar_bahar: { firstSide(joker: number): Pile; multiplier(side: Pile, joker: number): number };
        play(game: 'andar_bahar', seeds: Seeds, bet: object, sha256: (text: string) => string): Record<string, unknown>;
    };
}
declare module '@games/crashRules.js' {
    export interface CrashRules {
        GAME: string; GROWTH: number; MAX: number; MIN_AUTO: number; MIN_BET: number; MAX_BET: number;
        multiplierAt(ms: number): number;
        msUntil(multiplier: number): number;
        resultFromSeed(seed: string, sha256: (text: string) => string): number;
        payout(amount: number, multiplier: number): number;
    }
    export const CRASH: CrashRules;
    export const AVIATOR: CrashRules;
}
