// Messages of a player to the team
import { Body, Controller, Get, Inject, Module, UseGuards } from '@nestjs/common';
import { PlayerGuard } from '../auth/player.guard';
import { PostOk, UserId } from '../common/http';
import { RateLimits } from '../common/rate-limits';
import type { Limiter } from '../common/rate-limits';
import type { Row } from '../domain';
import { Support } from './support.service';

@Controller('api/support')
@UseGuards(PlayerGuard)
export class SupportController {
    private readonly perPlayer: Limiter;
    constructor(@Inject(Support) private readonly support: Support, @Inject(RateLimits) limits: RateLimits) {
        this.perPlayer = limits.create('support', 20, 10 * 60000);
    }

    // Players see that the team answered, not who
    private async state(userId: string) {
        return { messages: (await this.support.messages(userId)).map(m => ({ id: m.id, at: m.at, mine: !m.admin, text: m.text })) };
    }

    @Get()
    async read(@UserId() userId: string) {
        await this.support.markRead(userId); // before reading: an answer that comes in between stays unread
        return this.state(userId);
    }

    @PostOk('')
    async write(@UserId() userId: string, @Body() body: Row = {}) {
        await this.perPlayer.hit(String(userId));
        await this.support.write(userId, null, body.text);
        return this.state(userId);
    }
}

@Module({ controllers: [SupportController], providers: [Support], exports: [Support] })
export class SupportModule {}
