// Admin API. It shows players, chips and finished games. On purpose it has no way to see the cards or seeds of a
// running game, or to change a result.
import { Module } from '@nestjs/common';
import { AdminAccounts } from './accounts.service';
import { AdminOverviewController } from './overview.controller';
import { AdminPlayersController } from './players.controller';
import { AdminSessionController } from './session.controller';

@Module({ controllers: [AdminSessionController, AdminPlayersController, AdminOverviewController], providers: [AdminAccounts] })
export class AdminModule {}
