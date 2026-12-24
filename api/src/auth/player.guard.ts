import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { DB } from '../common/tokens';
import type { PlayerRequest } from '../common/http';
import { ApiError, findUser } from '../domain';
import type { Db } from '../domain';

// Lets only logged-in players through
@Injectable()
export class PlayerGuard implements CanActivate {
    constructor(@Inject(DB) private readonly db: Db) {}

    async canActivate(context: ExecutionContext) {
        const req = context.switchToHttp().getRequest<PlayerRequest>();
        const user = await findUser(this.db, req.headers.cookie);
        if (!user) throw new ApiError(401, 'Pehle login karein.');
        req.user = user;
        return true;
    }
}
