// Games with rounds that go on over several requests and are kept in the database
import { Body, Controller, Get, Inject, Param, UseGuards } from '@nestjs/common';
import { PlayerGuard } from '../auth/player.guard';
import { PostOk, UserId } from '../common/http';
import { BANK, DB } from '../common/tokens';
import { ApiError, createSkyBuilder, createStepGames, isUuid, SKY_BUILDER, STEP_GAMES } from '../domain';
import type { Bank, Db, Row } from '../domain';
import { badBet, Bets, noChips, noRound } from './bets.service';
import { isAmount } from './instant.controller';

// Mines, Chicken Road, Tower Rush and Balloon Mania
@Controller('api/games/rounds/:game')
@UseGuards(PlayerGuard)
export class StepGamesController {
    private readonly steps: any;
    constructor(@Inject(DB) db: Db, @Inject(BANK) bank: Bank, @Inject(Bets) private readonly bets: Bets) { this.steps = createStepGames(db, bank); }

    private rules(game: string) {
        if (!STEP_GAMES.has(game)) throw new ApiError(404, 'Yeh game nahi mila.');
        return STEP_GAMES[game];
    }

    @Get()
    async open(@UserId() userId: string, @Param('game') game: string) {
        this.rules(game);
        return { round: await this.steps.open(userId, game) };
    }

    @PostOk('start')
    async start(@UserId() userId: string, @Param('game') game: string, @Body() { id, amount, option, choice }: Row = {}) {
        const rules = this.rules(game);
        if (!isUuid(id) || !isAmount(amount) || !rules.isOption(option) || (choice !== null && !rules.isChoice(choice, [], option))) throw badBet();
        this.bets.check(game, amount);
        const played = await this.steps.start(userId, game, { id, amount, option, choice });
        if (!played) throw noChips();
        return played;
    }

    @PostOk('step')
    async step(@UserId() userId: string, @Param('game') game: string, @Body() { id, steps: seen, choice }: Row = {}) {
        this.rules(game);
        const played = isUuid(id) && Number.isInteger(seen) ? await this.steps.step(userId, game, { id, steps: seen, choice }) : null;
        if (played === undefined) throw new ApiError(400, 'Yeh nahi chun sakte.');
        if (!played) throw noRound();
        return played;
    }

    @PostOk('cash-out')
    async cashOut(@UserId() userId: string, @Param('game') game: string, @Body() { id }: Row = {}) {
        this.rules(game);
        const played = isUuid(id) && await this.steps.cashOut(userId, game, id);
        if (!played) throw noRound();
        return played;
    }
}

@Controller('api/games/sky-builder')
@UseGuards(PlayerGuard)
export class SkyBuilderController {
    private readonly sky: any;
    constructor(@Inject(DB) db: Db, @Inject(BANK) bank: Bank, @Inject(Bets) private readonly bets: Bets) { this.sky = createSkyBuilder(db, bank); }

    @Get()
    overview(@UserId() userId: string) { return this.sky.overview(userId); }

    @PostOk('start')
    async start(@UserId() userId: string, @Body() { id, amount, boost, bonus }: Row = {}) {
        if (!isUuid(id) || typeof boost !== 'boolean' || typeof bonus !== 'boolean' || !Number.isInteger(amount)
            || amount < SKY_BUILDER.MIN_BET || amount > SKY_BUILDER.MAX_BET) throw badBet();
        this.bets.check('sky_builder', amount);
        const played = await this.sky.start(userId, { id, amount, boost, bonus });
        if (!played) throw noChips();
        return played;
    }

    @PostOk('build')
    async build(@UserId() userId: string, @Body() { id, floors }: Row = {}) {
        const played = isUuid(id) && Number.isInteger(floors) && await this.sky.build(userId, id, floors);
        if (!played) throw noRound();
        return played;
    }

    @PostOk('cash-out')
    async cashOut(@UserId() userId: string, @Body() { id }: Row = {}) {
        const played = isUuid(id) && await this.sky.cashOut(userId, id);
        if (!played) throw noRound();
        return played;
    }
}
