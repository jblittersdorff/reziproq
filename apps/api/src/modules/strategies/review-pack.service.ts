import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  backedSentence,
  type DueItem,
  type ReviewPackContent,
  type ReviewPackView,
  type ReviewRecord,
  reviewPackContentSchema,
  reviewPackViewSchema,
  type SentenceFact,
  scenarioPathSchema,
  sentenceFactSchema,
  strategyItemBodySchema,
  workdaysBefore,
} from '@reziproq/shared';
import { z } from 'zod';
import { TenantDatabase } from '../../common/database.module.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { berlinDate } from '../today/berlin.js';
import { HypothesesService } from './hypotheses.service.js';

// RV-01 Review nach Ausnahme (K8-f, E-K8-7, E-K8-23). `review.draft` entwirft die Vorlage im
// Morgenlauf 10 Arbeitstage vor dem Review der geltenden Strategie (`strategy_version.review_on`):
// Kernaussage aus der Engine, Pipeline nur EBIT, zur Entscheidung nur Abweichungen ohne
// Entscheidung, zur Kenntnis entschiedene, Hypothesen, Ziele mit Abweichungen, Entwurf der nächsten
// Version. Senden (`review.send`) und Beschlüsse festhalten (`review.record`) nur der Lead.

export const reviewSendTool = 'review.send';
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null);
const kilo = (cents: number) => Math.round(cents / 100_000);
const dayMonth = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}.`;
const months = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];

type Fact = SentenceFact;

const dimensionLabels: Record<string, string> = {
  lieferkette: 'Lieferkette',
  qualitaet: 'Qualität',
  kosten: 'Kosten',
  technologie: 'Technologie',
  nachhaltigkeit: 'Nachhaltigkeit',
};
const decimal = (value: number) => value.toLocaleString('de-DE', { maximumFractionDigits: 1 });

/**
 * Inhalt der Vorlage aus Strategie, Wertkonto und Zielwächtern (RV-01 Ablauf 2). Jede Zahl, die
 * die Vorlage nennt, steht in `facts` (T8-RV1); die Pipeline zeigt nur EBIT, nie addiert.
 */
async function buildPack(
  tx: TenantTransaction,
  hypotheses: HypothesesService,
  input: { orgId: string; groupId: string; versionId: string; reviewOn: string },
): Promise<{ content: ReviewPackContent; facts: Fact[]; nextVersionId: string | null }> {
  const facts: Fact[] = [];
  const fact = (key: string, value: number | string, label: string, unit?: string) => {
    facts.push({
      key,
      value,
      ...(unit ? { unit } : {}),
      source: { objectType: 'material_group', objectId: input.groupId, label },
    });
    return value;
  };
  const [group] = (
    await tx.execute<{ name: string; board: string | null; version: number }>(sql`
      select g.name, v.board, v.version from material_group g
      join strategy_version v on v.id = ${input.versionId}
      where g.id = ${input.groupId}`)
  ).rows;
  if (!group) throw notFound();
  const steering = await hypotheses.steeringOf(tx, input.groupId);
  const ebit = steering.pipeline.find((row) => row.valueType === 'ebit');
  // Vergaben seit der Freigabe: Hypothese bestätigt, Wirkung beschlossen
  const awards = (
    await tx.execute<{
      title: string;
      family: string | null;
      starts_on: string;
      ebit: string | number;
      decided_at: Date | string;
      hypothesis: string | null;
      option_code: string;
      initiative: string | null;
    }>(sql`
      select e.title, f.name as family, e.starts_on::text as starts_on, a.ebit_year_cents as ebit,
        a.decided_at, h.code as hypothesis, a.option_code, i.body ->> 'title' as initiative
      from sourcing_award a
      join sourcing_event e on e.id = a.sourcing_event_id
      left join cost_family f on f.material_group_id = e.material_group_id and f.key = e.family
      left join hypothesis h on h.id = e.hypothesis_id
      left join strategy_item i on i.id = h.item_id
      where e.material_group_id = ${input.groupId}
      order by a.decided_at`)
  ).rows;
  const award = awards.at(-1);
  const pipeline: ReviewPackContent['pipeline'] = ebit
    ? [
        { stage: 'potenzial', range: ebit.potential, note: `Strategie V${group.version}` },
        {
          stage: 'beschlossen',
          range: ebit.decided,
          note: award
            ? `+${fact('award_ebit', kilo(Number(award.ebit)), 'Vergabe', 'T€')} T€ ${award.family ?? award.title} seit ${dayMonth(berlinDate(new Date(award.decided_at)))}`
            : null,
        },
        {
          stage: 'umgesetzt',
          range: ebit.implemented,
          note: award ? `${award.family ?? award.title} ab ${dayMonth(award.starts_on)}` : null,
        },
        { stage: 'gesichert', range: ebit.secured, note: null },
      ].map((entry) => {
        fact(`${entry.stage}_low`, kilo(entry.range.lowCents), 'Wert-Pipeline', 'T€');
        fact(`${entry.stage}_high`, kilo(entry.range.highCents), 'Wert-Pipeline', 'T€');
        return {
          stage: entry.stage as ReviewPackContent['pipeline'][number]['stage'],
          lowCents: entry.range.lowCents,
          highCents: entry.range.highCents,
          note: entry.note,
        };
      })
    : [];
  // Zur Kenntnis: Entscheidungen über Anteile (SZ-01), mit Anlass und Folge
  const shareDecisions = (
    await tx.execute<{
      run_id: string;
      option_code: string;
      decided_at: Date | string;
      paths: unknown;
      year: number;
      options: unknown;
      code: string | null;
      supplier: string | null;
      evidence: unknown;
      assumption: string | null;
    }>(sql`
      select d.scenario_run_id as run_id, d.option_code, d.decided_at, m.paths, m.year,
        r.options, h.code,
        (select coalesce(side.display_name, o.name) from assumption a
          join relationship rel on rel.id = nullif(a.rule ->> 'relationshipId', '')::uuid
          join organization o on o.id = rel.supplier_org_id
          left join relationship_side side on side.relationship_id = rel.id
            and side.org_id = ${input.orgId}
          where a.hypothesis_id = h.id and a.rule ? 'relationshipId' order by a.code limit 1)
          as supplier,
        (select c.evidence from assumption a
          join lateral (select x.state, x.evidence from assumption_check x
            where x.assumption_id = a.id order by x.checked_at desc, x.id desc limit 1) c
            on c.state = 'verletzt'
          where a.hypothesis_id = h.id order by a.code limit 1) as evidence,
        (select a.text from assumption a
          join lateral (select x.state from assumption_check x
            where x.assumption_id = a.id order by x.checked_at desc, x.id desc limit 1) c
            on c.state = 'verletzt'
          where a.hypothesis_id = h.id order by a.code limit 1) as assumption
      from share_decision d
      join scenario_run r on r.id = d.scenario_run_id
      join share_model m on m.id = r.model_id
      left join hypothesis h on h.id = d.trigger_hypothesis_id
      where d.material_group_id = ${input.groupId}
      order by d.decided_at`)
  ).rows;
  const decidedCodes = new Set(shareDecisions.flatMap((row) => (row.code ? [row.code] : [])));
  const notes: ReviewPackContent['notes'] = shareDecisions.map((row) => {
    const path = z
      .array(scenarioPathSchema)
      .safeParse(row.paths)
      .data?.find((entry) => entry.key === row.option_code);
    const option = z
      .array(z.object({ key: z.string(), supply: z.number() }))
      .safeParse(row.options)
      .data?.find((entry) => entry.key === row.option_code);
    // Beleg der verletzten Annahme: der verschobene Termin (WT-01, K8-a.2)
    const observed = z
      .object({ observed: z.object({ kind: z.string(), on: z.string().optional() }).nullable() })
      .safeParse(row.evidence).data?.observed;
    const moved = observed?.kind === 'termin' && observed.on ? observed.on.slice(0, 10) : undefined;
    const supply = option
      ? fact(`versorgung_${row.option_code}`, option.supply, 'Anteile', '%')
      : null;
    return {
      key: `anteile:${row.run_id}`,
      supplier: row.supplier,
      title: `${row.supplier ?? group.name}: ${moved ? `${row.assumption?.split(' ')[0] ?? 'Termin'} erst ${dayMonth(moved)}` : (row.assumption ?? 'Annahme verletzt')}`,
      detail: [
        `entschieden am ${dayMonth(berlinDate(new Date(row.decided_at)))}: ${path?.title ?? `Option ${row.option_code}`}`,
        supply !== null ? `Versorgung ${row.year} ${supply} %` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      href: `/mappe/anteile/${row.run_id}`,
    };
  });
  // Zur Entscheidung: Ziele, deren Kennzahl bei einem Lieferanten den Plan bricht (T8-RV2)
  const decisions: ReviewPackContent['decisions'] = [];
  const goalDeviations: ReviewPackContent['goals']['deviations'] = [];
  const goalItems = (
    await tx.execute<{ body: unknown }>(sql`
      select i.body from strategy_item i join strategy_part p on p.id = i.part_id
      where p.version_id = ${input.versionId} and i.kind = 'ziel'
        and i.state in ('gewaehlt', 'bestaetigt')`)
  ).rows.flatMap((row) => {
    const body = strategyItemBodySchema.safeParse(row.body).data;
    return body?.watch ? [{ ...body, watch: body.watch }] : [];
  });
  const map = (
    await tx.execute<{ body: unknown }>(sql`
      select i.body from strategy_item i join strategy_part p on p.id = i.part_id
      where p.version_id = ${input.versionId} and i.kind = 'map'`)
  ).rows.flatMap((row) => {
    const body = strategyItemBodySchema.safeParse(row.body).data;
    return body ? [body] : [];
  });
  const reviewMonth = Number(input.reviewOn.slice(5, 7));
  for (const watched of steering.goals) {
    if (watched.target === null || watched.start === null) continue;
    const goal = { ...watched, target: watched.target, start: watched.start };
    const config = goalItems.find((item) => item.title === goal.title)?.watch;
    const down = goal.target < goal.start;
    const readings = config
      ? (
          await tx.execute<{ value: string | number; measured_on: string; supplier: string }>(sql`
            select distinct on (k.relationship_id) k.value, k.measured_on::text as measured_on,
              coalesce(side.display_name, o.name) as supplier
            from kpi_reading k
            join relationship rel on rel.id = k.relationship_id
            join organization o on o.id = rel.supplier_org_id
            left join relationship_side side on side.relationship_id = rel.id
              and side.org_id = ${input.orgId}
            where k.key = ${config.kpi} and k.relationship_id is not null
              and k.measured_on <= ${input.reviewOn}
            order by k.relationship_id, k.measured_on desc, k.created_at desc`)
        ).rows
      : [];
    const breaches = readings.filter((row) =>
      down ? Number(row.value) > goal.target : Number(row.value) < goal.target,
    );
    for (const row of breaches) {
      const value = Number(row.value);
      const month = months[Number(row.measured_on.slice(5, 7)) - 1] ?? '';
      const unit = goal.metric?.includes('ppm') ? 'ppm' : (goal.metric ?? '');
      const share = map.find((item) => item.title === row.supplier)?.shareTarget ?? null;
      fact(`abweichung_${row.supplier}`, value, goal.title, unit);
      fact(`plan_${row.supplier}`, goal.target, goal.title, unit);
      const checkpoint = months[(reviewMonth + 2) % 12] ?? '';
      decisions.push({
        key: `ziel:${goal.itemId}:${row.supplier}`,
        supplier: row.supplier,
        title: `${row.supplier}: ${value} ${unit} im ${month}, Plan ${goal.target}`,
        options: [
          {
            key: 'A',
            text: `Qualitätsplan mit 8D und Programm gegen die Ursache, Prüfpunkt ${checkpoint}`,
          },
          ...(share !== null && share > 3
            ? [
                {
                  key: 'B',
                  text: `Anteil ${Number(input.reviewOn.slice(0, 4)) + 1} von ${fact(`anteil_${row.supplier}`, share, 'Supplier Map', '%')} auf ${share - 3} % senken`,
                },
              ]
            : []),
        ],
        chosen: null,
        note: null,
      });
      fact(`anteil_neu_${row.supplier}`, (share ?? 0) - 3, 'Supplier Map', '%');
    }
    if (goal.state === 'gefaehrdet' || breaches.length > 0) {
      const unit = goal.metric?.includes('ppm') ? ' ppm' : '';
      const actual =
        goal.actual === null ? null : fact(`ist_${goal.itemId}`, goal.actual, goal.title);
      fact(`ziel_${goal.itemId}`, goal.target, goal.title);
      goalDeviations.push({
        title: goal.title,
        detail: [
          goal.dimension ? (dimensionLabels[goal.dimension] ?? goal.dimension) : null,
          actual !== null
            ? breaches.length > 0
              ? `${decimal(Number(actual))}${unit} über alle${breaches.map((row) => `, ${row.supplier} ${decimal(Number(row.value))}`).join('')}`
              : `Ist ${decimal(Number(actual))}${unit}`
            : null,
          `Ziel ${decimal(goal.target)}`,
        ]
          .filter(Boolean)
          .join(' · '),
        state: 'gefaehrdet',
      });
    }
  }
  // Hypothesen mit Stand; bestätigte mit Vergabe, gefährdete mit der Entscheidung
  const hypothesisRows: ReviewPackContent['hypotheses'] = steering.hypotheses.map((row) => {
    const awarded = awards.find((entry) => entry.hypothesis === row.code);
    const decided = shareDecisions.find((entry) => entry.code === row.code);
    const path = decided
      ? z
          .array(scenarioPathSchema)
          .safeParse(decided.paths)
          .data?.find((entry) => entry.key === decided.option_code)
      : undefined;
    return {
      code: row.code,
      claim: row.claim,
      detail: awarded
        ? `vergeben ${dayMonth(berlinDate(new Date(awarded.decided_at)))} · ${fact(`ebit_${row.code}`, kilo(Number(awarded.ebit)), 'Vergabe', 'T€')} T€ EBIT im Jahr`
        : path
          ? `angepasst: ${path.detail}`
          : row.critical
            ? `${row.critical.code} ${row.critical.text}`
            : 'alle Annahmen im Plan',
      certainty: row.certainty,
      state: row.state,
      href: `/warengruppen/${input.groupId}/hypothesen/${row.code}`,
    };
  });
  // Hypothesen gefährdet ohne Entscheidung gehören zur Entscheidung (nie zur Kenntnis, T8-RV2)
  for (const row of steering.hypotheses) {
    if (row.state !== 'gefaehrdet' || decidedCodes.has(row.code)) continue;
    decisions.push({
      key: `hypothese:${row.code}`,
      supplier: null,
      title: `${row.code} gefährdet: ${row.claim}`,
      options: [
        { key: 'A', text: 'Hypothese anpassen und Folgen als Entwürfe weitergeben' },
        { key: 'B', text: 'Hypothese verwerfen' },
      ],
      chosen: null,
      note: null,
    });
  }
  // Entwurf der nächsten Version mit den Änderungen aus den Entscheidungen
  const [next] = (
    await tx.execute<{ id: string; version: number }>(sql`
      select id, version from strategy_version
      where material_group_id = ${input.groupId} and status in ('entwurf', 'vorgelegt', 'wiedervorlage')
      order by version desc limit 1`)
  ).rows;
  const changes = [
    ...shareDecisions.flatMap((row) => {
      const path = z
        .array(scenarioPathSchema)
        .safeParse(row.paths)
        .data?.find((entry) => entry.key === row.option_code);
      const mandate = path?.cascade.find((hint) => hint.kind === 'mandat');
      return [
        ...(row.code && path ? [{ title: `${row.code} angepasst`, detail: path.detail }] : []),
        ...(mandate ? [{ title: 'Supplier Map', detail: mandate.text }] : []),
      ];
    }),
    ...awards.flatMap((row) =>
      row.hypothesis
        ? [
            {
              title: `${row.hypothesis} bestätigt`,
              detail: `Initiative ${row.initiative ?? row.title} R3`,
            },
          ]
        : [],
    ),
  ];
  const decided = ebit?.decided;
  const lead = decisions[0];
  const statementFacts = facts;
  const statement = backedSentence(
    decided
      ? `Die Strategie liegt im Plan: ${kilo(decided.lowCents)} bis ${kilo(decided.highCents)} T€ EBIT sind beschlossen.${lead?.supplier ? ` ${lead.supplier} liegt über Plan; das muss das Gremium entscheiden.` : ''}`
      : null,
    statementFacts,
    'Reziproq hat zusammengestellt, was seit der Freigabe abweicht und was zu entscheiden ist.',
  );
  const quarter = Math.floor((reviewMonth - 1) / 3) + 1;
  const content = reviewPackContentSchema.parse({
    title: `Review ${group.name} Q${quarter}`,
    board: group.board,
    reviewOn: input.reviewOn,
    sendBy: workdaysBefore(input.reviewOn, 5),
    statement,
    sources: [
      `Strategie V${group.version}`,
      'Wertkonto',
      'Zielwächter',
      ...awards.map((row) => `Vergabe ${row.family ?? row.title}`),
    ],
    pipeline,
    decisions,
    notes,
    hypotheses: hypothesisRows,
    goals: {
      deviations: goalDeviations,
      others: steering.goals.length - goalDeviations.length,
    },
    nextVersion: next
      ? {
          version: next.version,
          href: `/warengruppen/${input.groupId}/strategie`,
          changes,
        }
      : null,
  });
  return { content, facts, nextVersionId: next?.id ?? null };
}

@Injectable()
export class ReviewPackService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(HypothesesService) private readonly hypotheses: HypothesesService,
  ) {}

  /**
   * `review.draft` (Morgenlauf): je geltender Strategie mit Reviewtag die Vorlage, sobald es 10
   * Arbeitstage oder weniger bis dahin sind; je Warengruppe und Tag einmal (T8-13)
   */
  async draftDue(tx: TenantTransaction, orgId: string, today: string): Promise<number> {
    const due = (
      await tx.execute<{ id: string; material_group_id: string; review_on: string }>(sql`
        select v.id, v.material_group_id, v.review_on::text as review_on
        from strategy_version v
        where v.org_id = ${orgId} and v.status = 'freigegeben' and v.review_on is not null
          and v.review_on >= ${today}
          and not exists (select 1 from review_pack p
            where p.material_group_id = v.material_group_id and p.review_on = v.review_on)`)
    ).rows.filter((row) => workdaysBefore(row.review_on, 10) <= today);
    let made = 0;
    for (const row of due) {
      const pack = await buildPack(tx, this.hypotheses, {
        orgId,
        groupId: row.material_group_id,
        versionId: row.id,
        reviewOn: row.review_on,
      });
      await tx.execute(sql`
        insert into review_pack (org_id, material_group_id, version_id, next_version_id,
          review_on, draft_at, content, facts, state)
        values (${orgId}, ${row.material_group_id}, ${row.id}, ${pack.nextVersionId},
          ${row.review_on}, ${currentTime()}, ${JSON.stringify(pack.content)}::jsonb,
          ${JSON.stringify(pack.facts)}::jsonb, 'entwurf')
        on conflict on constraint review_pack_once do nothing`);
      made += 1;
    }
    return made;
  }

  private scope<T>(
    auth: AuthContext,
    work: (tx: TenantTransaction, orgId: string) => Promise<T>,
    readOnly = true,
  ): Promise<T> {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'warengruppen.sehen')) throw notFound();
    return this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      (tx) => work(tx, organization.id),
      { readOnly },
    );
  }

  private async packOf(tx: TenantTransaction, id: string) {
    if (!uuidPattern.test(id)) throw notFound();
    const [row] = (
      await tx.execute<{
        id: string;
        material_group_id: string;
        group_name: string;
        lead_user_id: string | null;
        lead_name: string | null;
        draft_at: Date | string;
        state: ReviewPackView['state'];
        content: unknown;
        facts: unknown;
        sent_by_name: string | null;
        sent_at: Date | string | null;
        recorded_by_name: string | null;
        recorded_at: Date | string | null;
      }>(sql`
        select p.id, p.material_group_id, g.name as group_name, g.lead_user_id,
          lead.name as lead_name, p.draft_at, p.state, p.content, p.facts,
          sender.name as sent_by_name, p.sent_at, recorder.name as recorded_by_name,
          p.recorded_at
        from review_pack p
        join material_group g on g.id = p.material_group_id
        left join app_user lead on lead.id = g.lead_user_id
        left join app_user sender on sender.id = p.sent_by
        left join app_user recorder on recorder.id = p.recorded_by
        where p.id = ${id}`)
    ).rows;
    if (!row) throw notFound();
    return row;
  }

  private viewOf(auth: AuthContext, row: Awaited<ReturnType<ReviewPackService['packOf']>>) {
    const lead = row.lead_user_id === auth.userId;
    return reviewPackViewSchema.parse({
      id: row.id,
      group: { id: row.material_group_id, name: row.group_name },
      lead:
        row.lead_user_id && row.lead_name ? { id: row.lead_user_id, name: row.lead_name } : null,
      draftAt: iso(row.draft_at),
      state: row.state,
      content: row.content,
      facts: z.array(sentenceFactSchema).safeParse(row.facts).data ?? [],
      sent: row.sent_by_name && row.sent_at ? { by: row.sent_by_name, at: iso(row.sent_at) } : null,
      recorded:
        row.recorded_by_name && row.recorded_at
          ? { by: row.recorded_by_name, at: iso(row.recorded_at) }
          : null,
      canSend: lead && row.state === 'entwurf',
      canRecord: lead && row.state === 'gesendet',
    });
  }

  view(auth: AuthContext, id: string): Promise<ReviewPackView> {
    return this.scope(auth, async (tx) => this.viewOf(auth, await this.packOf(tx, id)));
  }

  token(auth: AuthContext, id: string): Promise<{ confirm: string }> {
    return this.scope(
      auth,
      async (tx, orgId) => {
        const row = await this.packOf(tx, id);
        if (row.lead_user_id !== auth.userId) throw forbidden();
        return {
          confirm: await issueConfirmToken(tx, {
            orgId,
            userId: auth.userId,
            purpose: reviewSendTool,
            objectType: 'review_pack',
            objectId: row.id,
          }),
        };
      },
      false,
    );
  }

  /** `review.send`: nur der Lead mit Token; bis dahin bleibt die Vorlage Entwurf (T8-13) */
  send(auth: AuthContext, id: string, token: string): Promise<ReviewPackView> {
    return this.scope(
      auth,
      async (tx) => {
        const row = await this.packOf(tx, id);
        if (row.lead_user_id !== auth.userId) throw forbidden();
        if (row.state !== 'entwurf') {
          throw new ConflictException({ statusCode: 409, code: 'schon_gesendet' });
        }
        if (
          !uuidPattern.test(token) ||
          !(await consumeConfirmToken(tx, token, reviewSendTool, 'review_pack', row.id))
        ) {
          throw new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
        }
        await tx.execute(sql`
          update review_pack set state = 'gesendet', sent_by = ${auth.userId},
            sent_at = ${currentTime()}
          where id = ${row.id}`);
        return this.viewOf(auth, await this.packOf(tx, row.id));
      },
      false,
    );
  }

  /**
   * `review.record`: Beschlüsse im Termin, nur der Lead; je Entscheidung eine Aufgabe mit Person
   * und Frist beim Lead (RV-01 Ablauf 4)
   */
  record(auth: AuthContext, id: string, body: ReviewRecord): Promise<ReviewPackView> {
    return this.scope(
      auth,
      async (tx, orgId) => {
        const row = await this.packOf(tx, id);
        if (row.lead_user_id !== auth.userId) throw forbidden();
        if (row.state !== 'gesendet') {
          throw new ConflictException({ statusCode: 409, code: 'nicht_gesendet' });
        }
        const content = reviewPackContentSchema.parse(row.content);
        const [person] = (
          await tx.execute<{ name: string }>(
            sql`select name from app_user where id = ${auth.userId}`,
          )
        ).rows;
        const now = currentTime();
        const due = berlinDate(new Date(now.getTime() + 14 * 86_400_000));
        const decisions = content.decisions.map((item) => {
          const chosen = body.decisions.find((entry) => entry.key === item.key);
          return chosen && item.options.some((option) => option.key === chosen.option)
            ? { ...item, chosen: chosen.option, note: chosen.note }
            : item;
        });
        for (const item of decisions) {
          const option = item.options.find((entry) => entry.key === item.chosen);
          if (!option) continue;
          const [relationship] = item.supplier
            ? (
                await tx.execute<{ id: string }>(sql`
                  select r.id from relationship r
                  join organization o on o.id = r.supplier_org_id
                  left join relationship_side side on side.relationship_id = r.id
                    and side.org_id = ${orgId}
                  where coalesce(side.display_name, o.name) = ${item.supplier}
                    and r.buyer_org_id = ${orgId}
                  limit 1`)
              ).rows
            : [];
          if (!relationship) continue;
          await tx.execute(sql`
            insert into task (relationship_id, org_id, space, title, description, owner_user_id,
              owner_name, due_date, status, source_type, created_by, created_by_name)
            values (${relationship.id}, ${orgId}, 'buyer_private',
              ${`${content.title}: ${option.text}`.slice(0, 200)},
              ${`Beschluss im ${content.title} (${item.title})${item.note ? `: ${item.note}` : ''}`},
              ${auth.userId}, ${person?.name ?? ''}, ${due}, 'open', 'manual', ${auth.userId},
              ${person?.name ?? ''})`);
        }
        await tx.execute(sql`
          update review_pack set state = 'beschlossen', recorded_by = ${auth.userId},
            recorded_at = ${now},
            content = ${JSON.stringify({ ...content, decisions })}::jsonb
          where id = ${row.id}`);
        return this.viewOf(auth, await this.packOf(tx, row.id));
      },
      false,
    );
  }

  /** Heute: „Review <Warengruppe> <Quartal> vorbereiten“ beim Lead bis zum Senden */
  async dueItems(auth: AuthContext): Promise<DueItem[]> {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'warengruppen.sehen')) return [];
    const rows = await this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) =>
        (
          await tx.execute<{ id: string; content: unknown }>(sql`
            select p.id, p.content from review_pack p
            join material_group g on g.id = p.material_group_id
            where p.state = 'entwurf' and g.lead_user_id = ${auth.userId}
            order by p.review_on, p.id`)
        ).rows,
      { readOnly: true },
    );
    return rows.flatMap((row): DueItem[] => {
      const content = reviewPackContentSchema.safeParse(row.content).data;
      if (!content) return [];
      return [
        {
          id: row.id,
          kind: 'review_pack',
          supplier: '',
          detail: content.title,
          dueDate: content.sendBy,
          href: `/mappe/review/${row.id}`,
        },
      ];
    });
  }
}
