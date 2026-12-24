// Puts the server together: the API, the live connections and the public files
import 'reflect-metadata';
import path from 'node:path';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { IoAdapter } from '@nestjs/platform-socket.io';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { AdminAccounts } from './admin/accounts.service';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { CoreModule } from './common/core.module';
import { ErrorFilter } from './common/http';
import { REALTIME } from './common/tokens';
import type { ServerOptions } from './common/tokens';
import { ApiError } from './domain';
import type { Db, Realtime } from './domain';
import { GamesModule } from './games/games.module';
import { RealtimeModule } from './realtime/realtime.module';
import { RewardsModule } from './rewards/rewards.module';

const ROOT = path.join(__dirname, '..', '..');

@Module({})
class AppModule {}

export async function createServer(db: Db, options: ServerOptions) {
    const app = await NestFactory.create<NestExpressApplication>(
        { module: AppModule, imports: [CoreModule.with(db, options), AuthModule, GamesModule, RewardsModule, RealtimeModule, AdminModule] },
        { bodyParser: false, forceCloseConnections: true, abortOnError: false, logger: ['error', 'warn'] });
    app.useWebSocketAdapter(new IoAdapter(app));
    app.useGlobalFilters(new ErrorFilter());
    app.disable('x-powered-by');
    // Number of proxies in front of the server, so that req.ip is the player's address
    if (options.trustProxy) app.set('trust proxy', Number(options.trustProxy));

    app.use((req: Request, res: Response, next: NextFunction) => {
        res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
        next();
    });
    app.use('/api', (req: Request, res: Response, next: NextFunction) => {
        res.set('Cache-Control', 'no-store');
        // Browsers cannot send JSON to another site without its permission, which blocks forged requests
        if (req.method !== 'GET' && !req.is('application/json')) throw new ApiError(415, 'JSON request chahiye.');
        next();
    }, express.json({ limit: '10kb' }));

    // Only these files are public. Never serve the whole folder: it holds server code and data.
    app.use('/js', express.static(path.join(ROOT, 'js')));
    app.use('/games', express.static(path.join(ROOT, 'games')));
    app.use('/admin', (req: Request, res: Response, next: NextFunction) => {
        res.set({
            'Content-Security-Policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; form-action 'self'",
            'X-Robots-Tag': 'noindex'
        });
        next();
    }, express.static(path.join(ROOT, 'admin')));
    const pages = app.getHttpAdapter().getInstance() as express.Express;
    pages.get('/style.css', (req, res) => res.sendFile('style.css', { root: ROOT }));
    pages.get(['/', '/index.html'], (req, res) => res.sendFile('index.html', { root: ROOT }));

    await app.init();
    const accounts = app.get(AdminAccounts, { strict: false });
    return {
        app,
        realtime: app.get<Realtime>(REALTIME, { strict: false }),
        openAdminSetup: (always: boolean) => accounts.openSetup(always)
    };
}
