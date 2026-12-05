import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  type CategoryCost,
  type CostActual,
  type CostDriver,
  categoryCostSchema,
  costFamilyModelSchema,
  type ShouldCostView,
  shouldCostOf,
  shouldCostViewSchema,
  strategyItemBodySchema,
} from '@reziproq/shared';
import { z } from 'zod';
import { AccountStore, ActionDueStore, TenantDatabase } from '../../common/database.module.js';
import { inOrgClock } from '../../common/org-clock.js';
import { workerEnabled } from '../agents/worker-levels.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { berlinDate } from '../today/berlin.js';
import { HypothesisCheckService } from './hypothesis-check.service.js';

// WZ-01 (K8-b.1, E-K8-12): `cost.should_cost` und `cost.drivers` (Erledigen). Täglich um 06:00 und
// nach Preis- oder Indexänderung rechnet die Wert-Engine je Teilefamilie die Soll-Kosten und den
// Abstand je Lieferant; ein neuer Lauf entsteht nur, wenn sich etwas geändert hat. Der gewichtete
// Abstand ist die Kennzahl `soll_abstand` des Zielwächters; verschiebt sich ein Abstand um mehr als 2
// Prozentpunkte, prüft Reziproq die Annahmen (WT-01). Nur für den Käufer (T8-06).

export const shouldCostWorkerKey = 'should_cost';
const systemUser = 'system:sollkosten';
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });

type FamilyRow = {
  id: string;
  key: string;
  name: string;
  description: string;
  parts: number;
  parts_total: number;
  currency: string;
  model: unknown;
  material_group_id: string;
};

const driversSchema = z.array(
  z.object({
    key: z.string(),
    name: z.string(),
    kind: z.enum(['block', 'ausschuss']),
    deviationPercent: z.number(),
    actual: z.number().optional(),
    expected: z.number().optional(),
    driver: z.boolean(),
  }),
);
const blocksSchema = z.array(
  z.object({
    key: z.enum(['material', 'prozess', 'gemeinkosten', 'marge']),
    cents: z.number().int(),
    percent: z.number().int(),
    sources: z.array(z.string()),
    certainty: z.enum(['hoch', 'mittel', 'niedrig']),
  }),
);

@Injectable()
export class ShouldCostService {
  private readonly logger = new Logger(ShouldCostService.name);

  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(AccountStore) private readonly accounts: AccountStore,
    @Inject(ActionDueStore) private readonly store: ActionDueStore,
    @Inject(HypothesisCheckService) private readonly hypotheses: HypothesisCheckService,
  ) {}

  async runDaily(organizationIds?: string[]): Promise<number> {
    const organizations = organizationIds ?? (await this.store.hintOrganizations());
    let built = 0;
    for (const orgId of organizations) {
      try {
        built += await inOrgClock(this.accounts, orgId, () =>
          this.tenant.run({ userId: systemUser, organizationId: orgId }, async (tx) =>
            (await workerEnabled(tx, orgId, shouldCostWorkerKey))
              ? this.build(tx, orgId, currentTime())
              : 0,
          ),
        );
      } catch (error) {
        this.logger.warn(
          `Soll-Kosten ${orgId}: ${error instanceof Error ? error.message : 'Fehler'}`,
        );
      }
    }
    return built;
  }

  /** Ist je Lieferant: der letzte Stand bis heute, mit dem Namen aus Sicht des Käufers */
  private async actualsOf(
    tx: TenantTransaction,
    orgId: string,
    familyId: string,
    today: string,
  ): Promise<CostActual[]> {
    const rows = (
      await tx.execute<{
        relationship_id: string;
        supplier: string;
        unit_cents: number;
        volume_cents: string | number;
        scrap_percent: string | number | null;
        breakdown: unknown;
      }>(sql`
        select distinct on (p.relationship_id) p.relationship_id,
          coalesce(side.display_name, o.name) as supplier, p.unit_cents, p.volume_cents,
          p.scrap_percent, p.breakdown
        from cost_price p
        join relationship r on r.id = p.relationship_id and r.status = 'active'
        join organization o on o.id = r.supplier_org_id
        left join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
        where p.family_id = ${familyId} and p.measured_on <= ${today}
        order by p.relationship_id, p.measured_on desc, p.created_at desc`)
    ).rows;
    return rows.map((row) => ({
      relationshipId: row.relationship_id,
      supplier: row.supplier,
      unitCents: row.unit_cents,
      volumeCents: Number(row.volume_cents),
      scrapPercent: row.scrap_percent === null ? null : Number(row.scrap_percent),
      breakdown: z.record(z.string(), z.number()).safeParse(row.breakdown).data ?? {},
    }));
  }

  /** Letzte Indexwerte bis heute je Quelle; lizenzpflichtige Quellen ohne Lizenz fehlen (T8-WZ2) */
  private async indicesOf(tx: TenantTransaction, orgId: string, today: string) {
    const rows = (
      await tx.execute<{ name: string; value: string | number }>(sql`
        select distinct on (s.name) s.name, p.value
        from market_source s join market_series_point p on p.source_id = s.id
        where s.org_id = ${orgId} and p.period <= ${today}
          and (s.license <> 'lizenzpflichtig' or s.licensed)
        order by s.name, p.period desc`)
    ).rows;
    return Object.fromEntries(rows.map((row) => [row.name, Number(row.value)]));
  }

  /** Ein Lauf für eine Organisation: je Familie neu, wenn sich etwas geändert hat */
  async build(tx: TenantTransaction, orgId: string, at: Date): Promise<number> {
    const today = berlinDate(at);
    const families = (
      await tx.execute<FamilyRow>(sql`
        select id, key, name, description, parts, parts_total, currency, model, material_group_id
        from cost_family where org_id = ${orgId} order by material_group_id, key`)
    ).rows;
    let built = 0;
    let shifted = false;
    const indices = await this.indicesOf(tx, orgId, today);
    for (const family of families) {
      const model = costFamilyModelSchema.safeParse(family.model).data;
      if (!model) continue;
      const result = shouldCostOf(
        model,
        indices,
        await this.actualsOf(tx, orgId, family.id, today),
      );
      const [last] = (
        await tx.execute<{ id: string; version: number; should_cents: number }>(sql`
          select id, version, should_cents from should_cost_model where family_id = ${family.id}
          order by version desc limit 1`)
      ).rows;
      const previous = last
        ? (
            await tx.execute<{ relationship_id: string; gap_percent: string | number }>(sql`
              select relationship_id, gap_percent from should_cost_line where model_id = ${last.id}`)
          ).rows
        : [];
      const before = new Map(previous.map((row) => [row.relationship_id, Number(row.gap_percent)]));
      const unchanged =
        last &&
        last.should_cents === result.shouldCents &&
        before.size === result.gaps.length &&
        result.gaps.every((gap) => before.get(gap.relationshipId) === gap.gapPercent);
      if (unchanged) continue;
      if (
        result.gaps.some((gap) => {
          const old = before.get(gap.relationshipId);
          return old !== undefined && Math.abs(old - gap.gapPercent) > 2;
        })
      ) {
        shifted = true;
      }
      const [inserted] = (
        await tx.execute<{ id: string }>(sql`
          insert into should_cost_model (org_id, family_id, version, built_at, should_cents, blocks,
            lines, sources, certainty, weighted_gap_percent, skipped)
          values (${orgId}, ${family.id}, ${(last?.version ?? 0) + 1}, ${at}, ${result.shouldCents},
            ${JSON.stringify(result.blocks)}::jsonb, ${JSON.stringify(result.lines)}::jsonb,
            ${JSON.stringify([...new Set(result.blocks.flatMap((block) => block.sources))])}::jsonb,
            ${result.certainty}, ${result.weightedGapPercent},
            ${JSON.stringify(result.skipped)}::jsonb)
          returning id`)
      ).rows;
      if (!inserted) continue;
      for (const gap of result.gaps) {
        await tx.execute(sql`
          insert into should_cost_line (org_id, model_id, relationship_id, should_cents,
            actual_cents, gap_percent, volume_cents, drivers, certainty)
          values (${orgId}, ${inserted.id}, ${gap.relationshipId}, ${gap.shouldCents},
            ${gap.actualCents}, ${gap.gapPercent}, ${gap.volumeCents},
            ${JSON.stringify(gap.drivers)}::jsonb, ${result.certainty})`);
      }
      // Kennzahl des Zielwächters: gewichteter Abstand in ganzen Prozent
      if (result.weightedGapPercent !== null) {
        await tx.execute(sql`
          insert into kpi_reading (org_id, material_group_id, key, measured_on, value, source)
          values (${orgId}, ${family.material_group_id}, 'soll_abstand', ${today},
            ${Math.round(result.weightedGapPercent)}, 'Kostenmodell')`);
      }
      built += 1;
    }
    // WZ-01: Ein Abstand hat sich um mehr als 2 Prozentpunkte verschoben: Annahmen prüfen (WT-01)
    if (shifted) await this.hypotheses.check(tx, orgId, at);
    return built;
  }

  private scope<T>(auth: AuthContext, work: (tx: TenantTransaction) => Promise<T>) {
    const organization = auth.organization;
    // T8-06: Für Lieferanten gibt es keine Soll-Kosten
    if (!organization?.buyer || !can(auth, 'warengruppen.sehen')) throw notFound();
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, work, {
      readOnly: true,
    });
  }

  private async latest(tx: TenantTransaction, groupId: string, key?: string) {
    return (
      await tx.execute<
        FamilyRow & {
          model_id: string | null;
          built_at: Date | string | null;
          should_cents: number | null;
          blocks: unknown;
          certainty: 'hoch' | 'mittel' | 'niedrig' | null;
          weighted_gap_percent: string | number | null;
          skipped: unknown;
        }
      >(sql`
        select f.id, f.key, f.name, f.description, f.parts, f.parts_total, f.currency, f.model,
          f.material_group_id, m.id as model_id, m.built_at, m.should_cents, m.blocks,
          m.certainty, m.weighted_gap_percent, m.skipped
        from cost_family f
        left join lateral (select * from should_cost_model x where x.family_id = f.id
          order by x.version desc limit 1) m on true
        where f.material_group_id = ${groupId} ${key ? sql`and f.key = ${key}` : sql``}
        order by f.key`)
    ).rows;
  }

  private async linesOf(tx: TenantTransaction, modelId: string, orgId: string) {
    return (
      await tx.execute<{
        relationship_id: string;
        supplier: string;
        should_cents: number;
        actual_cents: number;
        gap_percent: string | number;
        volume_cents: string | number;
        drivers: unknown;
      }>(sql`
        select l.relationship_id, coalesce(side.display_name, o.name) as supplier, l.should_cents,
          l.actual_cents, l.gap_percent, l.volume_cents, l.drivers
        from should_cost_line l
        join relationship r on r.id = l.relationship_id
        join organization o on o.id = r.supplier_org_id
        left join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
        where l.model_id = ${modelId}
        order by l.gap_percent desc, supplier`)
    ).rows;
  }

  /** Abschnitt „Abstand zu den Soll-Kosten“ an der Warengruppe */
  category(auth: AuthContext, groupId: string): Promise<CategoryCost> {
    return this.scope(auth, async (tx) => {
      const orgId = auth.organization?.id ?? '';
      const families = await this.latest(tx, groupId);
      const result = [];
      for (const family of families) {
        if (!family.model_id) continue;
        const lines = await this.linesOf(tx, family.model_id, orgId);
        result.push({
          key: family.key,
          name: family.name,
          weightedGapPercent:
            family.weighted_gap_percent === null ? null : Number(family.weighted_gap_percent),
          gaps: lines.map((line) => ({
            relationshipId: line.relationship_id,
            supplier: line.supplier,
            gapPercent: Number(line.gap_percent),
          })),
        });
      }
      return categoryCostSchema.parse({ families: result });
    });
  }

  /** Blatt „Soll-Kosten“ einer Familie (Vorlage K8-Soll-Kosten) */
  view(auth: AuthContext, groupId: string, key: string): Promise<ShouldCostView> {
    return this.scope(auth, async (tx) => {
      const orgId = auth.organization?.id ?? '';
      const [family] = await this.latest(tx, groupId, key);
      if (!family?.model_id || family.should_cents === null || !family.built_at) throw notFound();
      const model = costFamilyModelSchema.parse(family.model);
      const lines = await this.linesOf(tx, family.model_id, orgId);
      // Lieferanten, die laut Strategie auslaufen (Supplier Map „beenden“), sind nicht gerechnet
      const phasedOut = (
        await tx.execute<{ body: unknown }>(sql`
          select i.body from strategy_item i join strategy_part p on p.id = i.part_id
          join strategy_version v on v.id = p.version_id
          where v.material_group_id = ${groupId} and v.status = 'freigegeben' and i.kind = 'map'`)
      ).rows.flatMap((row) => {
        const body = strategyItemBodySchema.safeParse(row.body).data;
        return body?.targetType === 'beenden' ? [body.title] : [];
      });
      const processLabel = [...new Set(model.process.map((step) => step.source.label))];
      return shouldCostViewSchema.parse({
        family: {
          key: family.key,
          name: family.name,
          description: family.description,
          parts: family.parts,
          partsTotal: family.parts_total,
        },
        builtAt: new Date(family.built_at).toISOString(),
        unit: model.unit,
        shouldCents: family.should_cents,
        currency: family.currency,
        blocks: blocksSchema.parse(family.blocks),
        gaps: lines.map((line) => ({
          relationshipId: line.relationship_id,
          supplier: line.supplier,
          shouldCents: line.should_cents,
          actualCents: line.actual_cents,
          gapPercent: Number(line.gap_percent),
          volumeCents: Number(line.volume_cents),
          drivers: driversSchema.safeParse(line.drivers).data ?? ([] as CostDriver[]),
        })),
        weightedGapPercent:
          family.weighted_gap_percent === null ? null : Number(family.weighted_gap_percent),
        certainty: family.certainty ?? 'mittel',
        basis: [
          {
            label: 'Teilestamm und Stücklisten',
            detail: `${family.parts_total}`,
            certainty: 'hoch',
          },
          { label: 'Prozesszeiten', detail: processLabel.join(', '), certainty: 'mittel' },
          { label: 'Preise', detail: 'Bestellungen 12 Monate', certainty: 'hoch' },
        ],
        skipped: z.array(z.string()).safeParse(family.skipped).data ?? [],
        phasedOut,
      });
    });
  }
}
