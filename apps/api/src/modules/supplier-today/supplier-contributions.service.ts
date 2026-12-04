import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { sql, type TenantTransaction } from '@reziproq/db';
import {
  type SendSupplierContribution,
  type SupplierContributions,
  supplierContributionsSchema,
} from '@reziproq/shared';
import type { AuthContext } from '../auth/auth.guard.js';
import { CustomersService } from '../customers/customers.service.js';

const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null);

/** Fehler der Datenbankfunktion als Antwort der API */
function mapError(error: unknown): never {
  const message = String((error as { cause?: { message?: string } }).cause?.message ?? error);
  if (message.includes('nicht_offen'))
    throw new ConflictException({ statusCode: 409, code: 'nicht_offen' });
  if (message.includes('beitrag_ungueltig'))
    throw new BadRequestException({ statusCode: 400, code: 'beitrag_ungueltig' });
  if (message.includes('nicht_gefunden'))
    throw new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
  if (message.includes('keine_berechtigung'))
    throw new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
  throw error;
}

/**
 * LP-01 (K5-b.4, BE-01, T5-12): Beiträge, die der Kunde bei euch angefragt hat, im Kontext genau
 * dieses Kunden. Gesendet wird über app_beitrag_in_app_senden (Migration 0193), dieselbe Regel wie
 * beim Link; danach liegt der Beitrag in der Agenda und auf der Folie des Kunden.
 */
@Injectable()
export class SupplierContributionsService {
  constructor(@Inject(CustomersService) private readonly customers: CustomersService) {}

  private async read(tx: TenantTransaction, meetingId: string): Promise<SupplierContributions> {
    const rows = (
      await tx.execute<{
        id: string;
        meeting_id: string;
        agenda_title: string;
        title: string;
        question: string | null;
        form_schema: { key: string; label: string; unit: string | null; hint: string | null }[];
        answer: Record<string, string> | null;
        status: 'automatisch' | 'liegt_vor' | 'offen' | 'angefragt' | 'fehlt';
        person_name: string | null;
        due_at: Date | string | null;
        answered_at: Date | string | null;
      }>(sql`
        select c.id, c.meeting_id, a.title as agenda_title, c.title, c.question, c.form_schema,
          c.answer, c.status, c.person_name, c.due_at, c.answered_at
        from contribution c join meeting_agenda_item a on a.id = c.agenda_item_id
        where c.meeting_id = ${meetingId} and c.side = 'supplier' and c.visibility = 'shared'
        order by a.position, c.created_at, c.id`)
    ).rows;
    return supplierContributionsSchema.parse({
      contributions: rows.map((row) => ({
        id: row.id,
        meetingId: row.meeting_id,
        agendaTitle: row.agenda_title,
        title: row.title,
        question: row.question,
        fields: row.form_schema.map((field) => ({
          key: field.key,
          label: field.label,
          unit: field.unit ?? null,
          hint: field.hint ?? null,
        })),
        answer: row.answer,
        status: row.status,
        personName: row.person_name,
        dueAt: iso(row.due_at),
        answeredAt: iso(row.answered_at),
      })),
    });
  }

  list(auth: AuthContext, relationshipId: string, meetingId: string) {
    return this.customers.inCustomer(auth, relationshipId, (tx) => this.read(tx, meetingId));
  }

  send(
    auth: AuthContext,
    relationshipId: string,
    contributionId: string,
    input: SendSupplierContribution,
  ) {
    return this.customers.inCustomer(auth, relationshipId, async (tx) => {
      const [row] = (
        await tx.execute<{ meeting_id: string }>(sql`
          select meeting_id from contribution
          where id = ${contributionId} and relationship_id = ${relationshipId}`)
      ).rows;
      if (!row) throw new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
      try {
        await tx.execute(
          sql`select app_beitrag_in_app_senden(${contributionId}::uuid, ${JSON.stringify(input.answers)}::jsonb)`,
        );
      } catch (error) {
        mapError(error);
      }
      return this.read(tx, row.meeting_id);
    });
  }
}
