import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { asc, eq, schema, sql } from '@reziproq/db';
import {
  type CloseValueMonth,
  type DueItem,
  opportunityTemplateKeys,
  type ValueAccount,
  type ValueAccountLine,
  type ValueMonthClosed,
  type ValuePeriod,
  type ValueResults,
  type ValueReview,
  valueAccountSchema,
  valueMonthClosedSchema,
  valueResultsSchema,
  valueTypes,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import { actorOf } from '../audit/actor.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { ImpactService } from '../impact/impact.service.js';
import {
  annualGoalOf,
  bookingsOf,
  calendarOf,
  currencyOf,
  finderOf,
  frictionEventsOf,
  initiativesOf,
  latestReportOf,
  potentialsOf,
  relationshipsOf,
  rushOrdersOf,
  supplierEstimatesOf,
  valuesOf,
} from './value-data.js';
import { releaserOf, valueDueItems } from './value-due.js';
import {
  accountInitiatives,
  fiscalPosition,
  periodRange,
  resultsOf,
  reviewsOf,
  totalsOf,
} from './value-figures.js';
import { valueReportDueItems } from './value-report-due.js';

// WK-01, E-K4-6, E-K4-7 (K4-a.1): Konto der Wert-Engine je Beziehung. Die Engine rechnet in SQL
// (app_value_book über app_initiative_recompute, Rechenregel = Vorlage des Hebels + Baseline-Version);
// hier wird nur gelesen und der Monat abgeschlossen. Je Wertart eine Zeile, nie eine Summe über
// Wertarten (T4-12); gesichert ist nur bestätigt (T4-13). K4-b.2: Ergebnisse und Wertkonto als Seiten;
// gesichert zählt im Zeitraum der Bestätigung (E-K4-9).

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const iso = (value: Date | string | null) =>
  value === null ? null : (value instanceof Date ? value : new Date(value)).toISOString();

@Injectable()
export class ValueService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(ImpactService) private readonly impact: ImpactService,
  ) {}

  /**
   * WK-01 (K4-c.5, E-K4-16, E-K4-17): Fristen für Heute. „Wirkung freigeben“ beim SRO, Gründe aus
   * „Zurückstellen“ und „Etwas stimmt nicht“ bei der verantwortlichen Person der Initiative.
   */
  async dueItems(auth: AuthContext): Promise<DueItem[]> {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'wirkung.sehen')) return [];
    return this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) => {
        const input = {
          orgId: organization.id,
          userId: auth.userId,
          admin: auth.orgRole === 'admin',
        };
        // WB-01 (K4-f.2): Wertbericht prüfen und senden bei Admin und Lead
        return [...(await valueDueItems(tx, input)), ...(await valueReportDueItems(tx, input))];
      },
      { readOnly: true },
    );
  }

  /** Ergebnisse (`/wert`): alle Beziehungen, die die Person sehen darf (RLS) */
  results(auth: AuthContext, period: ValuePeriod): Promise<ValueResults> {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'wirkung.sehen')) throw forbidden();
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, async (tx) => {
      const calendar = await calendarOf(tx, organization.id);
      const { fiscalYear } = fiscalPosition(calendar.today, calendar.startMonth);
      const currency = await currencyOf(tx);
      const relationships = await relationshipsOf(tx, organization.id, fiscalYear);
      const ids = relationships.map((entry) => entry.id);
      const initiatives = await initiativesOf(tx, ids);
      const releaser = await releaserOf(tx, {
        orgId: organization.id,
        userId: auth.userId,
        admin: auth.orgRole === 'admin',
      });
      const results = resultsOf({
        period,
        calendar,
        currency,
        organizationName: organization.name,
        annualGoalCents: await annualGoalOf(tx, organization.id, fiscalYear),
        relationships,
        initiatives,
        bookings: await bookingsOf(tx, ids, currency),
        potentials: await potentialsOf(tx, ids),
        values: await valuesOf(
          tx,
          initiatives.map((entry) => entry.id),
        ),
        // K4-d.3a: Wert für Lieferanten, geschätzt (E-K4-10), und Reibung (KN-16)
        supplierEstimates: await supplierEstimatesOf(tx, ids, fiscalYear),
        rushOrders: await rushOrdersOf(tx, ids, calendar.today),
      });
      // K4-c.5: „Morgen erinnern“ nur für die Person, die freigibt (E-K4-16)
      const mark = (review: ValueReview): ValueReview => ({
        ...review,
        remind: releaser.has(review.relationshipId),
      });
      return valueResultsSchema.parse({
        ...results,
        next: results.next ? mark(results.next) : null,
        reviews: results.reviews.map(mark),
        // WB-01 (K4-f.2, Vorlage Uebersicht): Zeile „Wertbericht“
        report: await latestReportOf(tx, organization.id),
      }) satisfies ValueResults;
    });
  }

  account(auth: AuthContext, relationshipId: string): Promise<ValueAccount> {
    return this.impact.run(auth, relationshipId, async ({ tx, orgId }) => {
      const releaser = await releaserOf(tx, {
        orgId,
        userId: auth.userId,
        admin: auth.orgRole === 'admin',
      });
      const sums = (
        await tx.execute<{
          value_type: (typeof valueTypes)[number];
          state: string;
          currency: string;
          value_cents: string | number;
        }>(sql`select value_type, state, currency, value_cents from value_account
          where relationship_id = ${relationshipId}`)
      ).rows;
      const lines: ValueAccountLine[] = [];
      for (const valueType of valueTypes) {
        for (const currency of [
          ...new Set(sums.filter((row) => row.value_type === valueType).map((row) => row.currency)),
        ].sort()) {
          const of = (state: string) =>
            Number(
              sums.find(
                (row) =>
                  row.value_type === valueType && row.currency === currency && row.state === state,
              )?.value_cents ?? 0,
            );
          lines.push({
            valueType,
            currency,
            gebuchtCents: of('gebucht'),
            inPruefungCents: of('in_pruefung'),
            freigegebenCents: of('freigegeben'),
            gesichertCents: of('bestaetigt'),
          });
        }
      }
      const bookings = await tx
        .select({ booking: schema.valueBooking, title: schema.initiative.title })
        .from(schema.valueBooking)
        .innerJoin(schema.initiative, eq(schema.initiative.id, schema.valueBooking.initiativeId))
        .where(eq(schema.valueBooking.relationshipId, relationshipId))
        .orderBy(asc(schema.valueBooking.month), asc(schema.initiative.title));
      const calendar = await calendarOf(tx, orgId);
      const { fiscalYear } = fiscalPosition(calendar.today, calendar.startMonth);
      const currency = await currencyOf(tx);
      const [relationship] = await relationshipsOf(tx, orgId, fiscalYear, relationshipId);
      const initiatives = await initiativesOf(tx, [relationshipId]);
      const facts = await bookingsOf(tx, [relationshipId], currency);
      const values = await valuesOf(
        tx,
        initiatives.map((entry) => entry.id),
      );
      const potentials = await potentialsOf(tx, [relationshipId]);
      return valueAccountSchema.parse({
        relationshipId,
        name: relationship?.name ?? '',
        fiscalYear,
        today: calendar.today,
        currency,
        targetCents: relationship?.targetCents ?? null,
        planApproved: relationship?.planApproved ?? false,
        totals: totalsOf(facts, periodRange('jahr', calendar), relationship?.targetCents ?? null),
        initiatives: accountInitiatives(initiatives, facts, values, calendar),
        reviews: reviewsOf(facts, initiatives, relationship ? [relationship] : [], values).map(
          (review) => ({ ...review, remind: releaser.has(review.relationshipId) }),
        ),
        potentials: potentials.map((entry) => ({
          id: entry.id,
          title: entry.title,
          reason: entry.reason,
          valueType: entry.valueType,
          lowCents: entry.lowCents,
          highCents: entry.highCents,
          confidence: entry.confidence,
          foundAt: entry.foundAt,
          supplier:
            entry.supplierLowCents === null || entry.supplierHighCents === null
              ? null
              : { lowCents: entry.supplierLowCents, highCents: entry.supplierHighCents },
        })),
        lines,
        bookings: bookings.map(({ booking, title }) => ({
          id: booking.id,
          initiativeId: booking.initiativeId,
          initiativeTitle: title,
          month: booking.month,
          valueType: booking.valueType,
          valueCents: booking.valueCents,
          currency: booking.currency,
          state: booking.state,
          rule: {
            lever: booking.lever,
            templateVersion: booking.leverTemplateVersion,
            baselineVersion: booking.baselineVersion,
          },
          inputs: booking.inputs,
          closedAt: iso(booking.closedAt),
          releasedAt: iso(booking.releasedAt),
          confirmedAt: iso(booking.confirmedAt),
        })),
        // K4-d.3a (E-K4-10, KN-16, Vorlage W-Initiative): Schätzung für den Lieferanten, Reibung
        // in 12 Monaten und was der Wertfinder geprüft hat
        supplierEstimate:
          (await supplierEstimatesOf(tx, [relationshipId], fiscalYear)).get(relationshipId) ?? null,
        friction: await (async () => {
          const rush = (await rushOrdersOf(tx, [relationshipId], calendar.today)).get(
            relationshipId,
          );
          const events = await frictionEventsOf(tx, relationshipId, calendar.today);
          if (!rush && events.length === 0) return null;
          return {
            rushOrders: rush?.rushOrders ?? 0,
            lowCents: rush?.lowCents ?? 0,
            highCents: rush?.highCents ?? 0,
            events,
          };
        })(),
        finder: await finderOf(tx, relationshipId, opportunityTemplateKeys.length),
      }) satisfies ValueAccount;
    });
  }

  /** E-K4-7: Monatsabschluss der eigenen Organisation; die Buchungen des Monats gehen in Prüfung */
  closeMonth(auth: AuthContext, request: CloseValueMonth): Promise<ValueMonthClosed> {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'wirkung.freigeben')) throw forbidden();
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, async (tx) => {
      const actor = await actorOf(tx, auth, organization.id);
      const [row] = (
        await tx.execute<{ moved: number }>(sql`select app_value_close_month(
            ${request.month}::date, 'hand', ${auth.userId}, ${actor.name}) as moved`)
      ).rows;
      return valueMonthClosedSchema.parse({ month: request.month, moved: row?.moved ?? 0 });
    });
  }
}
