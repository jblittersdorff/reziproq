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
import { DeckService } from './deck.service.js';

const queue = 'reziproq-deck-build';

/**
 * DK-01 Schritt 1 (K3-d.3): alle 15 Minuten „Deck bauen“ für Termine nach der Frist der Beiträge,
 * ohne Demo-Mandanten (deren Lauf startet die Regie an jedem Haltepunkt). In Tests gibt es keinen Job.
 */
@Injectable()
export class DeckBuildWorker implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(DeckBuildWorker.name);
  private boss: PgBoss | undefined;

  constructor(@Inject(DeckService) private readonly decks: DeckService) {}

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
    await boss.work(queue, { batchSize: 1 }, () => this.decks.runDue());
    await boss.schedule(queue, '*/15 * * * *', {}, { tz: 'Europe/Berlin' });
    this.boss = boss;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.boss?.stop();
  }
}
