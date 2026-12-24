// Counts attempts per key: in Redis when REDIS_URL is set, so that the counts survive a restart, otherwise in memory
import { Inject, Injectable } from '@nestjs/common';
import type { OnApplicationShutdown, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { ApiError } from '../domain';
import { OPTIONS } from './tokens';
import type { ServerOptions } from './tokens';

export interface Limiter { hit(key: string): Promise<void>; clear(key: string): Promise<void> }

@Injectable()
export class RateLimits implements OnModuleDestroy, OnApplicationShutdown {
    private readonly redis: Redis | null = null;
    private readonly timers: NodeJS.Timeout[] = [];
    private failing = false;

    constructor(@Inject(OPTIONS) options: ServerOptions) {
        if (!options.redisUrl) return;
        // A command fails at once while Redis is away, and the count in memory is used. Logins must not hang or stop
        this.redis = new Redis(options.redisUrl, { enableOfflineQueue: false, maxRetriesPerRequest: 1, commandTimeout: 1000 });
        this.redis.on('ready', () => {
            this.failing = false;
            console.log('Redis is connected.');
        });
        this.redis.on('error', (err: Error) => {
            if (!this.failing) console.error('Redis is not reachable, attempts are counted in memory:', err.message);
            this.failing = true;
        });
    }

    create(name: string, max: number, windowMs: number): Limiter {
        const hits = new Map<string, { count: number; until: number }>();
        this.timers.push(setInterval(() => {
            const now = Date.now();
            for (const [key, h] of hits) if (h.until <= now) hits.delete(key);
        }, windowMs).unref());
        const inMemory = (key: string) => {
            const now = Date.now();
            let h = hits.get(key);
            if (!h || h.until <= now) hits.set(key, h = { count: 0, until: now + windowMs });
            return ++h.count;
        };
        const redisKey = (key: string) => `rc:limit:${name}:${key}`;
        return {
            hit: async key => {
                // Always counted here too, so a Redis that goes away does not reset the limit
                let count = inMemory(key);
                if (this.redis) {
                    try {
                        // Together, so a key can never stay without an end
                        const results = await this.redis.multi().set(redisKey(key), 0, 'PX', windowMs, 'NX').incr(redisKey(key)).exec();
                        count = Math.max(count, Number(results?.[1]?.[1]) || 0);
                    } catch { /* the count in memory is used */ }
                }
                if (count > max) throw new ApiError(429, 'Bahut zyada koshish ho gayi. Thodi der baad try karein.');
            },
            clear: async key => {
                hits.delete(key);
                if (this.redis) await this.redis.del(redisKey(key)).catch(() => {});
            }
        };
    }

    onModuleDestroy() { this.timers.forEach(clearInterval); }
    onApplicationShutdown() { this.redis?.disconnect(); }
}
