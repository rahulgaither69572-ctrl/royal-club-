// Dashboard, reports, the admin log and the settings of the games
import { Body, Controller, Get, Inject, Param, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { Admin, PostOk } from '../common/http';
import { DB, REALTIME, SETTINGS } from '../common/tokens';
import { ApiError, createReports, GAMES, readRange, text } from '../domain';
import type { Db, Realtime, Row, Settings } from '../domain';
import { AdminAccounts, AdminGuard, SecondFactorGuard } from './accounts.service';
import { Support } from '../support/support.service';
import { before, page, PAGE, readReason } from './pages';
import { Needs } from './roles';

@Controller('api/admin')
@UseGuards(AdminGuard, SecondFactorGuard)
export class AdminOverviewController {
    private readonly reports: ReturnType<typeof createReports>;
    constructor(@Inject(DB) private readonly db: Db, @Inject(REALTIME) private readonly realtime: Realtime,
        @Inject(SETTINGS) private readonly settings: Settings, @Inject(AdminAccounts) private readonly accounts: AdminAccounts, @Inject(Support) private readonly support: Support) {
        this.reports = createReports(db);
    }

    @Get('dashboard')
    @Needs('manager')
    async dashboard() {
        const users = (await this.db.query(
            `SELECT count(*) AS total, count(*) FILTER (WHERE created_at > now() - interval '1 day') AS fresh,
                    count(*) FILTER (WHERE status = 'blocked') AS blocked, coalesce(sum(balance), 0) AS chips FROM users`)).rows[0];
        const games = (await this.db.query(
            `SELECT h.game, count(DISTINCT h.id) AS rounds, count(DISTINCT l.user_id) AS players, -coalesce(sum(l.amount), 0) AS house
             FROM hands h LEFT JOIN ledger l ON l.hand_id = h.id
             WHERE h.status = 'done' AND h.created_at > now() - interval '1 day' GROUP BY h.game ORDER BY rounds DESC`)).rows;
        const today = new Date().toISOString().slice(0, 10);
        const weekAgo = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
        const days = await this.reports.days(readRange({ from: weekAgo, to: today }));
        const { maintenance, register } = this.settings.club();
        return {
            maintenance, register, waiting: await this.support.waiting(), closed: this.settings.list().filter(g => !g.open).map(g => g.title),
            days: days.map(d => ({ day: d.day, house: d.house, bet: d.bet, players: d.players })),
            users: { total: Number(users.total), fresh: Number(users.fresh), blocked: Number(users.blocked), chips: Number(users.chips) },
            games: games.map(g => ({ game: g.game, rounds: Number(g.rounds), players: Number(g.players), house: Number(g.house) })),
            live: this.realtime.overview()
        };
    }

    @Get('reports')
    @Needs('manager')
    report(@Query() query: Row) { return this.reports.summary(readRange(query)); }

    @Get('reports/:name.csv')
    @Needs('manager')
    async csv(@Admin() admin: Row, @Param('name') name: string, @Query() query: Row, @Res() res: Response) {
        const range = readRange(query);
        const file = await this.reports.csv(name, range);
        await this.accounts.log(this.db, admin.id, 'export', null, { file: name, from: range.from, to: range.to }); // it holds player data
        res.attachment(`royal-club-${name}-${range.from}-${range.to}.csv`).type('text/csv').send(file);
    }

    @Get('log')
    async log(@Query() query: Row) {
        const { rows } = await this.db.query(
            `SELECT g.*, a.username AS admin, u.player_id FROM admin_log g JOIN admins a ON a.id = g.admin_id LEFT JOIN users u ON u.id = g.user_id
             WHERE g.id < $1 AND ($2 = '' OR a.username = $2) AND ($3 = '' OR g.action = $3) ORDER BY g.id DESC LIMIT ${PAGE + 1}`,
            [before(query), text(query.admin), text(query.action)]);
        return page(rows, g => ({ at: g.created_at, admin: g.admin, action: g.action, playerId: g.player_id, detail: g.detail }));
    }

    @Get('games')
    @Needs('manager')
    games() { return { games: this.settings.list() }; }

    // Managers see them, only owners change them
    @Get('club')
    @Needs('manager')
    club() { return { club: this.settings.club() }; }

    @PostOk('club')
    async setClub(@Admin() admin: Row, @Body() body: Row = {}) {
        const reason = readReason(body);
        await this.settings.setClub(body, (tx, changes) => this.accounts.log(tx, admin.id, 'club', null, { changes, reason }));
        return this.club();
    }

    @PostOk('games/:game')
    @Needs('manager')
    async setGame(@Admin() admin: Row, @Param('game') game: string, @Body() body: Row = {}) {
        if (!Object.hasOwn(GAMES, game)) throw new ApiError(404, 'Yeh game nahi mila.');
        const reason = readReason(body);
        const { open } = body;
        const maxBet = GAMES[game].bets ? body.maxBet : 0;
        const [least, most] = GAMES[game].bets || [0, 0];
        if (typeof open !== 'boolean' || !Number.isInteger(maxBet) || maxBet < least || maxBet > most) {
            throw new ApiError(400, `Sabse badi bet ₹${least} se ₹${most.toLocaleString('en-IN')} ke beech rakhein.`);
        }
        await this.settings.set(game, { open, maxBet }, tx => this.accounts.log(tx, admin.id, 'game', null, { game: GAMES[game].title, open, maxBet, reason }));
        return this.games();
    }
}
