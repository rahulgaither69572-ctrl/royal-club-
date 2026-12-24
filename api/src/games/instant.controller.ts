// Games that are over after one request
import { Body, Controller, Get, Inject, Param, UseGuards } from '@nestjs/common';
import { PlayerGuard } from '../auth/player.guard';
import { PostOk, UserId } from '../common/http';
import { ApiError, coinFlip, fairness, GEM_TEMPLE, INSTANT_GAMES, isUuid, LIMBO, STEP_GAMES } from '../domain';
import type { Row } from '../domain';
import { badBet, Bets } from './bets.service';

export const isAmount = (amount: unknown): amount is number => Number.isInteger(amount) && (amount as number) >= STEP_GAMES.MIN_BET && (amount as number) <= STEP_GAMES.MAX_BET;

@Controller('api/games')
@UseGuards(PlayerGuard)
export class InstantController {
    constructor(@Inject(Bets) private readonly bets: Bets) {}

    @PostOk('coin-flip')
    async coin(@UserId() userId: string, @Body() { id, side, amount }: Row = {}) {
        if (!isUuid(id) || !coinFlip.isValidBet(side, amount)) throw badBet();
        this.bets.check('coin_flip', amount);
        const { detail, balance } = await this.bets.play(id, 'coin_flip', userId, amount, () => coinFlip.flip(side, amount));
        return { side: detail.side, amount: detail.amount, result: detail.result, payout: detail.payout, balance };
    }

    // target is in hundredths: 200 means 2.00x
    @PostOk('limbo')
    async limbo(@UserId() userId: string, @Body() { id, target, amount }: Row = {}) {
        if (!isUuid(id) || !Number.isInteger(amount) || amount < 10 || amount > 5000
            || !Number.isInteger(target) || target < LIMBO.MIN_TARGET || target > LIMBO.MAX_TARGET) throw badBet();
        this.bets.check('limbo', amount);
        // Payouts are whole chips, so a tiny bet on a tiny target could win nothing at all
        if (LIMBO.payout(amount, target) <= amount) throw new ApiError(400, 'Is target par jeet 1 chip se kam hai. Target ya bet badhayein.');
        const round: Row = await this.bets.playFair(id, 'limbo', userId, amount, ({ serverSeed, clientSeed, nonce }) => {
            const result = LIMBO.resultFromHash(fairness.sha256(LIMBO.roundText(serverSeed, clientSeed, nonce)));
            return { result, target, amount, payout: result >= target ? LIMBO.payout(amount, target) : 0 };
        });
        return { target: round.target, amount: round.amount, result: round.result, payout: round.payout, nonce: round.nonce, balance: round.balance };
    }

    @PostOk('gem-temple')
    async gemTemple(@UserId() userId: string, @Body() { id, amount, extra }: Row = {}) {
        if (!isUuid(id) || typeof extra !== 'boolean' || !Number.isInteger(amount) || amount % GEM_TEMPLE.MIN_BET !== 0
            || amount < GEM_TEMPLE.MIN_BET || amount > GEM_TEMPLE.MAX_BET) throw badBet();
        this.bets.check('gem_temple', amount);
        const cost = GEM_TEMPLE.cost(amount, extra);
        return this.bets.playFair(id, 'gem_temple', userId, cost, ({ serverSeed, clientSeed, nonce }) => (
            { amount, extra, cost, ...GEM_TEMPLE.play(serverSeed, clientSeed, nonce, amount, extra, fairness.sha256) }));
    }

    @PostOk('dice')
    async dice(@UserId() userId: string, @Body() { id, amount, target, over }: Row = {}) {
        if (!isUuid(id) || !isAmount(amount) || typeof over !== 'boolean' || !Number.isInteger(target) || target < 2 || target > 98) throw badBet();
        this.bets.check('dice', amount);
        const prize = STEP_GAMES.payout(amount, STEP_GAMES.dice.multiplier(target, over));
        if (prize <= amount) throw new ApiError(400, 'Itne bade chance par jeet 1 chip se kam hai. Chance kam ya bet zyada karein.');
        return this.bets.playFair(id, 'dice', userId, amount, seeds => {
            const result = STEP_GAMES.dice.roll(seeds, fairness.sha256);
            return { amount, target, over, result, payout: STEP_GAMES.dice.wins(result, target, over) ? prize : 0 };
        });
    }

    // Andar Bahar, Fortune Gems, Wheel Out and Scratch & Win
    @PostOk('play/:game')
    async play(@UserId() userId: string, @Param('game') game: string, @Body() body: Row = {}) {
        if (!INSTANT_GAMES.has(game)) throw new ApiError(404, 'Yeh game nahi mila.');
        const bet = isUuid(body.id) && INSTANT_GAMES[game].parse(body);
        if (!bet) throw badBet();
        this.bets.check(game, bet.amount);
        return this.bets.playFair(body.id, game, userId, bet.amount, seeds => {
            const result = INSTANT_GAMES.play(game, seeds, bet, fairness.sha256);
            // In Andar Bahar the bet belongs to the joker that was shown. Throwing here undoes everything
            if (bet.joker !== undefined && bet.joker !== result.joker) throw new ApiError(409, 'Joker badal gaya hai. Naya joker dekhkar dobara Deal karein.');
            return { ...bet, ...result };
        });
    }

    // The joker of the player's next round. It says nothing about the cards after it
    @Get('andar-bahar')
    joker(@UserId() userId: string) {
        return this.bets.withPlayerLock(userId, tx => fairness.peek(tx, userId, (serverSeed: string, clientSeed: string, nonce: number) => (
            { joker: INSTANT_GAMES.andar_bahar.joker(INSTANT_GAMES.random('andar_bahar', { serverSeed, clientSeed, nonce }, fairness.sha256)) })));
    }
}
