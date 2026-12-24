// The door to the game code in server/ and games/, which is plain JavaScript and knows nothing about NestJS.
// Everything the API needs from there is imported here, with its types. dist/ has the same depth as src/, so the paths fit both.
export type Row = Record<string, any>;
export interface Tx { query(sql: string, params?: unknown[]): Promise<{ rows: Row[] }> }
export interface Db extends Tx {
    kind: string;
    tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
    close(): Promise<void>;
}
export interface Played { detail: Row; balance: number }
export interface Bank {
    playInstant(id: string, game: string, userId: string, cost: number, decide: (tx: Tx) => Row | Promise<Row>): Promise<Played | null>;
}
export interface Settings {
    load(): Promise<void>;
    refusal(game: string, amount: number): string | null;
    set(game: string, value: { open: boolean; maxBet: number }, log: (tx: Tx) => Promise<unknown>): Promise<void>;
    list(): Row[];
    club(): Club;
    setClub(body: Row, log: (tx: Tx, changes: Row) => Promise<unknown>): Promise<void>;
}
export interface Club {
    maintenance: boolean; notice: string; contact: string; register: boolean; spin: boolean; signupChips: number; referralChips: number; chipsPerDay: number;
}
export interface Connection { game: string; send(message: unknown): void; close(reason: string): void }
export interface Player { id: string; name: string }
export interface Realtime {
    hasGame(game: unknown): boolean;
    connect(user: Player, connection: Connection): Promise<void>;
    message(user: Player, connection: Connection, message: unknown): Promise<void>;
    disconnect(user: Player, connection: Connection): void;
    kick(userId: string, reason?: string): Promise<void>;
    overview(): Row;
    tableCount(): number;
    recover(): Promise<number>;
    close(): Promise<void>;
}
export interface Range { from: string; to: string }

export const { openDb } = require('../../server/db') as { openDb(options?: { url?: string; memory?: boolean }): Promise<Db> };
export const { ApiError, text, isUuid } = require('../../server/http') as {
    ApiError: new (status: number, message: string) => Error & { status: number };
    text(value: unknown): string;
    isUuid(value: unknown): value is string;
};
export const { hashPassword, verifyPassword } = require('../../server/passwords') as {
    hashPassword(password: string): Promise<string>;
    verifyPassword(password: string, hash: string): Promise<boolean>;
};
export const { COOKIE, hashToken, readToken, findUser } = require('../../server/sessions') as {
    COOKIE: string;
    hashToken(token: string): string;
    readToken(cookieHeader?: string): string | null;
    findUser(db: Db, cookieHeader?: string): Promise<Row | null>;
};
export const { createBank } = require('../../server/bank') as { createBank(db: Db): Bank };
export const { GAMES, createSettings } = require('../../server/settings') as {
    GAMES: Record<string, { title: string; bets: [number, number] | null }>;
    createSettings(db: Db): Settings;
};
export const { createRealtime } = require('../../server/realtime') as { createRealtime(db: Db, options: Row): Realtime };
export const { createRewards } = require('../../server/rewards') as {
    createRewards(db: Db, bank: Bank, settings: Settings): {
        state(userId: string): Promise<Row>;
        spin(userId: string, id: string): Promise<Row>;
        chips(userId: string, id: string, amount: number): Promise<Row>;
    };
};
export const { createStepGames } = require('../../server/stepGames') as { createStepGames(db: Db, bank: Bank): any };
export const { createSkyBuilder } = require('../../server/skyBuilder') as { createSkyBuilder(db: Db, bank: Bank): any };
export const { createReports, readRange } = require('../../server/reports') as {
    createReports(db: Db): { summary(range: Range): Promise<Row>; days(range: Range): Promise<Row[]>; csv(name: string, range: Range): Promise<string> };
    readRange(query: Row): Range;
};
export const totp = require('../../server/totp') as {
    newSecret(): string;
    findStep(secret: string, code: string): number | null;
    uri(secret: string, name: string): string;
};
export const { qrCode } = require('../../server/qr') as { qrCode(text: string): string[] };
export const fairness: any = require('../../server/fairness');
export const coinFlip: any = require('../../server/coinFlip');

export const REWARDS: any = require('../../games/rewardRules').REWARDS;
export const LIMBO: any = require('../../games/limboRules').LIMBO;
export const GEM_TEMPLE: any = require('../../games/gemTempleRules').GEM_TEMPLE;
export const SKY_BUILDER: any = require('../../games/skyBuilderRules').SKY_BUILDER;
export const STEP_GAMES: any = require('../../games/stepRules').STEP_GAMES;
export const INSTANT_GAMES: any = require('../../games/instantRules').INSTANT_GAMES;
