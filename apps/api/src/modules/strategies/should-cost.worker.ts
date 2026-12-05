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
import { ShouldCostService } from './should-cost.service.js';

const queue = 'reziproq-should-cost';

/**
 * WZ-01 (K8-b.1): täglich um 06:00 in Berlin rechnet `cost.should_cost` die Soll-Kosten aller Käufer
 * (der Lauf der Demo-Mandanten startet mit der Regie). In Tests gibt es keinen Job.
 */
@Injectable()
export class ShouldCostWorker implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(ShouldCostWorker.name);
  private boss: PgBoss | undefined;

  constructor(@Inject(ShouldCostService) private readonly costs: ShouldCostService) {}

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
    await boss.work(queue, { batchSize: 1 }, () => this.costs.runDaily());
    await boss.schedule(queue, '0 6 * * *', {}, { tz: 'Europe/Berlin' });
    this.boss = boss;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.boss?.stop();
  }
}
