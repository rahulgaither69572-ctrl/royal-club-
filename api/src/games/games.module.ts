import { Body, Controller, Get, Inject, Module, Query, UseGuards } from '@nestjs/common';
import { PlayerGuard } from '../auth/player.guard';
import { PostOk, UserId } from '../common/http';
import { SETTINGS } from '../common/tokens';
import { ApiError, fairness, GAMES, INSTANT_GAMES, STEP_GAMES } from '../domain';
import type { Row, Settings } from '../domain';
import { Bets } from './bets.service';
import { InstantController } from './instant.controller';
import { SkyBuilderController, StepGamesController } from './rounds.controller';

// Which games are open and their largest bets, and what players may know of the club's settings
@Controller('api/games')
export class GameListController {
    constructor(@Inject(SETTINGS) private readonly settings: Settings) {}
    @Get()
    list() { return { games: this.settings.list(), club: this.settings.club() }; }
}

// Games that use the player's seeds. A pair of seeds is shared by all of them
const seedGame = (value: any): string => (['gem_temple', 'sky_builder', 'dice'].includes(value) || STEP_GAMES.has(value) || INSTANT_GAMES.has(value) ? value : 'limbo');

@Controller('api/fair')
@UseGuards(PlayerGuard)
export class FairController {
    constructor(@Inject(Bets) private readonly bets: Bets) {}

    @Get()
    describe(@UserId() userId: string, @Query('game') game: unknown) {
        return this.bets.withPlayerLock(userId, tx => fairness.describe(tx, userId, seedGame(game)));
    }

    @PostOk('rotate')
    rotate(@UserId() userId: string, @Body() { clientSeed, game }: Row = {}) {
        if (!fairness.isValidClientSeed(clientSeed)) throw new ApiError(400, 'Client seed 1-64 letters, numbers, _ ya - ka ho.');
        return this.bets.withPlayerLock(userId, async tx => {
            const open = await fairness.rotate(tx, userId, clientSeed);
            if (open) throw new ApiError(409, `Pehle apna chalu ${GAMES[open].title} round poora karein, phir seeds badlein.`);
            return fairness.describe(tx, userId, seedGame(game));
        });
    }
}

@Module({ controllers: [GameListController, InstantController, StepGamesController, SkyBuilderController, FairController], providers: [Bets] })
export class GamesModule {}
