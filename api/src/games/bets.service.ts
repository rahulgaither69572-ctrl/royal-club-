// What all games played by request have in common
import { Inject, Injectable } from '@nestjs/common';
import { BANK, DB, SETTINGS } from '../common/tokens';
import { ApiError, fairness } from '../domain';
import type { Bank, Db, Row, Settings, Tx } from '../domain';

export interface Seeds { serverSeed: string; clientSeed: string; nonce: number }
export const badBet = () => new ApiError(400, 'Galat bet.');
export const noChips = () => new ApiError(400, 'Itne chips nahi hain.');
export const noRound = () => new ApiError(404, 'Yeh round nahi mila.');

@Injectable()
export class Bets {
    constructor(@Inject(DB) private readonly db: Db, @Inject(BANK) private readonly bank: Bank, @Inject(SETTINGS) private readonly settings: Settings) {}

    // An admin may have closed the game or lowered its largest bet
    check(game: string, amount: number) {
        const refusal = this.settings.refusal(game, amount);
        if (refusal) throw new ApiError(403, refusal);
    }

    // Takes the bet, decides the round and pays, all or nothing. The same id again returns the first result
    async play(id: string, game: string, userId: string, cost: number, decide: (tx: Tx) => Row | Promise<Row>) {
        const played = await this.bank.playInstant(id, game, userId, cost, decide);
        if (!played) throw noChips();
        return played;
    }

    // The same, decided by the player's seeds. The seed and player ids stay on the server
    async playFair(id: string, game: string, userId: string, cost: number, decide: (seeds: Seeds) => Row) {
        const { detail, balance } = await this.play(id, game, userId, cost, tx => fairness.playRound(tx, userId,
            (serverSeed: string, clientSeed: string, nonce: number) => decide({ serverSeed, clientSeed, nonce })));
        const { seed, player, ...round } = detail;
        return { ...round, balance };
    }

    withPlayerLock<T>(userId: string, fn: (tx: Tx) => Promise<T>) {
        return this.db.tx(async tx => {
            await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
            return fn(tx);
        });
    }
}
