// Names under which NestJS hands out the parts that are not classes
export const DB = Symbol('database');
export const BANK = Symbol('bank');
export const SETTINGS = Symbol('game settings');
export const REALTIME = Symbol('tables and live games');
export const OPTIONS = Symbol('server options');

export interface ServerOptions {
    secureCookies: boolean;
    trustProxy?: string;
    redisUrl?: string;
    timing?: unknown; // for tests: shorter turns
    decks?: unknown;  // for tests: chosen cards
}
