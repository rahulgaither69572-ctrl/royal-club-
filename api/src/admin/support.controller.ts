// The team's side of the conversations with players
import { Body, Controller, Get, Inject, Param, Query, UseGuards } from '@nestjs/common';
import { Admin, PostOk } from '../common/http';
import { DB } from '../common/tokens';
import type { Db, Row } from '../domain';
import { Support } from '../support/support.service';
import { AdminAccounts, AdminGuard, SecondFactorGuard } from './accounts.service';
import { findPlayer } from './pages';
import { Needs } from './roles';

@Controller('api/admin/support')
@UseGuards(AdminGuard, SecondFactorGuard)
@Needs('support')
export class AdminSupportController {
    constructor(@Inject(DB) private readonly db: Db, @Inject(Support) private readonly support: Support, @Inject(AdminAccounts) private readonly accounts: AdminAccounts) {}

    @Get()
    async list(@Query() query: Row) { return { waiting: await this.support.waiting(), rows: await this.support.threads(query.all !== '1') }; }

    @Get(':playerId')
    async one(@Param('playerId') playerId: string) {
        const user = await findPlayer(this.db, playerId);
        const { rows } = await this.db.query('SELECT waiting FROM support_threads WHERE user_id = $1', [user.id]);
        return { playerId: user.player_id, username: user.username, status: user.status, waiting: !!rows[0]?.waiting, messages: await this.support.messages(user.id) };
    }

    @PostOk(':playerId')
    async answer(@Admin() admin: Row, @Param('playerId') playerId: string, @Body() body: Row = {}) {
        const user = await findPlayer(this.db, playerId);
        await this.support.write(user.id, admin.id, body.text); // the message itself says who wrote it, so it is not logged again
        return this.one(playerId);
    }

    @PostOk(':playerId/done')
    async done(@Admin() admin: Row, @Param('playerId') playerId: string, @Body() body: Row = {}) {
        const user = await findPlayer(this.db, playerId);
        await this.support.done(user.id, body.lastId);
        await this.accounts.log(this.db, admin.id, 'support_done', user.id);
        return this.one(playerId);
    }
}
