import { Body, Controller, Get, Inject, Module, UseGuards } from '@nestjs/common';
import { PlayerGuard } from '../auth/player.guard';
import { PostOk, UserId } from '../common/http';
import { BANK, DB, SETTINGS } from '../common/tokens';
import { ApiError, createRewards, isUuid, REWARDS } from '../domain';
import type { Bank, Db, Row, Settings } from '../domain';

// Daily spin and free chips
@Controller('api/rewards')
@UseGuards(PlayerGuard)
export class RewardsController {
    private readonly rewards: ReturnType<typeof createRewards>;
    constructor(@Inject(DB) db: Db, @Inject(BANK) bank: Bank, @Inject(SETTINGS) settings: Settings) { this.rewards = createRewards(db, bank, settings); }

    @Get()
    state(@UserId() userId: string) { return this.rewards.state(userId); }

    @PostOk('spin')
    spin(@UserId() userId: string, @Body() { id }: Row = {}) {
        if (!isUuid(id)) throw new ApiError(400, 'Galat request.');
        return this.rewards.spin(userId, id);
    }

    @PostOk('chips')
    chips(@UserId() userId: string, @Body() { id, amount }: Row = {}) {
        if (!isUuid(id) || !REWARDS.CHIPS.includes(amount)) throw new ApiError(400, 'Galat request.');
        return this.rewards.chips(userId, id, amount);
    }
}

@Module({ controllers: [RewardsController] })
export class RewardsModule {}
