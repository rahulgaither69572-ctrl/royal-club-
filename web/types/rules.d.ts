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
    export type StepName = 'mines' | 'chicken_road' | 'tower_rush' | 'balloon';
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
    export type InstantName = 'andar_bahar' | 'fortune_gems' | 'wheelout' | 'scratch';
    export const INSTANT_GAMES: {
        andar_bahar: { title: string; firstSide(joker: number): Pile; multiplier(side: Pile, joker: number): number };
        fortune_gems: {
            title: string;
            symbols: { icon: string; multiplier: number; weight: number }[];
            wins(grid: number[]): { line: number[]; multiplier: number }[];
            draw(random: () => number): number;
        };
        wheelout: { title: string; slices: { multiplier: number; weight: number }[] };
        scratch: { title: string; prizes: { multiplier: number; weight: number }[]; winner(tiles: number[]): number | null };
        play(game: InstantName, seeds: Seeds, bet: object, sha256: (text: string) => string): Record<string, unknown>;
    };
}
declare module '@games/gemTempleRules.js' {
    export type Gem = 'wild' | 'ruby' | 'sapphire' | 'emerald' | 'a' | 'k' | 'q' | 'j';
    export type Special = number | 'wheel';
    export interface Spin { grid: Gem[]; special: Special; wheel: number; payout: number }
    export const GEM_TEMPLE: {
        SYMBOLS: Record<Gem, { weight: number; pays: number }>;
        SPECIAL: Record<'normal' | 'extra', [value: Special, weight: number][]>;
        WHEEL: [prize: number, weight: number][];
        cost(amount: number, extra: boolean): number;
        wins(grid: Gem[]): { cells: number[]; pays: number }[];
        play(serverSeed: string, clientSeed: string, nonce: number, amount: number, extra: boolean, sha256: (text: string) => string): Spin;
    };
}
declare module '@games/skyBuilderRules.js' {
    export type FloorKind = 'floor' | 'triple' | 'gold' | 'gift' | 'bonus' | 'fall';
    export interface Floor { kind: FloorKind; factors: number[]; total: number } // total: the multiplier after it
    export interface Tower { nonce: number; amount: number; boost: boolean; bonus: boolean; cost: number; floors: Floor[]; total: number; payout: number }
    export const SKY_BUILDER: {
        UNIT: number; GIFT_EVERY: number; MIN_BET: number; MAX_BET: number; MAX: number;
        cost(amount: number, bonus: boolean): number;
        payout(amount: number, total: number): number;
        chance(step: number, boost: boolean, bonus: boolean): number;
        build<T extends Tower>(round: T, serverSeed: string, clientSeed: string, sha256: (text: string) => string): T;
        nextStep(round: Tower): number;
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
