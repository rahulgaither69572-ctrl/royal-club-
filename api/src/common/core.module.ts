// The parts that every other module uses
import { Global, Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { createBank, createRealtime, createSettings } from '../domain';
import type { Db, Settings } from '../domain';
import { RateLimits } from './rate-limits';
import { BANK, DB, OPTIONS, REALTIME, SETTINGS } from './tokens';
import type { ServerOptions } from './tokens';

@Global()
@Module({})
export class CoreModule {
    static with(db: Db, options: ServerOptions): DynamicModule {
        return {
            module: CoreModule,
            providers: [
                { provide: DB, useValue: db },
                { provide: OPTIONS, useValue: options },
                { provide: BANK, useFactory: () => createBank(db) },
                {
                    provide: SETTINGS,
                    useFactory: async () => {
                        const settings = createSettings(db);
                        await settings.load();
                        return settings;
                    }
                },
                {
                    provide: REALTIME, inject: [SETTINGS],
                    useFactory: (settings: Settings) => createRealtime(db, { settings, timing: options.timing, decks: options.decks })
                },
                RateLimits
            ],
            exports: [DB, OPTIONS, BANK, SETTINGS, REALTIME, RateLimits]
        };
    }
}
