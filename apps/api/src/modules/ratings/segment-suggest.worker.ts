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
import { SegmentSuggestService } from './segment-suggest.js';

const queue = 'reziproq-segment-suggest';

/**
 * K2-e.4b (BZ-01, MA-01, E-K2-23): vierteljährlich am 1. um 06:00 in Berlin „Segment vorschlagen“
 * für alle Käufer ohne Demo-Mandanten (E-K2-11; dort liegt der Vorschlag im Seed). In Tests gibt es
 * keinen Job.
 */
@Injectable()
export class SegmentSuggestWorker implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(SegmentSuggestWorker.name);
  private boss: PgBoss | undefined;

  constructor(@Inject(SegmentSuggestService) private readonly suggest: SegmentSuggestService) {}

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
    await boss.work(queue, { batchSize: 1 }, () => this.suggest.runQuarterly());
    await boss.schedule(queue, '0 6 1 1,4,7,10 *', {}, { tz: 'Europe/Berlin' });
    this.boss = boss;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.boss?.stop();
  }
}
