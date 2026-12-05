import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { jobsDatabaseUrl } from '@reziproq/db';
import { PgBoss } from 'pg-boss';
import { env } from '../../config/env.js';
import { MarketSignalsService } from './market-signals.service.js';

const queue = 'reziproq-market-signals';

/**
 * MS-01 (K6-e, E-K6-16): täglich um 06:00 in Berlin prüft `market.signal` die Quellen aller Käufer
 * (der Lauf der Demo-Mandanten startet mit der Regie). In Tests gibt es keinen Job.
 */
@Injectable()
export class MarketSignalsWorker implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(MarketSignalsWorker.name);
  private boss: PgBoss | undefined;

  constructor(@Inject(MarketSignalsService) private readonly signals: MarketSignalsService) {}

  async onModuleInit(): Promise<void> {
    if (env.NODE_ENV === 'test') return;
    const boss = new PgBoss({
      connectionString: jobsDatabaseUrl(),
      schema: 'pgboss',
      createSchema: false,
    });
    boss.on('error', (error) => {
      this.logger.error(error instanceof Error ? error.message : 'Unbekannter pg-boss-Fehler');
    });
    await boss.start();
    await boss.createQueue(queue, {
      expireInSeconds: 900,
      retryLimit: 3,
      retryDelay: 60,
      retryBackoff: true,
    });
    await boss.work(queue, { batchSize: 1 }, () => this.signals.runDaily());
    await boss.schedule(queue, '0 6 * * *', {}, { tz: 'Europe/Berlin' });
    this.boss = boss;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.boss?.stop();
  }
}
