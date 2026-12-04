import { createHash } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { auditedChange, currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  type AnswerDeal,
  type Deal,
  type DealList,
  type DealOffer,
  type DealOfferKind,
  type DealTerm,
  type DueItem,
  dealListSchema,
  dealMandateTerms,
  dealOptions,
  dealSchema,
  dealVariants,
  type ProposeDeal,
  previewLabelOf,
  type ShareCostRange,
  type SupplierApprovalRule,
  supplierApprovalRuleSchema,
  valueDealVariant,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import { actorOf } from '../audit/actor.js';
import { costRangeAudit, dealOfferAudit } from '../audit/audited-objects.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CustomersService } from '../customers/customers.service.js';
import { mandateForCheck } from '../mandates/mandates.service.js';
import { DealFollowups, type FollowupTarget } from './deal-followups.js';
import { checkAgainstMandate, recordCheck, relationshipLead, storedCheck } from './deal-mandate.js';
import { agreedTerms, dealStatus } from './deal-state.js';
import { costRangeOf, dealValueInputs } from './deal-value.js';

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const conflict = (code: string) => new ConflictException({ statusCode: 409, code });

type Side = 'buyer' | 'supplier';

interface Scope {
  tx: TenantTransaction;
  auth: AuthContext;
  side: Side;
  orgId: string;
  relationshipId: string;
}

/** Bindende Arten: senden oder bestätigen etwas für die eigene Seite (T5-19) */
const binding: readonly DealOfferKind[] = [
  'vorschlag',
  'gegenvorschlag',
  'annahme_mit_bedingung',
  'annahme',
  'bestaetigung',
];

type OfferRow = {
  id: string;
  version: number;
  side: Side;
  kind: DealOfferKind;
  terms: DealTerm[];
  reason: string | null;
  value_cents: number | string | null;
  currency: string;
  author_kind: 'mensch' | 'mit_reziproq' | 'reziproq';
  sent_by: string;
  sent_by_name: string;
  sent_at: Date | string;
  second_required: boolean;
  second_by_name: string | null;
  second_at: Date | string | null;
};

/**
 * DL-01 (K5-c.1, E-K5-14): Deal zwischen beiden Seiten einer Akte. Käufer arbeiten in ihrer Sitzung,
 * Lieferanten im Kontext genau eines Kunden. Jede Fassung ist geteilt und gehört der Seite, die sie
 * sendet; der Stand folgt aus der jüngsten Fassung. Senden ist bindend: nur ein Mensch mit dem Token
 * des gezeigten Stands (T5-19); beim Lieferanten Sponsor oder Admin, ab dem Wert aus der
 * Freigaberegel zusätzlich eine zweite Person (E-K5-3, T5-LP2).
 */
@Injectable()
export class DealsService {
  private readonly logger = new Logger(DealsService.name);

  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(CustomersService) private readonly customers: CustomersService,
    @Inject(DealFollowups) private readonly followups: DealFollowups,
  ) {}

  private scoped<T>(
    auth: AuthContext,
    relationshipId: string,
    side: Side,
    work: (scope: Scope) => Promise<T>,
  ): Promise<T> {
    if (side === 'supplier') {
      return this.customers.inCustomer(auth, relationshipId, (tx) =>
        work({ tx, auth, side, orgId: auth.organization?.id as string, relationshipId }),
      );
    }
    const organization = auth.organization;
    if (!organization?.buyer) throw forbidden();
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, async (tx) => {
      const [row] = (
        await tx.execute<{ id: string }>(sql`
          select id from relationship where id = ${relationshipId}
            and buyer_org_id = ${organization.id} and status = 'active'`)
      ).rows;
      if (!row) throw notFound();
      return work({ tx, auth, side, orgId: organization.id, relationshipId });
    });
  }

  /** Wer für die eigene Seite Bindendes senden darf: Admin, beim Käufer SRO oder Sponsor, beim Lieferanten Sponsor */
  private async mayBind(scope: Scope): Promise<boolean> {
    if (scope.auth.orgRole === 'admin') return true;
    const [row] = (
      await scope.tx.execute<{ team_role: string }>(sql`
        select team_role from relationship_member
        where relationship_id = ${scope.relationshipId} and org_id = ${scope.orgId}
          and user_id = ${scope.auth.userId}`)
    ).rows;
    return scope.side === 'supplier'
      ? row?.team_role === 'sponsor'
      : row?.team_role === 'sro' || row?.team_role === 'sponsor';
  }

  private async rule(scope: Scope): Promise<number | null> {
    if (scope.side !== 'supplier') return null;
    const [row] = (
      await scope.tx.execute<{ cents: number | string | null }>(sql`
        select second_person_from_cents as cents from supplier_approval_rule
        where org_id = ${scope.orgId} order by updated_at desc, id desc limit 1`)
    ).rows;
    return row?.cents === null || row?.cents === undefined ? null : Number(row.cents);
  }

  private async offers(scope: Scope, dealId: string): Promise<OfferRow[]> {
    return (
      await scope.tx.execute<OfferRow>(sql`
        select id, version, side, kind, terms, reason, value_cents, currency, author_kind, sent_by,
          sent_by_name, sent_at, second_required, second_by_name, second_at
        from deal_offer where deal_id = ${dealId} and visibility = 'shared'
        order by version`)
    ).rows;
  }

  private async read(scope: Scope, dealId: string): Promise<Deal> {
    const [row] = (
      await scope.tx.execute<{
        id: string;
        title: string;
        proposed_by_side: Side;
        answer_due: string | null;
      }>(sql`
        select id, title, proposed_by_side, answer_due::text as answer_due from deal
        where id = ${dealId} and relationship_id = ${scope.relationshipId} and visibility = 'shared'`)
    ).rows;
    if (!row) throw notFound();
    const rows = await this.offers(scope, dealId);
    const offers: DealOffer[] = rows.map((offer) => ({
      id: offer.id,
      version: offer.version,
      side: offer.side,
      kind: offer.kind,
      terms: offer.terms,
      reason: offer.reason,
      value:
        offer.value_cents === null
          ? null
          : { amountCents: Number(offer.value_cents), currency: offer.currency },
      authorKind: offer.author_kind,
      sentByName: offer.sent_by_name,
      sentAt: new Date(offer.sent_at).toISOString(),
      secondRequired: offer.second_required,
      secondByName: offer.second_by_name,
      secondAt: offer.second_at ? new Date(offer.second_at).toISOString() : null,
    }));
    // K5-c.3: Zusagen aus dem Deal (Aufgabe „Folgen aus Deals“ beim Käufer), beide Seiten sehen sie
    const commitments = (
      await scope.tx.execute<{
        id: string;
        title: string;
        side: Side;
        owner_name: string;
        due_on: string;
        status: string;
      }>(sql`
        select id, title, side, owner_name, due_on::text as due_on, status from commitment
        where relationship_id = ${scope.relationshipId} and source_type = 'deal'
          and source_ref = ${dealId} and visibility = 'shared'
        order by created_at, id`)
    ).rows.map((entry) => ({
      id: entry.id,
      title: entry.title,
      side: entry.side,
      ownerName: entry.owner_name,
      dueOn: entry.due_on,
      status: entry.status,
    }));
    // K5-e.1: jüngste Kostenspanne des Lieferanten zu diesem Deal, beide Seiten sehen sie
    const [range] = (
      await scope.tx.execute<{
        low_cents: string | number;
        high_cents: string | number;
        shared_by_name: string;
        shared_at: Date | string;
        withdrawn_by_name: string | null;
        withdrawn_at: Date | string | null;
      }>(sql`
        select low_cents, high_cents, shared_by_name, shared_at, withdrawn_by_name, withdrawn_at
        from cost_range
        where deal_id = ${dealId} and relationship_id = ${scope.relationshipId}
          and visibility = 'shared'
        order by shared_at desc, id desc
        limit 1`)
    ).rows;
    const costRange = range
      ? {
          lowCents: Number(range.low_cents),
          highCents: Number(range.high_cents),
          sharedByName: range.shared_by_name,
          sharedAt: new Date(range.shared_at).toISOString(),
          withdrawnByName: range.withdrawn_by_name,
          withdrawnAt: range.withdrawn_at ? new Date(range.withdrawn_at).toISOString() : null,
        }
      : null;
    const pending = (offer: DealOffer) => offer.secondRequired && offer.secondAt === null;
    const status = dealStatus(
      offers.map((offer) => ({ kind: offer.kind, secondPending: pending(offer) })),
    );
    const latest = offers.at(-1);
    const latestRow = rows.at(-1);
    const may = await this.mayBind(scope);
    const open = status === 'vorgeschlagen' || status === 'beantwortet';
    const theirs = latest !== undefined && latest.side !== scope.side;
    const validFrom = status === 'gilt' && latest ? (latest.secondAt ?? latest.sentAt) : null;
    // K5-d.1: Mandat-Prüfung der jüngsten Fassung, nur beim Käufer (privat); außerhalb des Mandats
    // nimmt nur der Lead an (E-K5-2)
    const lead =
      scope.side === 'buyer' ? await relationshipLead(scope.tx, scope.relationshipId) : null;
    const mandate =
      scope.side === 'buyer' && latestRow
        ? await storedCheck(scope.tx, latestRow, lead?.name ?? null)
        : null;
    // K5-d.2: Optionen auf die Fassung des Gegenübers, nur beim Käufer und solange er am Zug ist
    const valuation =
      scope.side === 'buyer' && open && theirs && latestRow
        ? await this.valuation(scope, latestRow)
        : null;
    // K5-d.4: Wert des geltenden Deals für den Käufer, aus den vereinbarten Bedingungen
    const worth =
      scope.side === 'buyer' && status === 'gilt'
        ? await this.worth(scope, agreedTerms(offers))
        : null;
    const onlyLead =
      open && theirs && may && mandate?.outside === true && lead?.id !== scope.auth.userId
        ? (lead?.name ?? null)
        : null;
    return dealSchema.parse({
      id: row.id,
      relationshipId: scope.relationshipId,
      title: row.title,
      status,
      proposedBySide: row.proposed_by_side,
      answerDue: row.answer_due,
      validFrom,
      agreed: agreedTerms(offers),
      offers,
      commitments,
      costRange,
      mandate,
      valuation,
      worth,
      next: {
        canAnswer: open && theirs && may,
        canConfirm:
          open &&
          theirs &&
          may &&
          (latest?.kind === 'annahme_mit_bedingung' || latest?.kind === 'gegenvorschlag'),
        canSecond:
          status === 'wartet_auf_zweite_person' &&
          latest?.side === scope.side &&
          latestRow?.sent_by !== scope.auth.userId &&
          may,
        canWithdraw: open && row.proposed_by_side === scope.side && may,
        // K5-e.1: Kostenspanne teilen oder zurückziehen, beim Lieferanten mit Recht auf Bindendes
        canShareRange:
          scope.side === 'supplier' && may && status !== 'abgelehnt' && status !== 'zurueckgezogen',
        onlyLead,
      },
      token: stand(offers),
    });
  }

  /** „Nur für euch“ (K5-d.4): Wert der vereinbarten Bedingungen; null ohne Spend oder Preis */
  private async worth(scope: Scope, agreed: DealTerm[]): Promise<Deal['worth']> {
    const value = await dealValueInputs(scope.tx, scope.relationshipId, agreed);
    const terms = dealMandateTerms(agreed);
    const price = terms.find((entry) => entry.key === 'price')?.value;
    if (!value || price === undefined) return null;
    const rated = valueDealVariant(value, {
      discountPercent: Math.abs(price),
      bindingMonths: terms.find((entry) => entry.key === 'forecast_binding')?.value ?? null,
      preview: agreed.some((term) => /vorschau/iu.test(term.text)),
    });
    return {
      ownCentsPerYear: rated.ownCentsPerYear,
      ownCentsFirstYear: rated.ownCentsFirstYear,
      counterpart: {
        lowCents: rated.counterpartLowCents,
        highCents: rated.counterpartHighCents,
        trend: rated.counterpartTrend,
      },
      basis: value.supplierCost.basis,
      calc: rated.calc,
    };
  }

  /** Optionen A bis D mit der Wert-Engine (K5-d.2, E-K5-17); gerechnet beim Lesen, nie gespeichert */
  private async valuation(scope: Scope, offer: OfferRow): Promise<Deal['valuation']> {
    const basis = await mandateForCheck(scope.tx, scope.relationshipId, scope.orgId);
    const value = await dealValueInputs(scope.tx, scope.relationshipId, offer.terms);
    const input = {
      proposal: offer.terms,
      reason: offer.reason,
      limits: basis.version === null ? [] : basis.limits,
      value,
    };
    return {
      basis: value?.supplierCost.basis ?? 'branchenwerte',
      options: dealOptions(input),
      // K5-d.4: Varianten und Eingaben für das Blatt „Varianten rechnen“
      variants: dealVariants(input),
      inputs: value
        ? {
            volumeCents: value.volumeCents,
            supplierCostLowCents: value.supplierCost.lowCents,
            supplierCostHighCents: value.supplierCost.highCents,
            startMonth: value.startMonth,
          }
        : null,
      previewLabel: previewLabelOf(offer.reason),
      rangeWithdrawnAt: (await costRangeOf(scope.tx, scope.relationshipId)).withdrawnAt,
    };
  }

  list(auth: AuthContext, relationshipId: string, side: Side): Promise<DealList> {
    return this.scoped(auth, relationshipId, side, async (scope) => {
      const deals = (
        await scope.tx.execute<{
          id: string;
          title: string;
          proposed_by_side: Side;
          answer_due: string | null;
          updated_at: Date | string;
        }>(sql`
          select d.id, d.title, d.proposed_by_side, d.answer_due::text as answer_due,
            coalesce((select max(o.sent_at) from deal_offer o where o.deal_id = d.id), d.created_at)
              as updated_at
          from deal d
          where d.relationship_id = ${relationshipId} and d.visibility = 'shared'
          order by updated_at desc, d.id desc`)
      ).rows;
      const items = [];
      for (const entry of deals) {
        const rows = await this.offers(scope, entry.id);
        items.push({
          id: entry.id,
          title: entry.title,
          status: dealStatus(
            rows.map((offer) => ({
              kind: offer.kind,
              secondPending: offer.second_required && offer.second_at === null,
            })),
          ),
          proposedBySide: entry.proposed_by_side,
          answerDue: entry.answer_due,
          updatedAt: new Date(entry.updated_at).toISOString(),
        });
      }
      return dealListSchema.parse({ deals: items, canPropose: await this.mayBind(scope) });
    });
  }

  get(auth: AuthContext, relationshipId: string, dealId: string, side: Side): Promise<Deal> {
    return this.scoped(auth, relationshipId, side, (scope) => this.read(scope, dealId));
  }

  /** Deal beim Käufer nur über seine ID (Mappe, K5-d.3): die Akte folgt aus dem Deal */
  async byId(auth: AuthContext, dealId: string): Promise<Deal> {
    const organization = auth.organization;
    if (!organization?.buyer) throw notFound();
    const relationshipId = await this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) =>
        (
          await tx.execute<{ relationship_id: string }>(sql`
            select d.relationship_id from deal d
            join relationship r on r.id = d.relationship_id
              and r.buyer_org_id = ${organization.id} and r.status = 'active'
            where d.id = ${dealId} and d.visibility = 'shared'`)
        ).rows[0]?.relationship_id,
      { readOnly: true },
    );
    if (!relationshipId) throw notFound();
    return this.get(auth, relationshipId, dealId, 'buyer');
  }

  /** Neue Fassung einer Seite; prüft Recht, Freigaberegel und schreibt den Verlauf */
  private async insertOffer(
    scope: Scope,
    dealId: string,
    version: number,
    input: {
      kind: DealOfferKind;
      terms: DealTerm[];
      reason: string | null;
      value: { amountCents: number; currency: string } | null;
      authorKind: 'mensch' | 'mit_reziproq';
    },
  ) {
    if (binding.includes(input.kind) && !(await this.mayBind(scope))) throw forbidden();
    const threshold = binding.includes(input.kind) ? await this.rule(scope) : null;
    const secondRequired =
      threshold !== null && input.value !== null && input.value.amountCents >= threshold;
    const actor = await actorOf(scope.tx, scope.auth, scope.orgId);
    await auditedChange(scope.tx, actor, dealOfferAudit, async () => {
      const [row] = (
        await scope.tx.execute<{ id: string }>(sql`
          insert into deal_offer (deal_id, relationship_id, owner_org_id, visibility, version, side,
            kind, terms, reason, value_cents, currency, author_kind, sent_by, sent_by_name, sent_at,
            second_required)
          values (${dealId}, ${scope.relationshipId}, ${scope.orgId}, 'shared', ${version},
            ${scope.side}, ${input.kind}, ${JSON.stringify(input.terms)}::jsonb, ${input.reason},
            ${input.value?.amountCents ?? null}, ${input.value?.currency ?? 'EUR'}, ${input.authorKind},
            ${scope.auth.userId}, ${actor.name}, ${currentTime().toISOString()}::timestamptz,
            ${secondRequired})
          returning id`)
      ).rows;
      if (!row) throw new Error('Fassung nicht angelegt');
      return {
        objectId: dealId,
        relationshipId: scope.relationshipId,
        action: 'created' as const,
        before: null,
        after: { kind: input.kind, version },
        result: undefined,
      };
    });
  }

  async propose(
    auth: AuthContext,
    relationshipId: string,
    input: ProposeDeal,
    side: Side,
  ): Promise<Deal> {
    const result = await this.scoped(auth, relationshipId, side, async (scope) => {
      if (!(await this.mayBind(scope))) throw forbidden();
      await this.withinMandate(scope, input.terms);
      const [deal] = (
        await scope.tx.execute<{ id: string }>(sql`
          insert into deal (relationship_id, owner_org_id, visibility, title, proposed_by_side,
            answer_due, created_at)
          values (${relationshipId}, ${scope.orgId}, 'shared', ${input.title}, ${side},
            ${input.answerDue}::date, ${currentTime().toISOString()}::timestamptz)
          returning id`)
      ).rows;
      if (!deal) throw new Error('Deal nicht angelegt');
      await this.insertOffer(scope, deal.id, 1, {
        kind: 'vorschlag',
        terms: input.terms,
        reason: input.reason,
        value: input.value,
        authorKind: input.authorKind,
      });
      return this.settled(scope, deal.id);
    });
    return this.afterSettled(auth, relationshipId, side, result);
  }

  async answer(
    auth: AuthContext,
    relationshipId: string,
    dealId: string,
    input: AnswerDeal,
    side: Side,
  ): Promise<Deal> {
    const result = await this.scoped(auth, relationshipId, side, async (scope) => {
      const current = await this.read(scope, dealId);
      if (current.token !== input.token) throw conflict('stand_geaendert');
      const allowed =
        input.kind === 'zurueckgezogen'
          ? current.next.canWithdraw
          : input.kind === 'bestaetigung'
            ? current.next.canConfirm
            : current.next.canAnswer;
      if (!allowed) throw conflict('nicht_moeglich');
      const terms =
        input.kind === 'gegenvorschlag' || input.kind === 'annahme_mit_bedingung'
          ? input.terms
          : (current.offers.at(-1)?.terms ?? []);
      if (
        (input.kind === 'gegenvorschlag' || input.kind === 'annahme_mit_bedingung') &&
        terms.length === 0
      ) {
        throw conflict('bedingungen_fehlen');
      }
      if (binding.includes(input.kind)) await this.withinMandate(scope, terms);
      await this.insertOffer(scope, dealId, (current.offers.at(-1)?.version ?? 0) + 1, {
        kind: input.kind,
        terms,
        reason: input.reason,
        value: input.value,
        authorKind: input.authorKind,
      });
      return this.settled(scope, dealId);
    });
    return this.afterSettled(auth, relationshipId, side, result);
  }

  /**
   * K5-e.1 (LA-01 KN-49, E-K5-20): Kostenspanne teilen, freiwillig und nur durch einen Menschen mit
   * dem Token des gezeigten Stands; der Kunde sieht nur die Spanne. Eine aktive Spanne je Deal.
   */
  shareRange(
    auth: AuthContext,
    relationshipId: string,
    dealId: string,
    input: ShareCostRange,
  ): Promise<Deal> {
    return this.scoped(auth, relationshipId, 'supplier', async (scope) => {
      const current = await this.read(scope, dealId);
      if (current.token !== input.token) throw conflict('stand_geaendert');
      if (!current.next.canShareRange) throw forbidden();
      if (current.costRange && current.costRange.withdrawnAt === null) {
        throw conflict('schon_geteilt');
      }
      const actor = await actorOf(scope.tx, auth, scope.orgId);
      await auditedChange(scope.tx, actor, costRangeAudit, async () => {
        const [row] = (
          await scope.tx.execute<{ id: string }>(sql`
            insert into cost_range (relationship_id, owner_org_id, visibility, deal_id, low_cents,
              high_cents, shared_by, shared_by_name, shared_at)
            values (${relationshipId}, ${scope.orgId}, 'shared', ${dealId}, ${input.lowCents},
              ${input.highCents}, ${auth.userId}, ${actor.name},
              ${currentTime().toISOString()}::timestamptz)
            returning id`)
        ).rows;
        if (!row) throw new Error('Spanne nicht angelegt');
        return {
          objectId: row.id,
          relationshipId,
          action: 'created' as const,
          before: null,
          after: { low_cents: input.lowCents, high_cents: input.highCents, withdrawn_at: null },
          result: undefined,
        };
      });
      return this.read(scope, dealId);
    });
  }

  /** K5-e.1 (E-K5-4): Kostenspanne zurückziehen; die Zeile bleibt mit Datum für den Verlauf */
  withdrawRange(
    auth: AuthContext,
    relationshipId: string,
    dealId: string,
    token: string,
  ): Promise<Deal> {
    return this.scoped(auth, relationshipId, 'supplier', async (scope) => {
      const current = await this.read(scope, dealId);
      if (current.token !== token) throw conflict('stand_geaendert');
      if (!current.next.canShareRange) throw forbidden();
      if (!current.costRange || current.costRange.withdrawnAt !== null) {
        throw conflict('nicht_geteilt');
      }
      const actor = await actorOf(scope.tx, auth, scope.orgId);
      const now = currentTime().toISOString();
      await auditedChange(scope.tx, actor, costRangeAudit, async () => {
        const [row] = (
          await scope.tx.execute<{ id: string; low_cents: string; high_cents: string }>(sql`
            update cost_range set withdrawn_by = ${auth.userId}, withdrawn_by_name = ${actor.name},
              withdrawn_at = ${now}::timestamptz
            where deal_id = ${dealId} and owner_org_id = ${scope.orgId} and withdrawn_at is null
            returning id, low_cents, high_cents`)
        ).rows;
        if (!row) throw conflict('nicht_geteilt');
        return {
          objectId: row.id,
          relationshipId,
          action: 'updated' as const,
          before: { withdrawn_at: null },
          after: { withdrawn_at: now },
          result: undefined,
        };
      });
      return this.read(scope, dealId);
    });
  }

  /** Zweite Person nach der Freigaberegel (T5-LP2): bestätigt die eigene, wartende Fassung */
  async second(
    auth: AuthContext,
    relationshipId: string,
    dealId: string,
    token: string,
  ): Promise<Deal> {
    const result = await this.scoped(auth, relationshipId, 'supplier', async (scope) => {
      const current = await this.read(scope, dealId);
      if (current.token !== token) throw conflict('stand_geaendert');
      if (!current.next.canSecond) throw forbidden();
      const latest = current.offers.at(-1);
      if (!latest) throw notFound();
      const actor = await actorOf(scope.tx, auth, scope.orgId);
      await auditedChange(scope.tx, actor, dealOfferAudit, async () => {
        await scope.tx.execute(sql`
          update deal_offer set second_by = ${auth.userId}, second_by_name = ${actor.name},
            second_at = ${currentTime().toISOString()}::timestamptz
          where id = ${latest.id} and second_at is null`);
        return {
          objectId: dealId,
          relationshipId,
          action: 'approved' as const,
          before: { kind: latest.kind, version: latest.version },
          after: { kind: latest.kind, version: latest.version },
          result: undefined,
        };
      });
      return this.settled(scope, dealId);
    });
    return this.afterSettled(auth, relationshipId, 'supplier', result);
  }

  /**
   * Außerhalb des Mandats sendet beim Käufer nur der Lead der Beziehung (E-K5-2, T5-16): geprüft
   * werden die Bedingungen, die mit dem Senden gelten sollen. Ohne bestätigtes Mandat liegt nichts
   * außerhalb; Reziproq bereitet dann nur keine Antwort vor (MD-01).
   */
  private async withinMandate(scope: Scope, terms: DealTerm[]): Promise<void> {
    if (scope.side !== 'buyer') return;
    const { result } = await checkAgainstMandate(
      scope.tx,
      scope.relationshipId,
      scope.orgId,
      terms,
    );
    if (!result.outside) return;
    const lead = await relationshipLead(scope.tx, scope.relationshipId);
    if (lead?.id === scope.auth.userId) return;
    throw new ConflictException({
      statusCode: 409,
      code: 'ausserhalb_mandat',
      lead: lead?.name ?? null,
    });
  }

  /**
   * Stand nach dem Senden, dazu der Käufer der Beziehung (für die Prüfung gegen sein Mandat) und,
   * wenn der Deal jetzt gilt, das Ziel der Folgen (K5-c.3): die Person, die zuletzt für den Käufer
   * gesendet hat
   */
  private async settled(
    scope: Scope,
    dealId: string,
  ): Promise<{ deal: Deal; buyerOrgId: string; target: FollowupTarget | null }> {
    const deal = await this.read(scope, dealId);
    const [row] = (
      await scope.tx.execute<{ buyer_org_id: string; person: string | null }>(sql`
        select r.buyer_org_id,
          (select o.sent_by from deal_offer o
            where o.deal_id = ${dealId} and o.side = 'buyer' and o.visibility = 'shared'
            order by o.version desc limit 1) as person
        from relationship r where r.id = ${scope.relationshipId}`)
    ).rows;
    if (!row) throw notFound();
    const target =
      deal.status === 'gilt' && row.person
        ? {
            buyerOrgId: row.buyer_org_id,
            person: row.person,
            relationshipId: scope.relationshipId,
            dealId,
          }
        : null;
    return { deal, buyerOrgId: row.buyer_org_id, target };
  }

  /**
   * Nach dem Abschluss der Sitzung: die neue Fassung beim Käufer gegen sein Mandat prüfen (K5-d.1,
   * als Reziproq, auch wenn der Lieferant sendet), bei „gilt“ die Folgen anlegen (K5-c.3) und den
   * Deal neu lesen. Ein Fehler dabei hält das Senden nicht auf.
   */
  private async afterSettled(
    auth: AuthContext,
    relationshipId: string,
    side: Side,
    result: { deal: Deal; buyerOrgId: string; target: FollowupTarget | null },
  ): Promise<Deal> {
    try {
      await this.tenant.run(
        { userId: 'system:deal-check', organizationId: result.buyerOrgId },
        (tx) =>
          recordCheck(tx, { orgId: result.buyerOrgId, relationshipId, dealId: result.deal.id }),
      );
    } catch (error) {
      this.logger.warn(
        `Mandat-Prüfung Deal ${result.deal.id}: ${error instanceof Error ? error.message : 'Fehler'}`,
      );
    }
    if (result.target) await this.followups.run(result.target);
    return this.get(auth, relationshipId, result.deal.id, side);
  }

  /**
   * K5-d.3 (Vorlage K5-Deal-Mappe): „Deal <Lieferant> entscheiden“ in Heute, solange die jüngste
   * Fassung vom Lieferanten kommt und offen ist; bei Personen, die für den Käufer senden dürfen
   * (SRO, Sponsor, Admin) und beim Lead der Beziehung. Frist: erbeten bis, sonst zwei Tage nach der
   * Fassung.
   */
  async dueItems(auth: AuthContext): Promise<DueItem[]> {
    const organization = auth.organization;
    if (!organization?.buyer) return [];
    const admin = auth.orgRole === 'admin';
    return this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) => {
        const rows = (
          await tx.execute<{
            id: string;
            relationship_id: string;
            title: string;
            answer_due: string | null;
            sent_on: string;
            supplier: string;
          }>(sql`
            select d.id, d.relationship_id, d.title, d.answer_due::text as answer_due,
              to_char(o.sent_at at time zone 'Europe/Berlin', 'YYYY-MM-DD') as sent_on,
              coalesce(side.display_name, org.name) as supplier
            from deal d
            join relationship r on r.id = d.relationship_id
              and r.buyer_org_id = ${organization.id} and r.status = 'active'
            join organization org on org.id = r.supplier_org_id
            left join relationship_side side
              on side.relationship_id = r.id and side.org_id = ${organization.id}
            join lateral (
              select x.side, x.kind, x.sent_at from deal_offer x
              where x.deal_id = d.id and x.visibility = 'shared'
              order by x.version desc limit 1) o on true
            where d.visibility = 'shared' and o.side = 'supplier'
              and o.kind in ('vorschlag', 'gegenvorschlag', 'annahme_mit_bedingung')
              and (${admin}
                or exists (select 1 from relationship_member m
                  where m.relationship_id = r.id and m.org_id = ${organization.id}
                    and m.user_id = ${auth.userId} and m.team_role in ('sro', 'sponsor'))
                or ${auth.userId} = (select g.lead_user_id from relationship_material_group rg
                  join material_group g on g.id = rg.material_group_id
                  where rg.relationship_id = r.id
                  order by rg.is_primary desc, g.name limit 1))
            order by d.created_at, d.id`)
        ).rows;
        return rows.map((row) => {
          const due = new Date(`${row.sent_on}T12:00:00Z`);
          due.setUTCDate(due.getUTCDate() + 2);
          return {
            id: row.id,
            kind: 'deal_decide' as const,
            supplier: row.supplier,
            detail: row.title,
            dueDate: row.answer_due ?? due.toISOString().slice(0, 10),
            href: `/mappe/deal/${row.id}`,
            relationshipId: row.relationship_id,
          };
        });
      },
      { readOnly: true },
    );
  }

  /** Freigaberegel des Lieferanten lesen (alle) und setzen (Admin) */
  async approvalRule(auth: AuthContext): Promise<SupplierApprovalRule> {
    const organization = auth.organization;
    if (!organization || organization.buyer) throw forbidden();
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, async (tx) => {
      const [row] = (
        await tx.execute<{ cents: number | string | null; currency: string }>(sql`
          select second_person_from_cents as cents, currency from supplier_approval_rule
          where org_id = ${organization.id} order by updated_at desc, id desc limit 1`)
      ).rows;
      return supplierApprovalRuleSchema.parse({
        secondPersonFrom:
          row?.cents === null || row?.cents === undefined
            ? null
            : { amountCents: Number(row.cents), currency: row.currency },
        canEdit: auth.orgRole === 'admin',
      });
    });
  }

  async setApprovalRule(
    auth: AuthContext,
    secondPersonFrom: { amountCents: number; currency: string } | null,
  ): Promise<SupplierApprovalRule> {
    const organization = auth.organization;
    if (!organization || organization.buyer || auth.orgRole !== 'admin') throw forbidden();
    await this.tenant.run({ userId: auth.userId, organizationId: organization.id }, async (tx) => {
      const actor = await actorOf(tx, auth, organization.id);
      await tx.execute(sql`
        insert into supplier_approval_rule (org_id, second_person_from_cents, currency, updated_by,
          updated_by_name, updated_at)
        values (${organization.id}, ${secondPersonFrom?.amountCents ?? null},
          ${secondPersonFrom?.currency ?? 'EUR'}, ${auth.userId}, ${actor.name},
          ${currentTime().toISOString()}::timestamptz)`);
    });
    return this.approvalRule(auth);
  }
}

/** Stand eines Deals für das Token: Fassungen mit Art und zweiter Person */
function stand(offers: DealOffer[]): string {
  const text = offers.map((offer) => `${offer.id}:${offer.kind}:${offer.secondAt ?? ''}`).join('|');
  return createHash('sha256').update(text).digest('base64url').slice(0, 24);
}
