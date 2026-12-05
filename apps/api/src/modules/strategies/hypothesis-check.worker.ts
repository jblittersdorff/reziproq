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
import { HypothesisCheckService } from './hypothesis-check.service.js';

const queue = 'reziproq-hypothesis-check';

/**
 * WT-01 Ablauf (K8-a.2): täglich um 06:00 in Berlin prüft `hypothesis.check_assumptions` die
 * Annahmen und `goal.watch` die Ziele der geltenden Strategien aller Käufer (der Lauf der
 * Demo-Mandanten startet mit der Regie). In Tests gibt es keinen Job.
 */
@Injectable()
export class HypothesisCheckWorker implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(HypothesisCheckWorker.name);
  private boss: PgBoss | undefined;

  constructor(@Inject(HypothesisCheckService) private readonly checks: HypothesisCheckService) {}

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
    await boss.work(queue, { batchSize: 1 }, () => this.checks.runDaily());
    await boss.schedule(queue, '0 6 * * *', {}, { tz: 'Europe/Berlin' });
    this.boss = boss;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.boss?.stop();
  }
}
