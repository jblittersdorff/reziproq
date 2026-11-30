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
import { MandateDeriveService } from './mandate-derive.js';

const queue = 'reziproq-mandate-derive';

/**
 * K2-g.1b (MD-01, MA-01, E-K2-52): täglich um 06:00 in Berlin „Mandat ableiten“ für alle Käufer ohne
 * Demo-Mandanten (deren Lauf startet die Regie). In Tests gibt es keinen Job.
 */
@Injectable()
export class MandateDeriveWorker implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(MandateDeriveWorker.name);
  private boss: PgBoss | undefined;

  constructor(@Inject(MandateDeriveService) private readonly prepare: MandateDeriveService) {}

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
    await boss.work(queue, { batchSize: 1 }, () => this.prepare.runDaily());
    await boss.schedule(queue, '0 6 * * *', {}, { tz: 'Europe/Berlin' });
    this.boss = boss;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.boss?.stop();
  }
}
