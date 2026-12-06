import { createHash } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { auditedChange, currentTime, schema, sql, type TenantTransaction } from '@reziproq/db';
import {
  countsInReport,
  reportDueOn,
  reportMonthLabel,
  reportPeriodOf,
  reportPeriodOn,
  reportSlug,
  type SentenceFact,
  type ValueReportBody,
  type ValueReportFigures,
  type ValueReportPage,
  valueReportBody,
  valueReportPageSchema,
} from '@reziproq/shared';
import { AccountStore, ActionDueStore, TenantDatabase } from '../../common/database.module.js';
import { inOrgClock } from '../../common/org-clock.js';
import { workerEnabled } from '../agents/worker-levels.js';
import { actorOf } from '../audit/actor.js';
import { valueReportAudit } from '../audit/audited-objects.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { EmailService } from '../email/email.service.js';
import { strategyPartsOf, valueOfParts } from '../strategies/strategies.service.js';
import { berlinDate } from '../today/berlin.js';
import {
  annualGoalOf,
  bookingsOf,
  calendarOf,
  currencyOf,
  initiativesOf,
  potentialsOf,
  relationshipsOf,
  rushOrdersOf,
  supplierEstimatesOf,
  valuesOf,
} from './value-data.js';
import { fiscalPosition, resultsOf } from './value-figures.js';
import { maySendReport, reportRecipientOf } from './value-report-due.js';

// WB-01 (K4-f.1, E-K4-31 bis E-K4-33): Wertbericht. Am ersten Montag des Monats um 06:00 legt
// Reziproq den Entwurf für den Vormonat an und schreibt ihn bis zum Senden jeden Morgen fort; der
// Entwurf zeigt immer den Stand der Engine von heute (wie Ergebnisse, Zeitraum Jahr). Senden dürfen
// Admin und Lead einer Warengruppe, bindend für den gezeigten Stand (Token); gesendet wird eine
// eingefrorene Fassung an die Person aus den Einstellungen, die Mail nennt nur Titel und Link.

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const missing = () => new NotFoundException({ statusCode: 404, code: 'bericht_fehlt' });
const systemUser = 'system:wertbericht';
export const valueReportWorkerKey = 'value_report';

const iso = (value: Date | string) =>
  (value instanceof Date ? value : new Date(value)).toISOString();
const dateOf = (value: Date | string) =>
  value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);

/** Stand des Entwurfs: Senden gilt nur für genau diese Zahlen (wie die Mappe, E-K4-13) */
export const reportToken = (period: string, facts: SentenceFact[]) =>
  createHash('sha256')
    .update(JSON.stringify({ period, facts: facts.map((fact) => [fact.key, fact.value]) }))
    .digest('base64url')
    .slice(0, 24);

type ReportRow = {
  id: string;
  period: string;
  status: 'entwurf' | 'gesendet';
  drafted_at: Date | string;
  updated_at: Date | string;
  due_on: Date | string;
  body: ValueReportBody | null;
  facts: SentenceFact[] | null;
  recipients: string[];
  recipient_names: string[];
  sent_at: Date | string | null;
  sent_by_name: string | null;
};

/**
 * Zahlen aus der Engine für den Bericht eines Monats: gesichert im Geschäftsjahr nach Bestätigung
 * (E-K4-9), in Prüfung, Jahresziel, die größte Mappe, Potenziale seit dem letzten gesendeten
 * Bericht, Reibung und Wert für Lieferanten. Rechnet über alle Beziehungen der Organisation.
 */
/**
 * Z (Vorlage K4-Wertbericht, E-K4-33): die offene Strategie mit dem größten EBIT ist die Entscheidung,
 * die nötig ist; Wert aus ihren Initiativen (K6-c), mit den Vorschlägen (E-K8-24)
 */
async function openStrategyOf(
  tx: TenantTransaction,
  orgId: string,
): Promise<ValueReportFigures['strategy']> {
  const versions = (
    await tx.execute<{ id: string; name: string }>(sql`
      select v.id, g.name from strategy_version v
      join material_group g on g.id = v.material_group_id
      where v.org_id = ${orgId} and v.status in ('entwurf', 'vorgelegt', 'wiedervorlage')
      order by g.name, v.version`)
  ).rows;
  let best: ValueReportFigures['strategy'] = null;
  for (const version of versions) {
    // E-K8-24: Vorschläge zählen mit, verworfene nicht (Vorlage K4-Wertbericht: 210 bis 310 T€)
    const ebit = valueOfParts(await strategyPartsOf(tx, version.id), countsInReport).totals.find(
      (total) => total.valueType === 'ebit',
    );
    if (ebit && ebit.highCents > 0 && (!best || ebit.highCents > best.highCents)) {
      best = { groupName: version.name, lowCents: ebit.lowCents, highCents: ebit.highCents };
    }
  }
  return best;
}

export async function reportFiguresOf(
  tx: TenantTransaction,
  input: { orgId: string; organizationName: string; period: string },
): Promise<ValueReportFigures> {
  const { orgId, organizationName, period } = input;
  const calendar = await calendarOf(tx, orgId);
  const { fiscalYear } = fiscalPosition(calendar.today, calendar.startMonth);
  const currency = await currencyOf(tx);
  const relationships = await relationshipsOf(tx, orgId, fiscalYear);
  const ids = relationships.map((entry) => entry.id);
  const initiatives = await initiativesOf(tx, ids);
  const results = resultsOf({
    period: 'jahr',
    calendar,
    currency,
    organizationName,
    annualGoalCents: await annualGoalOf(tx, orgId, fiscalYear),
    relationships,
    initiatives,
    bookings: await bookingsOf(tx, ids, currency),
    potentials: await potentialsOf(tx, ids),
    values: await valuesOf(
      tx,
      initiatives.map((entry) => entry.id),
    ),
    supplierEstimates: await supplierEstimatesOf(tx, ids, fiscalYear),
    rushOrders: await rushOrdersOf(tx, ids, calendar.today),
  });
  const total = (type: 'ebit' | 'cost_avoidance' | 'cash') =>
    results.totals.find((entry) => entry.valueType === type);
  const ebit = total('ebit');
  const [previous] = (
    await tx.execute<{ period: string; sent_at: Date | string; body: ValueReportBody | null }>(sql`
      select period::text as period, sent_at, body from value_report
      where org_id = ${orgId} and status = 'gesendet' and period < ${period}
      order by period desc limit 1`)
  ).rows;
  const names = new Map(relationships.map((entry) => [entry.id, entry.name]));
  // Neu oder neu gerechnet seit dem letzten Bericht (Lauf des Wertfinders), sonst seit Monatsbeginn
  const since = previous ? iso(previous.sent_at) : `${period}T00:00:00Z`;
  const fresh =
    ids.length === 0
      ? []
      : (
          await tx.execute<{
            title: string;
            relationship_id: string;
            low: string | number;
            high: string | number;
          }>(sql`select o.title, o.relationship_id, o.buyer_low_cents as low,
              o.buyer_high_cents as high
            from value_opportunity o left join agent_run r on r.id = o.run_id
            where o.relationship_id = any(${`{${ids.join(',')}}`}::uuid[]) and o.status = 'new'
              and o.impact_type = 'ebit' and o.confidence <> 'low'
              and coalesce(r.started_at, o.created_at) > ${since}::timestamptz
            order by o.buyer_low_cents desc, o.title`)
        ).rows;
  const friction = results.friction;
  const [replacement] = friction
    ? (
        await tx.execute<{ title: string }>(sql`select title from value_opportunity
          where relationship_id = ${friction.relationshipId} and template_key = 'forecast_sharing'
            and status in ('new', 'adopted')
          order by created_at, id limit 1`)
      ).rows
    : [];
  return {
    period,
    fiscalYear,
    currency,
    securedEbitCents: ebit?.securedCents ?? 0,
    reviewEbitCents: ebit?.inReviewCents ?? 0,
    costAvoidanceCents: total('cost_avoidance')?.securedCents ?? 0,
    cashCents: total('cash')?.securedCents ?? 0,
    targetCents: ebit?.targetCents ?? null,
    previous: previous
      ? {
          period: previous.period,
          sentOn: dateOf(previous.sent_at),
          securedEbitCents: previous.body?.figures.securedEbitCents ?? 0,
        }
      : null,
    review: results.next
      ? {
          initiativeTitle: results.next.initiativeTitle,
          relationshipName: results.next.relationshipName,
          cents: results.next.cents,
        }
      : null,
    strategy: await openStrategyOf(tx, orgId),
    potentials: fresh.map((row) => ({
      title: row.title,
      relationshipName: names.get(row.relationship_id) ?? '',
      lowCents: Number(row.low),
      highCents: Number(row.high),
    })),
    friction: friction
      ? {
          name: friction.name,
          rushOrders: friction.rushOrders,
          lowCents: friction.lowCents,
          highCents: friction.highCents,
          replacedBy: replacement?.title ?? null,
        }
      : null,
    supplierEstimate: results.supplierEstimate,
  };
}

@Injectable()
export class ValueReportService {
  private readonly logger = new Logger(ValueReportService.name);

  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(AccountStore) private readonly accounts: AccountStore,
    @Inject(ActionDueStore) private readonly store: ActionDueStore,
    @Inject(EmailService) private readonly email: EmailService,
  ) {}

  private scope(auth: AuthContext) {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'wirkung.sehen')) throw forbidden();
    return organization;
  }

  /** Bericht eines Monats (`2026-10`): Entwurf mit dem Stand von heute oder gesendete Fassung */
  page(auth: AuthContext, slug: string): Promise<ValueReportPage> {
    const organization = this.scope(auth);
    return this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      (tx) => this.load(tx, auth, organization, slug),
      { readOnly: true },
    );
  }

  private async load(
    tx: TenantTransaction,
    auth: AuthContext,
    organization: { id: string; name: string },
    slug: string,
  ): Promise<ValueReportPage> {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(slug)) throw missing();
    const period = reportPeriodOf(slug);
    const [row] = (
      await tx.execute<ReportRow>(sql`select id, period::text as period, status, drafted_at,
          updated_at, due_on, body, facts, recipients, recipient_names, sent_at, sent_by_name
        from value_report where org_id = ${organization.id} and period = ${period}`)
    ).rows;
    if (!row) throw missing();
    const draft = row.status === 'entwurf';
    const { body, facts } =
      draft || !row.body || !row.facts
        ? valueReportBody(
            await reportFiguresOf(tx, {
              orgId: organization.id,
              organizationName: organization.name,
              period,
            }),
          )
        : { body: row.body, facts: row.facts };
    const setting = draft ? await reportRecipientOf(tx, organization.id) : null;
    const recipient = draft
      ? setting && { userId: setting.userId, name: setting.name }
      : row.recipients[0]
        ? { userId: row.recipients[0], name: row.recipient_names[0] ?? row.recipients[0] }
        : null;
    const canSend =
      draft && (await maySendReport(tx, { userId: auth.userId, admin: auth.orgRole === 'admin' }));
    // E-K4-32: Verantwortlich sind die Admins (Frist in Heute); senden dürfen auch Leads
    const senders = (
      await tx.execute<{ name: string }>(sql`select name from app_user
        where organization_id = ${organization.id} and org_role = 'admin'
        order by name`)
    ).rows.map((entry) => entry.name);
    const earlier = (
      await tx.execute<{
        period: string;
        status: 'entwurf' | 'gesendet';
        sent_at: Date | string | null;
        recipient: string | null;
      }>(sql`select period::text as period, status, sent_at, recipient_names[1] as recipient
        from value_report where org_id = ${organization.id} and period < ${period}
        order by period desc limit 12`)
    ).rows;
    return valueReportPageSchema.parse({
      period,
      status: row.status,
      draftedAt: iso(row.drafted_at),
      updatedAt: iso(row.updated_at),
      dueOn: dateOf(row.due_on),
      body,
      facts,
      recipient,
      sentAt: row.sent_at ? iso(row.sent_at) : null,
      sentByName: row.sent_by_name,
      canSend,
      senders,
      token: canSend ? reportToken(period, facts) : null,
      earlier: earlier.map((entry) => ({
        period: entry.period,
        status: entry.status,
        sentAt: entry.sent_at ? iso(entry.sent_at) : null,
        recipientName: entry.recipient,
      })),
      today: berlinDate(currentTime()),
    }) satisfies ValueReportPage;
  }

  /**
   * Senden (bindend, E-K4-32): nur für den gezeigten Stand (Token), mit Empfänger aus den
   * Einstellungen. Friert Kernaussage, Punkte und Fakten ein; die Mail nennt Titel und Link.
   */
  send(auth: AuthContext, slug: string, token: string): Promise<ValueReportPage> {
    const organization = this.scope(auth);
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, async (tx) => {
      if (!(await maySendReport(tx, { userId: auth.userId, admin: auth.orgRole === 'admin' })))
        throw forbidden();
      const current = await this.load(tx, auth, organization, slug);
      if (current.status !== 'entwurf') {
        throw new ConflictException({ statusCode: 409, code: 'schon_gesendet' });
      }
      if (reportToken(current.period, current.facts) !== token) {
        throw new ConflictException({ statusCode: 409, code: 'stand_geaendert' });
      }
      const recipient = await reportRecipientOf(tx, organization.id);
      if (!recipient) throw new ConflictException({ statusCode: 409, code: 'kein_empfaenger' });
      const actor = await actorOf(tx, auth, organization.id);
      const title = `Wertbericht ${reportMonthLabel(current.period)} von ${actor.name}`;
      await auditedChange(tx, actor, valueReportAudit, async () => {
        const [updated] = await tx
          .update(schema.valueReport)
          .set({
            status: 'gesendet',
            body: current.body,
            facts: current.facts,
            recipients: [recipient.userId],
            recipientNames: [recipient.name],
            sentAt: currentTime(),
            sentBy: auth.userId,
            sentByName: actor.name,
          })
          .where(
            sql`${schema.valueReport.orgId} = ${organization.id}
                and ${schema.valueReport.period} = ${current.period}
                and ${schema.valueReport.status} = 'entwurf'`,
          )
          .returning({ id: schema.valueReport.id });
        if (!updated) throw new ConflictException({ statusCode: 409, code: 'schon_gesendet' });
        return {
          objectId: updated.id,
          relationshipId: null,
          action: 'updated' as const,
          before: { status: 'entwurf' },
          after: { status: 'gesendet', recipients: [recipient.name] },
          result: undefined,
          // IN-06: nur Titel und Link, nie Zahlen in der Mail
          email: this.email.prepare({
            recipient: recipient.email,
            template: 'notification',
            locale: recipient.locale ?? 'de',
            firstName: recipient.name.split(' ')[0] ?? recipient.name,
            title,
            link: `/wert/bericht/${reportSlug(current.period)}`,
          }),
        };
      });
      return this.load(tx, auth, organization, slug);
    });
  }

  /**
   * Morgens um 06:00: ab dem ersten Montag des Monats den Entwurf für den Vormonat anlegen; ein
   * offener Entwurf des Berichtsmonats wird fortgeschrieben. Gibt den Berichtsmonat zurück.
   */
  async ensureDraft(tx: TenantTransaction, orgId: string): Promise<string> {
    const now = currentTime();
    const period = reportPeriodOn(berlinDate(now));
    await tx.execute(sql`insert into value_report (org_id, period, status, drafted_at, updated_at,
        due_on)
      values (${orgId}, ${period}, 'entwurf', ${now.toISOString()}::timestamptz,
        ${now.toISOString()}::timestamptz, ${reportDueOn(period)})
      on conflict (org_id, period) do update set updated_at = excluded.updated_at
        where value_report.status = 'entwurf'`);
    return period;
  }

  /** Ein Durchlauf über die Käufer ohne Demo-Mandanten; für Regie und Tests mit Organisationen */
  async runDaily(organizationIds?: string[]): Promise<number> {
    const organizations = organizationIds ?? (await this.store.hintOrganizations());
    let drafts = 0;
    for (const orgId of organizations) {
      try {
        drafts += await inOrgClock(this.accounts, orgId, () =>
          this.tenant.run({ userId: systemUser, organizationId: orgId }, async (tx) => {
            if (!(await workerEnabled(tx, orgId, valueReportWorkerKey))) return 0;
            await this.ensureDraft(tx, orgId);
            return 1;
          }),
        );
      } catch (error) {
        this.logger.warn(
          `Wertbericht ${orgId}: ${error instanceof Error ? error.message : 'Fehler'}`,
        );
      }
    }
    return drafts;
  }
}
