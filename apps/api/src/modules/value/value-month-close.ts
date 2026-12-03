import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { auditedChange, schema, sql } from '@reziproq/db';
import { invalidLeverInputs, type Lever, leverTemplates, leverValueSchema } from '@reziproq/shared';
import { z } from 'zod';
import { TenantDatabase } from '../../common/database.module.js';
import { impactMonthAudit } from '../audit/audited-objects.js';
import { isLocked, lockedPeriods, recompute } from '../impact/values.js';
import type { ProviderItem } from '../integrations/fake-provider.js';
import { type ItemContext, ItemHandlers, type ItemOutcome } from '../integrations/item-handlers.js';

// WK-01 (K4-f.4, E-K4-7, E-K4-35): Monatsabschluss aus dem ERP über die Anbindung (Elementart
// erp_month_close). Er bringt die Ist-Werte des Monats je Initiative mit ERP-Bezug (Quelle erp, als
// jüngste Eingabe; die Engine rechnet neu) und schließt danach den Monat: Buchungen gehen von
// „gebucht“ in „in Prüfung“ (app_value_close_month, Quelle erp_import). Übernommen wird nur ohne
// fehlerhafte Zeile, wie beim CSV-Import (PNL-05). Die Regie spielt „Monat vorspulen“ über denselben
// Weg ein (T1-DM4). Käuferprivat.

const systemUser = 'system:erp';
const systemName = 'ERP';

const monthCloseSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  lines: z
    .array(
      z.object({
        initiativeId: z.uuid(),
        inputs: z.record(z.string(), leverValueSchema),
      }),
    )
    .max(500)
    .default([]),
});
export type MonthCloseData = z.input<typeof monthCloseSchema>;

@Injectable()
export class ValueMonthCloseService implements OnModuleInit {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(ItemHandlers) private readonly handlers: ItemHandlers,
  ) {}

  onModuleInit() {
    this.handlers.register('erp_month_close', (context, item) =>
      this.fromMonthClose(context, item),
    );
  }

  async fromMonthClose(context: ItemContext, item: ProviderItem): Promise<ItemOutcome> {
    const parsed = monthCloseSchema.safeParse(item.data);
    if (!parsed.success) return { status: 'rejected', reason: 'abschluss_unvollstaendig' };
    const { month: period, lines } = parsed.data;
    const month = `${period}-01`;
    return this.tenant.run({ userId: systemUser, organizationId: context.orgId }, async (tx) => {
      const actor = { userId: systemUser, name: systemName, organizationId: context.orgId };
      // Erst alle Zeilen prüfen: Initiative der eigenen Organisation mit Wirkung, Eingaben nach der
      // Vorlage ihres Hebels, Monat nicht vom Controlling gesperrt
      const checked = [];
      for (const line of lines) {
        const [row] = (
          await tx.execute<{ relationship_id: string; lever: Lever }>(sql`
            select i.relationship_id, imp.lever
            from initiative i
            join relationship r on r.id = i.relationship_id
            join lateral (select lever from initiative_impact
              where initiative_id = i.id order by updated_at desc limit 1) imp on true
            where i.id = ${line.initiativeId} and r.buyer_org_id = ${context.orgId}`)
        ).rows;
        if (!row) return { status: 'rejected', reason: 'initiative_unbekannt' };
        const fields = leverTemplates[row.lever].month;
        if (invalidLeverInputs(line.inputs, fields).length > 0) {
          return { status: 'rejected', reason: 'eingaben_ungueltig' };
        }
        if (isLocked(await lockedPeriods(tx, line.initiativeId), month)) {
          return { status: 'rejected', reason: 'monat_gesperrt' };
        }
        const inputs = Object.fromEntries(
          fields.map((field) => [field.key, line.inputs[field.key] as string]),
        );
        checked.push({
          initiativeId: line.initiativeId,
          relationshipId: row.relationship_id,
          inputs,
        });
      }
      for (const line of checked) {
        await auditedChange(tx, actor, impactMonthAudit, async () => {
          await tx.insert(schema.initiativeInputMonth).values({
            relationshipId: line.relationshipId,
            initiativeId: line.initiativeId,
            month,
            kind: 'actual',
            inputs: line.inputs,
            source: 'erp',
            enteredBy: systemUser,
            enteredByName: systemName,
          });
          return {
            objectId: line.initiativeId,
            relationshipId: line.relationshipId,
            action: 'updated' as const,
            after: { month, kind: 'actual', inputs: JSON.stringify(line.inputs), source: 'erp' },
            result: undefined,
          };
        });
        await recompute(tx, line.initiativeId);
      }
      const [closed] = (
        await tx.execute<{ moved: number }>(sql`select app_value_close_month(
          ${month}::date, 'erp_import', ${systemUser}, ${systemName}) as moved`)
      ).rows;
      return {
        status: 'applied',
        objectType: 'value_period_close',
        reason: `${checked.length} Werte, ${closed?.moved ?? 0} Buchungen in Prüfung`,
      };
    });
  }
}
