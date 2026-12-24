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
