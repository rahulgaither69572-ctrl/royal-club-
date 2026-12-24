// Puts the server together: the API, the live connections and the public files
import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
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
const WEB = path.join(ROOT, 'web', 'out'); // built by Next.js

// The built admin page has inline scripts of Next.js. Naming their hashes allows exactly these and nothing else
function hashInlineScripts(file: string) {
    if (!existsSync(file)) return '';
    return [...readFileSync(file, 'utf8').matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)]
        .map(([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`).join(' ');
}

@Module({})
class AppModule {}

export async function createServer(db: Db, options: ServerOptions) {
    const scriptHashes = hashInlineScripts(path.join(WEB, 'admin', 'index.html'));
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
            'Content-Security-Policy': `default-src 'self'; script-src 'self' ${scriptHashes}; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'`,
            'X-Robots-Tag': 'noindex'
        });
        next();
    });
    // The build made a small copy of every script
    app.use('/_next/static', (req: Request, res: Response, next: NextFunction) => {
        if (!/\.(js|css)$/.test(req.path)) return next();
        res.vary('Accept-Encoding');
        if (req.acceptsEncodings('gzip') && existsSync(path.join(WEB, '_next', 'static', `${req.path}.gz`))) {
            res.type(path.extname(req.path)).set('Content-Encoding', 'gzip');
            req.url = `${req.path}.gz`;
        }
        next();
    });
    app.use('/_next/static', express.static(path.join(WEB, '_next', 'static'), { immutable: true, maxAge: '1y' })); // names change with the content
    const pages = app.getHttpAdapter().getInstance() as express.Express;
    pages.get('/style.css', (req, res) => res.sendFile('style.css', { root: ROOT }));
    // Games are moving to web/ one by one; the others are still in play.html
    pages.get('/play/:game', (req, res) => {
        const built = path.join('play', path.basename(req.params.game), 'index.html');
        if (existsSync(path.join(WEB, built))) res.sendFile(built, { root: WEB });
        else res.sendFile('play.html', { root: ROOT });
    });
    app.use(express.static(WEB));

    await app.init();
    const accounts = app.get(AdminAccounts, { strict: false });
    return {
        app,
        realtime: app.get<Realtime>(REALTIME, { strict: false }),
        openAdminSetup: (always: boolean) => accounts.openSetup(always)
    };
}
