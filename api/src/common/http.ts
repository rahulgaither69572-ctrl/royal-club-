import { applyDecorators, Catch, createParamDecorator, HttpCode, HttpException, Post } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter, ExecutionContext } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiError } from '../domain';
import type { Row } from '../domain';

export type PlayerRequest = Request & { user: Row };
export type AdminRequest = Request & { admin: Row };

// NestJS answers a POST with 201. Here only creating an account does
export const PostOk = (path: string) => applyDecorators(Post(path), HttpCode(200));

// The logged-in player's id. Needs PlayerGuard
export const UserId = createParamDecorator((_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<PlayerRequest>().user.id as string);
// The logged-in admin. Needs AdminGuard
export const Admin = createParamDecorator((_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<AdminRequest>().admin);

// Every error leaves as { error: message }. Only messages written for the user are shown
@Catch()
export class ErrorFilter implements ExceptionFilter {
    catch(err: any, host: ArgumentsHost) {
        const res = host.switchToHttp().getResponse<Response>();
        const status: number = err instanceof HttpException ? err.getStatus() : err?.status || 500;
        if (status >= 500) console.error(err);
        if (res.headersSent) return void res.end();
        const message = err instanceof ApiError ? err.message
            : status === 404 ? 'Not found' : status < 500 ? 'Galat request.' : 'Server mein dikkat hai. Thodi der baad try karein.';
        res.status(status).json({ error: message });
    }
}
