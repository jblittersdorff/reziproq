import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { asc, eq, schema, sql } from '@reziproq/db';
import {
  type CloseValueMonth,
  type ValueAccount,
  type ValueAccountLine,
  type ValueMonthClosed,
  valueAccountSchema,
  valueMonthClosedSchema,
  valueTypes,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import { actorOf } from '../audit/actor.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { ImpactService } from '../impact/impact.service.js';

// WK-01, E-K4-6, E-K4-7 (K4-a.1): Konto der Wert-Engine je Beziehung. Die Engine rechnet in SQL
// (app_value_book über app_initiative_recompute, Rechenregel = Vorlage des Hebels + Baseline-Version);
// hier wird nur gelesen und der Monat abgeschlossen. Je Wertart eine Zeile, nie eine Summe über
// Wertarten (T4-12); gesichert ist nur bestätigt (T4-13).

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const iso = (value: Date | string | null) =>
  value === null ? null : (value instanceof Date ? value : new Date(value)).toISOString();

@Injectable()
export class ValueService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(ImpactService) private readonly impact: ImpactService,
  ) {}

  account(auth: AuthContext, relationshipId: string): Promise<ValueAccount> {
    return this.impact.run(auth, relationshipId, async ({ tx }) => {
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
      return valueAccountSchema.parse({
        relationshipId,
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
