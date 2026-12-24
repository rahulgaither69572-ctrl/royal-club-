import { Body, Controller, Get, Inject, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Admin, PostOk } from '../common/http';
import type { AdminRequest } from '../common/http';
import type { Row } from '../domain';
import { AdminAccounts, AdminGuard, SecondFactorGuard } from './accounts.service';
import { Needs } from './roles';

@Controller('api/admin')
export class AdminSessionController {
    constructor(@Inject(AdminAccounts) private readonly accounts: AdminAccounts) {}

    @Get('session')
    session(@Req() req: Request) { return this.accounts.session(req); }

    @PostOk('setup')
    setup(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: Row = {}) { return this.accounts.setup(body, req.ip!, res); }

    @PostOk('login')
    login(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: Row = {}) { return this.accounts.login(body, req.ip!, res); }

    @PostOk('logout')
    logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.accounts.logout(req, res); }

    @PostOk('2fa/start')
    @UseGuards(AdminGuard)
    start(@Admin() admin: Row, @Body() body: Row = {}) { return this.accounts.startSecondFactor(admin, body.code); }

    @PostOk('2fa/enable')
    @UseGuards(AdminGuard)
    enable(@Req() req: AdminRequest, @Body() body: Row = {}) { return this.accounts.enableSecondFactor(req, body.code); }

    @Get('security')
    @Needs('support')
    @UseGuards(AdminGuard, SecondFactorGuard)
    security(@Admin() admin: Row) { return this.accounts.backupCodesLeft(admin); }
}
