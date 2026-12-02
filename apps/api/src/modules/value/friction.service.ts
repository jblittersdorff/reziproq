import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { and, auditedChange, eq, inArray, schema, sql, type TenantTransaction } from '@reziproq/db';
import { type OpportunityInput, opportunityInputsSchema } from '@reziproq/shared';
import { z } from 'zod';
import { TenantDatabase } from '../../common/database.module.js';
import { valueOpportunityAudit } from '../audit/audited-objects.js';
import type { ProviderItem } from '../integrations/fake-provider.js';
import { type ItemContext, ItemHandlers, type ItemOutcome } from '../integrations/item-handlers.js';
import { calculateOpportunity } from '../opportunities/calculation.js';
import { rushOrdersOf } from './value-data.js';

// WK-01 (K4-d.4c, KN-16, E-K4-25): Abrufe aus dem ERP. Ein Abruf mit weniger als 10 Tagen Vorlauf
// ist ein Eilabruf: Er wird Reibung mit dem gültigen Kostensatz (E-K4-3), und die Wert-Engine rechnet
// „Prognose gegen Preis“ der Beziehung nach, offen oder übernommen: dasselbe Potenzial mit der neuen
// Zahl der Eilabrufe, im Protokoll mit altem und neuem Wert. Die Regie spielt „Eilabruf Rheintal“
// über denselben Weg ein (T1-DM4). Käuferprivat: Der Lieferant sieht weder Ereignis noch Spanne.

const systemUser = 'system:erp';

/** Vorlauf in Tagen, unter dem ein Abruf ein Eilabruf ist (Vorlage K1-Warum) */
export const rushLeadDays = 10;

const callOffSchema = z.object({
  reference: z.string().trim().min(1).max(200),
  orderedAt: z.iso.datetime({ offset: true }),
  neededOn: z.iso.date(),
});

@Injectable()
export class FrictionService implements OnModuleInit {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(ItemHandlers) private readonly handlers: ItemHandlers,
  ) {}

  onModuleInit() {
    this.handlers.register('erp_call_off', (context, item) => this.fromCallOff(context, item));
  }

  /** Ein Abruf aus dem ERP; nur ein Eilabruf wird Reibung */
  async fromCallOff(context: ItemContext, item: ProviderItem): Promise<ItemOutcome> {
    const parsed = callOffSchema.safeParse(item.data);
    const relationshipId = item.relationshipId;
    if (!parsed.success || !relationshipId) {
      return { status: 'rejected', reason: 'abruf_unvollstaendig' };
    }
    const callOff = parsed.data;
    return this.tenant.run({ userId: systemUser, organizationId: context.orgId }, async (tx) => {
      const [row] = (
        await tx.execute<{ ordered_on: string; today: string }>(sql`
          select to_char(${callOff.orderedAt}::timestamptz at time zone 'Europe/Berlin', 'YYYY-MM-DD')
              as ordered_on,
            to_char(app_now() at time zone 'Europe/Berlin', 'YYYY-MM-DD') as today
          from relationship
          where id = ${relationshipId} and buyer_org_id = ${context.orgId} and status = 'active'`)
      ).rows;
      if (!row) return { status: 'rejected', reason: 'beziehung_unbekannt' };
      const lead = Math.round(
        (Date.parse(callOff.neededOn) - Date.parse(row.ordered_on)) / 86_400_000,
      );
      if (lead < 0) return { status: 'rejected', reason: 'termin_vor_abruf' };
      if (lead >= rushLeadDays) return { status: 'ignored', reason: 'kein_eilabruf' };
      const [rate] = (
        await tx.execute<{
          version: number;
          low_cents: string | number;
          high_cents: string | number;
          currency: string;
        }>(sql`select version, low_cents, high_cents, currency from friction_rate
          where org_id = ${context.orgId} and kind = 'eilabruf'
          order by version desc limit 1`)
      ).rows;
      if (!rate) return { status: 'ignored', reason: 'kein_kostensatz' };
      const [event] = await tx
        .insert(schema.frictionEvent)
        .values({
          relationshipId,
          kind: 'eilabruf',
          occurredAt: new Date(callOff.orderedAt),
          source: 'erp_import',
          leadDays: lead,
          reference: callOff.reference,
          rateVersion: rate.version,
          lowCents: Number(rate.low_cents),
          highCents: Number(rate.high_cents),
          currency: rate.currency,
        })
        .returning({ id: schema.frictionEvent.id });
      if (!event) return { status: 'failed', reason: 'nicht_gespeichert' };
      await recomputeForecasts(tx, {
        orgId: context.orgId,
        relationshipId,
        today: row.today,
        eventId: event.id,
      });
      return { status: 'applied', objectType: 'friction_event', objectId: event.id };
    });
  }
}

/**
 * Die Wert-Engine rechnet „Prognose gegen Preis“ einer Beziehung mit den Eilabrufen der letzten 12
 * Monate nach. Sicherheit und Grund bleiben: Die Herkunft der Eingaben ändert sich nicht.
 */
export async function recomputeForecasts(
  tx: TenantTransaction,
  input: { orgId: string; relationshipId: string; today: string; eventId: string },
) {
  const { orgId, relationshipId, today, eventId } = input;
  const count =
    (await rushOrdersOf(tx, [relationshipId], today)).get(relationshipId)?.rushOrders ?? 0;
  const rows = await tx
    .select()
    .from(schema.valueOpportunity)
    .where(
      and(
        eq(schema.valueOpportunity.relationshipId, relationshipId),
        eq(schema.valueOpportunity.orgId, orgId),
        eq(schema.valueOpportunity.templateKey, 'forecast_sharing'),
        inArray(schema.valueOpportunity.status, ['new', 'adopted']),
      ),
    );
  for (const row of rows) {
    const parsed = opportunityInputsSchema.safeParse(row.inputs);
    if (!parsed.success) continue;
    const current = parsed.data;
    const old = current.rush_orders;
    if (!old || (old.low === String(count) && old.high === String(count))) continue;
    const next: Record<string, OpportunityInput> = {
      ...current,
      rush_orders: {
        low: String(count),
        high: String(count),
        source: {
          kind: 'own_data',
          reference: {
            objectType: 'friction_event',
            objectId: eventId,
            relationshipId,
            observedOn: today,
          },
        },
      },
    };
    const result = await calculateOpportunity(tx, 'forecast_sharing', next, {
      relationshipId,
      asOf: today,
    });
    if (result.kind !== 'opportunity') continue;
    await auditedChange(
      tx,
      { userId: systemUser, name: 'Reziproq', organizationId: orgId },
      valueOpportunityAudit,
      async () => {
        await tx
          .update(schema.valueOpportunity)
          .set({
            inputs: next,
            buyerLowCents: result.buyer.low,
            buyerHighCents: result.buyer.high,
            supplierLowCents: result.supplier?.low ?? null,
            supplierHighCents: result.supplier?.high ?? null,
          })
          .where(eq(schema.valueOpportunity.id, row.id));
        return {
          objectId: row.id,
          relationshipId,
          action: 'updated' as const,
          before: { inputs: { rush_orders: { low: old.low, high: old.high } } },
          after: { inputs: { rush_orders: { low: String(count), high: String(count) } } },
          result: undefined,
        };
      },
    );
  }
}
