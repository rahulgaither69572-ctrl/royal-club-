import { Body, Controller, Get, Inject, Module, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PostOk } from '../common/http';
import type { PlayerRequest } from '../common/http';
import type { Row } from '../domain';
import { SupportModule } from '../support/support.module';
import { Support } from '../support/support.service';
import { AuthService, publicUser } from './auth.service';
import { PlayerGuard } from './player.guard';

@Controller('api')
export class AuthController {
    constructor(@Inject(AuthService) private readonly auth: AuthService, @Inject(Support) private readonly support: Support) {}

    @Post('register')
    register(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: Row = {}) { return this.auth.register(body, req.ip!, res); }

    @PostOk('login')
    login(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: Row = {}) { return this.auth.login(body, req.ip!, res); }

    @PostOk('reset-password')
    reset(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: Row = {}) { return this.auth.resetPassword(body, req.ip!, res); }

    @PostOk('logout')
    logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.auth.logout(req.headers.cookie, res); }

    @Get('me')
    @UseGuards(PlayerGuard)
    async me(@Req() req: PlayerRequest) { return { user: publicUser(req.user), unread: await this.support.hasUnread(req.user.id) }; }
}

@Module({ imports: [SupportModule], controllers: [AuthController], providers: [AuthService] })
export class AuthModule {}
