import { createHash } from 'node:crypto';
import { ConflictException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { currentTime, sql } from '@reziproq/db';
import {
  type AkteShared,
  type ConfirmCommitments,
  displayNameOf,
  type SupplierFocusItem,
  type SupplierToday,
  type SupplierWeekItem,
  supplierTodaySchema,
} from '@reziproq/shared';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { CustomersService } from '../customers/customers.service.js';
import { MyFeedbackService } from '../feedback/my-feedback.service.js';
import { planAwaitsSupplier } from '../jbp/plan-step.js';
import { AkteService } from '../relationships/akte.service.js';
import { berlinDate } from '../today/berlin.js';

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const conflict = (code: string) => new ConflictException({ statusCode: 409, code });

/** Stand der Zusagen, die bestätigt werden sollen: nur dieser Stand lässt sich bestätigen (G-5) */
export function confirmToken(rows: { id: string; state: string }[]): string {
  const stand = [...rows]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((row) => `${row.id}:${row.state}`);
  return createHash('sha256').update(stand.join('|')).digest('base64url').slice(0, 24);
}

/** Tage zwischen zwei Berliner Tagen (JJJJ-MM-TT) */
const daysBetween = (from: string, to: string) =>
  (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

/**
 * LP-01 (K5-b.3b, nach Vorlage L5-Heute): Heute beim Lieferanten. Der Fokus entsteht je Kunde aus
 * seiner Akte (Gemeinsam), jede im Kontext genau dieses Kunden (T5-15): Zusagen des Kunden, die auf
 * eure Bestätigung warten (bindend, T5-01), eine Freigabe des Plans, eine fehlende Unterschrift,
 * überfällige eigene Zusagen und der nächste Termin in den nächsten sieben Tagen. Diese Woche zeigt
 * Termine und Fristen der nächsten sieben Tage über alle Kunden.
 */
@Injectable()
export class SupplierTodayService {
  constructor(
    @Inject(CustomersService) private readonly customers: CustomersService,
    @Inject(AkteService) private readonly akte: AkteService,
    @Inject(MyFeedbackService) private readonly feedback: MyFeedbackService,
  ) {}

  async today(auth: AuthContext): Promise<SupplierToday> {
    if (auth.organization?.buyer) throw forbidden();
    const today = berlinDate(currentTime());
    const confirm: SupplierFocusItem[] = [];
    const plans: SupplierFocusItem[] = [];
    const signatures: SupplierFocusItem[] = [];
    const overdue: SupplierFocusItem[] = [];
    const meetings: SupplierFocusItem[] = [];
    const week: SupplierWeekItem[] = [];
    for (const customer of await this.customers.customersOf(auth)) {
      const id = customer.relationshipId;
      const name = displayNameOf(customer.name).name;
      const base = { relationshipId: id, customer: name };
      const shared: AkteShared = await this.akte.shared(auth, id, 'supplier');
      const head = await this.akte.customerHead(auth, id);
      const waiting = await this.customers.inCustomer(auth, id, (tx) => planAwaitsSupplier(tx, id));

      const awaiting = shared.commitments.filter((entry) => entry.state === 'awaiting_own');
      if (awaiting.length > 0) {
        confirm.push({
          kind: 'confirm',
          ...base,
          commitments: awaiting.map((entry) => ({
            id: entry.id,
            title: entry.title,
            ownerName: entry.ownerName,
            dueOn: entry.dueOn,
          })),
          token: confirmToken(
            awaiting.map((entry) => ({ id: entry.id, state: 'buyer_confirmed' })),
          ),
        });
      }
      if (waiting && shared.plan) {
        plans.push({ kind: 'plan', ...base, year: shared.plan.year, version: shared.plan.version });
      }
      if (shared.scorecard?.signed.counterpart && !shared.scorecard.signed.own) {
        signatures.push({ kind: 'scorecard', ...base, year: shared.plan?.year ?? null });
      }
      for (const entry of shared.commitments) {
        if (entry.side === 'supplier' && entry.state === 'overdue') {
          overdue.push({
            kind: 'overdue',
            ...base,
            commitmentId: entry.id,
            title: entry.title,
            dueOn: entry.dueOn,
          });
        }
      }
      const next = head.nextMeeting;
      if (next && daysBetween(today, berlinDate(new Date(next.startsAt))) <= 7) {
        meetings.push({
          kind: 'meeting',
          ...base,
          meetingId: next.id,
          title: next.title,
          startsAt: next.startsAt,
        });
      }
      for (const entry of shared.weeks) {
        const date = entry.kind === 'meeting' ? berlinDate(new Date(entry.startsAt)) : entry.dueOn;
        if (daysBetween(today, date) > 7) continue;
        week.push({
          ...base,
          kind: entry.kind,
          id: entry.id,
          date,
          title: entry.title,
          startsAt: entry.kind === 'meeting' ? entry.startsAt : null,
          side: entry.kind === 'commitment' ? entry.side : null,
        });
      }
    }
    week.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'de'));
    // Offene Fragebögen der Person (PUL-02b); bisher auf dem Start des Lieferanten
    const surveys: SupplierFocusItem[] = (await this.feedback.dueItems(auth)).map((item) => ({
      kind: 'feedback',
      customer: displayNameOf(item.supplier).name,
      participantId: item.id,
      dueDate: item.dueDate,
      href: item.href,
    }));
    return supplierTodaySchema.parse({
      today,
      focus: [...confirm, ...plans, ...signatures, ...surveys, ...overdue, ...meetings],
      week,
    });
  }

  /**
   * Zusagen des Kunden bestätigen (T5-01): bindend, deshalb nur mit dem Token des gezeigten Stands.
   * Hat sich eine Zusage inzwischen geändert, antwortet die API mit 409 stand_geaendert.
   */
  confirm(
    auth: AuthContext,
    relationshipId: string,
    input: ConfirmCommitments,
  ): Promise<{ confirmed: number }> {
    if (!can(auth, 'massnahmen.bearbeiten')) throw forbidden();
    // Postgres-Array aus geprüften UUIDs (zod), als ein Parameter
    const ids = `{${input.ids.join(',')}}`;
    return this.customers.inCustomer(auth, relationshipId, async (tx) => {
      const rows = (
        await tx.execute<{ id: string; confirm_state: string }>(sql`
          select id, confirm_state from commitment
          where relationship_id = ${relationshipId} and id = any(${ids}::uuid[])
            and visibility = 'shared' and status = 'open'`)
      ).rows;
      const stand = input.ids.map((id) => ({
        id,
        state: rows.find((row) => row.id === id)?.confirm_state ?? 'fehlt',
      }));
      if (confirmToken(stand) !== input.token) throw conflict('stand_geaendert');
      const [result] = (
        await tx.execute<{ confirmed: number }>(
          sql`select app_zusagen_bestaetigen(${relationshipId}::uuid, ${ids}::uuid[]) as confirmed`,
        )
      ).rows;
      return { confirmed: Number(result?.confirmed ?? 0) };
    });
  }
}
