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
import { ValueReportService } from './value-report.service.js';

const queue = 'reziproq-value-report';

/**
 * WB-01 (K4-f.1, E-K4-31): täglich um 06:00 in Berlin den Wertbericht entwerfen oder fortschreiben,
 * für alle Käufer ohne Demo-Mandanten (deren Lauf startet die Regie). In Tests gibt es keinen Job.
 */
@Injectable()
export class ValueReportWorker implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(ValueReportWorker.name);
  private boss: PgBoss | undefined;

  constructor(@Inject(ValueReportService) private readonly reports: ValueReportService) {}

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
    await boss.work(queue, { batchSize: 1 }, () => this.reports.runDaily());
    await boss.schedule(queue, '0 6 * * *', {}, { tz: 'Europe/Berlin' });
    this.boss = boss;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.boss?.stop();
  }
}
