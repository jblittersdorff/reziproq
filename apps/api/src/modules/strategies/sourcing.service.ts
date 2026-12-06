import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { currentTime, hollmannSuppliers, sql, type TenantTransaction } from '@reziproq/db';
import {
  type DueItem,
  defaultSourcingCriteria,
  type OfferInput,
  offerBodySchema,
  offerMetrics,
  type SourcingAward,
  type SourcingFolder,
  type SourcingFollows,
  type SourcingNotice,
  type SourcingOption,
  type SourcingSend,
  type SourcingView,
  shortlistEntrySchema,
  shortlistOf,
  sourcingCriterionSchema,
  sourcingFolderSchema,
  sourcingListSchema,
  sourcingNoticeSchema,
  sourcingOptions,
  sourcingPathSchema,
  sourcingViewSchema,
  strategyItemBodySchema,
} from '@reziproq/shared';
import { z } from 'zod';
import { TenantDatabase } from '../../common/database.module.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import type { SourcingOffersSignal } from '../demo/demo-signals.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { berlinDate } from '../today/berlin.js';
import { draftFrame, negotiationSummaries } from './negotiation.service.js';
import { shareRulesOf } from './shares.service.js';

// VG-01 Vergabe (K8-d, E-K8-18 bis E-K8-20). `sourcing.prepare` legt die Vergabe bei der Freigabe
// an (Shortlist, Anfragen als Entwurf je Akte); senden darf nur der Commodity Manager mit Token
// (`sourcing.send_invites`); die Wert-Engine vergleicht die Angebote gegen heute und gegen Soll und
// rechnet die Optionen; vergeben darf nur der Lead mit Token (`sourcing.award`). Zuschläge und
// Absagen sind danach Entwürfe, bis der Commodity Manager sie mit Token sendet (T8-09). Kein Bieter
// sieht etwas über andere Bieter: Anfrage, Angebot und Ergebnis liegen je Akte (T8-07).

export const sourcingSendTool = 'sourcing.send_invites';
export const sourcingAwardTool = 'sourcing.award';
export const sourcingNoticeTool = 'sourcing.send_notices';

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (value: Date | string) =>
  (value instanceof Date ? value : new Date(value)).toISOString();
/** „01.04.2027“ */
const dayText = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`;
const mio = (cents: number) =>
  (cents / 100_000_000).toLocaleString('de-DE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

type EventRow = {
  id: string;
  material_group_id: string;
  group_name: string;
  lead_user_id: string | null;
  lead_name: string | null;
  version_id: string | null;
  hypothesis_id: string | null;
  title: string;
  family: string;
  volume_cents: string | number;
  currency: string;
  starts_on: string;
  criteria: unknown;
  mandatory: unknown;
  shortlist: unknown;
  paths: unknown;
  state: SourcingView['state'];
  owner_user_id: string | null;
  owner_name: string | null;
};

/** Suppliers der Warengruppe, größter Spend zuerst */
async function groupSuppliers(tx: TenantTransaction, orgId: string, groupId: string) {
  return (
    await tx.execute<{ relationship_id: string; name: string }>(sql`
      select r.id as relationship_id, coalesce(side.display_name, o.name) as name
      from relationship_material_group rg
      join relationship r on r.id = rg.relationship_id and r.status = 'active'
      join organization o on o.id = r.supplier_org_id
      join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
      where rg.material_group_id = ${groupId} and rg.is_primary
      order by coalesce((select t.amount_cents from relationship_spend_total t
        where t.relationship_id = r.id order by t.year desc limit 1), 0) desc, name`)
  ).rows.map((row) => ({ relationshipId: row.relationship_id, name: row.name }));
}

/**
 * `sourcing.prepare` (E-K8-19): bei der Freigabe je Vergabe aus Teil 4 mit Angaben zur Vergabe
 * (Teilefamilie, Start, Hypothese, verantwortliche Person). Shortlist aus der Warengruppe und der
 * Supplier Map; je Lieferant der Shortlist eine Anfrage als Entwurf in seiner Akte (intern).
 */
export async function prepareSourcing(
  tx: TenantTransaction,
  input: { orgId: string; groupId: string; versionId: string; createdBy: string },
): Promise<number> {
  const items = (
    await tx.execute<{ body: unknown }>(sql`
      select i.body from strategy_item i join strategy_part p on p.id = i.part_id
      where p.version_id = ${input.versionId} and i.kind = 'vergabe'
        and i.state in ('gewaehlt', 'bestaetigt')
      order by i.position`)
  ).rows.flatMap((row) => {
    const body = strategyItemBodySchema.safeParse(row.body).data;
    return body?.sourcing && body.volumeCents
      ? [{ sourcing: body.sourcing, volumeCents: body.volumeCents, period: body.period ?? null }]
      : [];
  });
  if (items.length === 0) return 0;
  const [version] = (
    await tx.execute<{ version: number }>(sql`
      select version from strategy_version where id = ${input.versionId}`)
  ).rows;
  const suppliers = await groupSuppliers(tx, input.orgId, input.groupId);
  const map = (
    await tx.execute<{ body: unknown }>(sql`
      select i.body from strategy_item i join strategy_part p on p.id = i.part_id
      where p.version_id = ${input.versionId} and i.kind = 'map'
        and i.state in ('gewaehlt', 'bestaetigt')`)
  ).rows.flatMap((row) => {
    const body = strategyItemBodySchema.safeParse(row.body).data;
    return body
      ? [{ title: body.title, targetType: body.targetType, relation: body.relation }]
      : [];
  });
  const now = currentTime();
  let made = 0;
  for (const item of items) {
    const config = item.sourcing;
    const [existing] = (
      await tx.execute<{ id: string }>(sql`
        select id from sourcing_event
        where material_group_id = ${input.groupId} and title = ${config.title}
          and state <> 'abgeschlossen'
        limit 1`)
    ).rows;
    if (existing) continue;
    const [hypothesis] = (
      await tx.execute<{ id: string }>(sql`
        select id from hypothesis
        where version_id = ${input.versionId} and code = ${config.hypothesis}`)
    ).rows;
    const [owner] = (
      await tx.execute<{ id: string }>(sql`
        select id from app_user where id = ${config.ownerUserId}`)
    ).rows;
    const [family] = (
      await tx.execute<{ name: string; model: unknown }>(sql`
        select name, model from cost_family
        where material_group_id = ${input.groupId} and key = ${config.family}`)
    ).rows;
    const unit = z.object({ unit: z.string() }).safeParse(family?.model).data?.unit ?? 'Stück';
    const shortlist = shortlistOf(suppliers, map, version?.version ?? 1);
    const [event] = (
      await tx.execute<{ id: string }>(sql`
        insert into sourcing_event (org_id, material_group_id, version_id, hypothesis_id, title,
          family, volume_cents, starts_on, criteria, mandatory, shortlist, state, owner_user_id,
          created_at)
        values (${input.orgId}, ${input.groupId}, ${input.versionId}, ${hypothesis?.id ?? null},
          ${config.title}, ${config.family}, ${item.volumeCents}, ${config.startsOn},
          ${JSON.stringify(defaultSourcingCriteria)}::jsonb,
          ${JSON.stringify(config.mandatory)}::jsonb, ${JSON.stringify(shortlist)}::jsonb,
          'vorbereiten', ${owner?.id ?? null}, ${now})
        returning id`)
    ).rows;
    if (!event) continue;
    // Was der Bieter sieht: nur die eigene Anfrage, ohne andere Bieter, Soll oder Rahmen
    const body = {
      text: `Bitte nennt uns euren Preis je ${unit} für ${family?.name ?? config.family} ab ${dayText(config.startsOn)}, eure freie Kapazität im Jahr und eure Bedingungen.`,
      family: family?.name ?? config.family,
      unit,
      startsOn: config.startsOn,
      period: item.period,
      mandatory: config.mandatory,
    };
    for (const entry of shortlist) {
      if (entry.group === 'nicht') continue;
      await tx.execute(sql`
        insert into sourcing_invite (relationship_id, owner_org_id, visibility, event_ref, title,
          body, state, author_kind, created_by, created_at)
        values (${entry.relationshipId}, ${input.orgId}, 'internal', ${event.id},
          ${config.title}, ${JSON.stringify(body)}::jsonb, 'entwurf', 'mit_reziproq',
          ${input.createdBy}, ${now})`);
    }
    made += 1;
  }
  return made;
}

/** Soll und heutiger Preis je Lieferant aus dem neuesten Soll-Kosten-Modell der Familie */
export async function familyCostOf(tx: TenantTransaction, groupId: string, family: string) {
  const [model] = (
    await tx.execute<{
      id: string;
      should_cents: number;
      weighted_gap_percent: string | number | null;
      unit: string | null;
      name: string;
    }>(sql`
      select m.id, m.should_cents, m.weighted_gap_percent, f.model ->> 'unit' as unit, f.name
      from cost_family f
      join lateral (select * from should_cost_model x where x.family_id = f.id
        order by x.version desc limit 1) m on true
      where f.material_group_id = ${groupId} and f.key = ${family}`)
  ).rows;
  if (!model) return null;
  const lines = (
    await tx.execute<{ relationship_id: string; actual_cents: number }>(sql`
      select relationship_id, actual_cents from should_cost_line where model_id = ${model.id}`)
  ).rows;
  return {
    shouldCents: Number(model.should_cents),
    weightedGapPercent:
      model.weighted_gap_percent === null ? null : Number(model.weighted_gap_percent),
    unit: model.unit ?? 'Stück',
    name: model.name,
    today: new Map(lines.map((line) => [line.relationship_id, Number(line.actual_cents)])),
  };
}

@Injectable()
export class SourcingService {
  constructor(@Inject(TenantDatabase) private readonly tenant: TenantDatabase) {}

  /** Nur der Käufer mit Sicht auf Warengruppen (T8-07: Lieferanten sehen hier nichts) */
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

  private async eventOf(tx: TenantTransaction, eventId: string): Promise<EventRow> {
    if (!uuidPattern.test(eventId)) throw notFound();
    const [row] = (
      await tx.execute<EventRow>(sql`
        select e.id, e.material_group_id, g.name as group_name, g.lead_user_id,
          lead.name as lead_name, e.version_id, e.hypothesis_id, e.title, e.family,
          e.volume_cents, e.currency, e.starts_on::text as starts_on, e.criteria, e.mandatory,
          e.shortlist, e.paths, e.state, e.owner_user_id, owner.name as owner_name
        from sourcing_event e
        join material_group g on g.id = e.material_group_id
        left join app_user lead on lead.id = g.lead_user_id
        left join app_user owner on owner.id = e.owner_user_id
        where e.id = ${eventId}`)
    ).rows;
    if (!row) throw notFound();
    return row;
  }

  private async invitesOf(tx: TenantTransaction, orgId: string, eventId: string) {
    return (
      await tx.execute<{
        id: string;
        relationship_id: string;
        name: string;
        state: 'entwurf' | 'gesendet';
        outcome: 'zuschlag' | 'absage' | null;
        sent_by_name: string | null;
        sent_at: Date | string | null;
        due_on: string | null;
      }>(sql`
        select i.id, i.relationship_id, coalesce(side.display_name, o.name) as name, i.state,
          i.outcome, i.sent_by_name, i.sent_at, i.due_on::text as due_on
        from sourcing_invite i
        join relationship r on r.id = i.relationship_id
        join organization o on o.id = r.supplier_org_id
        left join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
        where i.event_ref = ${eventId}
        order by i.created_at, i.id`)
    ).rows;
  }

  /** Je Anfrage die neueste Fassung des Angebots */
  private async offersOf(tx: TenantTransaction, eventId: string) {
    return (
      await tx.execute<{
        id: string;
        invite_id: string;
        relationship_id: string;
        version: number;
        body: unknown;
        received_on: string;
        confirmed: boolean;
      }>(sql`
        select distinct on (o.invite_id) o.id, o.invite_id, o.relationship_id, o.version, o.body,
          o.received_on::text as received_on, o.confirmed_at is not null as confirmed
        from sourcing_offer o join sourcing_invite i on i.id = o.invite_id
        where i.event_ref = ${eventId}
        order by o.invite_id, o.version desc`)
    ).rows;
  }

  private costOf(tx: TenantTransaction, groupId: string, family: string) {
    return familyCostOf(tx, groupId, family);
  }

  /** Angebote mit Abstand gegen heute und gegen Soll, dazu die Eingaben der Wert-Engine */
  private async compare(tx: TenantTransaction, orgId: string, event: EventRow) {
    const invites = await this.invitesOf(tx, orgId, event.id);
    const rows = await this.offersOf(tx, event.id);
    const cost = await this.costOf(tx, event.material_group_id, event.family);
    const offers = rows.flatMap((row) => {
      const body = offerBodySchema.safeParse(row.body).data;
      const invite = invites.find((entry) => entry.id === row.invite_id);
      const line = body?.lines.find((entry) => entry.family === event.family) ?? body?.lines[0];
      if (!body || !invite || !line) return [];
      const todayCents = cost?.today.get(row.relationship_id) ?? line.priceCents;
      const metrics = offerMetrics(line.priceCents, todayCents, cost?.shouldCents ?? todayCents);
      return [
        {
          row,
          body,
          name: invite.name,
          input: {
            relationshipId: row.relationship_id,
            name: invite.name,
            priceCents: line.priceCents,
            todayCents,
            capacityCents: body.capacityCents,
            reserved: body.reserved,
          } satisfies OfferInput,
          metrics,
        },
      ];
    });
    return { invites, offers, cost };
  }

  private async awardOf(tx: TenantTransaction, eventId: string) {
    const [row] = (
      await tx.execute<{
        id: string;
        option_code: string;
        notices: unknown;
        decided_by_name: string;
        decided_at: Date | string;
      }>(sql`
        select a.id, a.option_code, a.notices, u.name as decided_by_name, a.decided_at
        from sourcing_award a join app_user u on u.id = a.decided_by
        where a.sourcing_event_id = ${eventId}`)
    ).rows;
    return row
      ? {
          ...row,
          notices: z.array(sourcingNoticeSchema).safeParse(row.notices).data ?? [],
        }
      : null;
  }

  private async hypothesisOf(tx: TenantTransaction, hypothesisId: string | null) {
    if (!hypothesisId) return null;
    const [row] = (
      await tx.execute<{
        code: string;
        claim: string;
        state: string;
        certainty: 'hoch' | 'mittel' | 'niedrig';
        initiative: string | null;
      }>(sql`
        select h.code, h.claim, h.state, h.certainty, i.body ->> 'title' as initiative
        from hypothesis h left join strategy_item i on i.id = h.item_id
        where h.id = ${hypothesisId}`)
    ).rows;
    return row ?? null;
  }

  /** Vergaben einer Warengruppe für den Abschnitt „Vergaben“ (Vorlage K8-Warengruppe) */
  list(auth: AuthContext, groupId: string) {
    return this.scope(auth, async (tx) => {
      if (!uuidPattern.test(groupId)) throw notFound();
      const rows = (
        await tx.execute<{
          id: string;
          title: string;
          volume_cents: string | number;
          state: SourcingView['state'];
          owner_name: string | null;
          drafts: number;
        }>(sql`
          select e.id, e.title, e.volume_cents, e.state, u.name as owner_name,
            (select count(*)::int from sourcing_invite i
              where i.event_ref = e.id and i.state = 'entwurf') as drafts
          from sourcing_event e left join app_user u on u.id = e.owner_user_id
          where e.material_group_id = ${groupId}
          order by e.created_at desc`)
      ).rows;
      return sourcingListSchema.parse({
        events: rows.map((row) => ({
          id: row.id,
          title: row.title,
          volumeCents: Number(row.volume_cents),
          state: row.state,
          owner: row.owner_name,
          drafts: row.drafts,
          href: `/warengruppen/${groupId}/vergaben/${row.id}`,
        })),
      });
    });
  }

  view(auth: AuthContext, groupId: string, eventId: string): Promise<SourcingView> {
    return this.scope(auth, (tx, orgId) => this.viewIn(auth, tx, orgId, groupId, eventId));
  }

  private async viewIn(
    auth: AuthContext,
    tx: TenantTransaction,
    orgId: string,
    groupId: string,
    eventId: string,
  ): Promise<SourcingView> {
    const event = await this.eventOf(tx, eventId);
    if (event.material_group_id !== groupId) throw notFound();
    const { invites, offers, cost } = await this.compare(tx, orgId, event);
    const award = await this.awardOf(tx, event.id);
    const hypothesis = await this.hypothesisOf(tx, event.hypothesis_id);
    const negotiations = await negotiationSummaries(tx, orgId, event.id);
    const sent = invites.find((entry) => entry.state === 'gesendet');
    const paths = z.array(sourcingPathSchema).safeParse(event.paths).data ?? [];
    const owner = event.owner_user_id === auth.userId;
    return sourcingViewSchema.parse({
      id: event.id,
      title: event.title,
      group: { id: event.material_group_id, name: event.group_name },
      volumeCents: Number(event.volume_cents),
      currency: event.currency,
      startsOn: event.starts_on,
      owner:
        event.owner_user_id && event.owner_name
          ? { id: event.owner_user_id, name: event.owner_name }
          : null,
      state: event.state,
      criteria: z.array(sourcingCriterionSchema).safeParse(event.criteria).data ?? [],
      mandatory: z.array(z.string()).safeParse(event.mandatory).data ?? [],
      shortlist: z.array(shortlistEntrySchema).safeParse(event.shortlist).data ?? [],
      invites: {
        state: sent ? 'gesendet' : 'entwurf',
        sentBy: sent?.sent_by_name ?? null,
        sentAt: sent?.sent_at ? iso(sent.sent_at) : null,
        dueOn: sent?.due_on ?? null,
        entries: invites.map((entry) => ({
          id: entry.id,
          relationshipId: entry.relationship_id,
          name: entry.name,
          state: entry.state,
          outcome: entry.outcome,
        })),
      },
      offers: offers.map((offer) => ({
        relationshipId: offer.row.relationship_id,
        name: offer.name,
        receivedOn: offer.row.received_on,
        version: offer.row.version,
        capacityCents: offer.body.capacityCents,
        reserved: offer.body.reserved?.for ?? null,
        conditions: offer.body.conditions,
        confirmed: offer.row.confirmed,
        ...offer.metrics,
        negotiation: negotiations.get(offer.row.relationship_id) ?? null,
      })),
      weightedGapPercent: cost?.weightedGapPercent ?? null,
      hypothesis: hypothesis
        ? {
            code: hypothesis.code,
            claim: hypothesis.claim,
            state: hypothesis.state,
            certainty: hypothesis.certainty,
            href: `/warengruppen/${event.material_group_id}/hypothesen/${hypothesis.code}`,
          }
        : null,
      canSend: owner && invites.some((entry) => entry.state === 'entwurf'),
      notices: award?.notices ?? [],
      canSendNotices: owner && (award?.notices ?? []).some((entry) => entry.state === 'entwurf'),
      folderHref: paths.length > 0 && offers.length > 0 ? `/mappe/vergabe/${event.id}` : null,
      award: award
        ? { option: award.option_code, by: award.decided_by_name, at: iso(award.decided_at) }
        : null,
    });
  }

  /** Token für Anfragen oder Mitteilungen; nur die verantwortliche Person der Vergabe */
  ownerToken(
    auth: AuthContext,
    groupId: string,
    eventId: string,
    purpose: 'anfragen' | 'mitteilungen',
  ): Promise<{ confirm: string }> {
    return this.scope(
      auth,
      async (tx, orgId) => {
        const event = await this.eventOf(tx, eventId);
        if (event.material_group_id !== groupId) throw notFound();
        if (event.owner_user_id !== auth.userId) throw forbidden();
        return {
          confirm: await issueConfirmToken(tx, {
            orgId,
            userId: auth.userId,
            purpose: purpose === 'anfragen' ? sourcingSendTool : sourcingNoticeTool,
            objectType: 'sourcing_event',
            objectId: event.id,
          }),
        };
      },
      false,
    );
  }

  private async useToken(tx: TenantTransaction, token: string, tool: string, eventId: string) {
    // Ein Token ist eine UUID; alles andere ist kein Token (403, nicht 500)
    if (
      !uuidPattern.test(token) ||
      !(await consumeConfirmToken(tx, token, tool, 'sourcing_event', eventId))
    ) {
      throw new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
    }
  }

  /** `sourcing.send_invites`: je Akte einzeln, nur mit Token (T8-07, T8-09) */
  sendInvites(
    auth: AuthContext,
    groupId: string,
    eventId: string,
    body: SourcingSend,
  ): Promise<SourcingView> {
    return this.scope(
      auth,
      async (tx, orgId) => {
        const event = await this.eventOf(tx, eventId);
        if (event.material_group_id !== groupId) throw notFound();
        if (event.owner_user_id !== auth.userId) throw forbidden();
        const invites = await this.invitesOf(tx, orgId, event.id);
        if (!invites.some((entry) => entry.state === 'entwurf')) {
          throw new ConflictException({ statusCode: 409, code: 'schon_gesendet' });
        }
        await this.useToken(tx, body.token, sourcingSendTool, event.id);
        const [person] = (
          await tx.execute<{ name: string }>(sql`
            select name from app_user where id = ${auth.userId}`)
        ).rows;
        await sendInvitesIn(tx, {
          eventId: event.id,
          userId: auth.userId,
          name: person?.name ?? '',
          dueOn: body.dueOn,
          at: currentTime(),
        });
        return this.viewIn(auth, tx, orgId, groupId, eventId);
      },
      false,
    );
  }

  /** Mappe „<Familie> vergeben“ für den Lead (Vorlage K8-Vergabe-Mappe) */
  folder(auth: AuthContext, eventId: string): Promise<SourcingFolder> {
    return this.scope(auth, (tx, orgId) => this.folderIn(auth, tx, orgId, eventId));
  }

  private async optionsOf(tx: TenantTransaction, orgId: string, event: EventRow) {
    const compared = await this.compare(tx, orgId, event);
    const rules = await shareRulesOf(tx, event.material_group_id);
    const shareMax = rules.find((rule) => rule.kind === 'anteil_max')?.value ?? null;
    const paths = z.array(sourcingPathSchema).safeParse(event.paths).data ?? [];
    const options = sourcingOptions(
      paths,
      compared.offers.map((offer) => offer.input),
      compared.cost?.shouldCents ?? 0,
      shareMax,
      event.starts_on,
    );
    return { ...compared, options, paths };
  }

  /** Zuschläge je zugeteiltem Lieferanten, Absage je übrigem Angebot; nie andere Bieter im Text */
  private noticesOf(
    event: EventRow,
    option: SourcingOption,
    offers: Awaited<ReturnType<SourcingService['compare']>>['offers'],
    state: SourcingNotice['state'],
  ): SourcingNotice[] {
    return offers.map((offer) => {
      const share = option.allocation.find(
        (entry) => entry.relationshipId === offer.row.relationship_id,
      );
      return share
        ? {
            relationshipId: offer.row.relationship_id,
            name: offer.name,
            kind: 'zuschlag' as const,
            text: `Zuschlag ${event.title}: ${mio(share.volumeCents)} Mio. € im Jahr ab ${dayText(event.starts_on)} zu eurem Angebot vom ${dayText(offer.row.received_on)}. Den Vertrag bereitet unsere Rechtsabteilung vor.`,
            state,
          }
        : {
            relationshipId: offer.row.relationship_id,
            name: offer.name,
            kind: 'absage' as const,
            text: offer.body.reserved
              ? `Absage ${event.title}: Diesmal ohne Zuschlag für euch, weil eure freie Kapazität für ${offer.body.reserved.for} vorgesehen bleibt. Danke für euer Angebot.`
              : `Absage ${event.title}: Diesmal ohne Zuschlag für euch. Danke für euer Angebot.`,
            state,
          };
    });
  }

  private async folderIn(
    auth: AuthContext,
    tx: TenantTransaction,
    orgId: string,
    eventId: string,
  ): Promise<SourcingFolder> {
    const event = await this.eventOf(tx, eventId);
    const { offers, options, paths, cost } = await this.optionsOf(tx, orgId, event);
    if (paths.length === 0) throw notFound();
    const award = await this.awardOf(tx, event.id);
    const hypothesis = await this.hypothesisOf(tx, event.hypothesis_id);
    const shown =
      options.find((option) => option.key === award?.option_code) ??
      options.find((option) => option.recommended) ??
      null;
    const baselineOn = berlinDate(
      new Date(new Date(`${event.starts_on}T12:00:00.000Z`).getTime() - 86_400_000),
    );
    const follows: SourcingFollows | null = shown
      ? {
          notices: award?.notices.length
            ? award.notices
            : this.noticesOf(event, shown, offers, 'geplant'),
          initiative: {
            title: hypothesis?.initiative ?? event.title,
            ebitYearCents: shown.ebitYearCents,
            baselineOn,
            unit: cost?.unit ?? 'Stück',
          },
          hypothesis: hypothesis
            ? { code: hypothesis.code, state: award ? 'bestaetigt' : 'geplant' }
            : null,
        }
      : null;
    return sourcingFolderSchema.parse({
      id: event.id,
      title: `${cost?.name ?? event.family} vergeben`,
      event: {
        id: event.id,
        title: event.title,
        href: `/warengruppen/${event.material_group_id}/vergaben/${event.id}`,
        volumeCents: Number(event.volume_cents),
        startsOn: event.starts_on,
        owner: event.owner_name,
      },
      lead:
        event.lead_user_id && event.lead_name
          ? { id: event.lead_user_id, name: event.lead_name }
          : null,
      offers: offers.length,
      confirmed: offers.filter((offer) => offer.row.confirmed).length,
      options,
      follows,
      mandatory: z.array(z.string()).safeParse(event.mandatory).data ?? [],
      hypothesis: hypothesis
        ? {
            code: hypothesis.code,
            claim: hypothesis.claim,
            href: `/warengruppen/${event.material_group_id}/hypothesen/${hypothesis.code}`,
          }
        : null,
      canDecide: !award && event.lead_user_id === auth.userId,
      decision: award
        ? { option: award.option_code, by: award.decided_by_name, at: iso(award.decided_at) }
        : null,
    });
  }

  leadToken(auth: AuthContext, eventId: string): Promise<{ confirm: string }> {
    return this.scope(
      auth,
      async (tx, orgId) => {
        const event = await this.eventOf(tx, eventId);
        if (event.lead_user_id !== auth.userId) throw forbidden();
        return {
          confirm: await issueConfirmToken(tx, {
            orgId,
            userId: auth.userId,
            purpose: sourcingAwardTool,
            objectType: 'sourcing_event',
            objectId: event.id,
          }),
        };
      },
      false,
    );
  }

  /**
   * `sourcing.award`: nur der Lead, nur mit Token, nie eine Option mit verletzter Regel. Danach
   * Zuschläge und Absagen als Entwurf, die Hypothese bestätigt auf R3 mit dem EBIT der Vergabe und
   * der Baseline (E-K8-20, T8-12)
   */
  award(auth: AuthContext, eventId: string, body: SourcingAward): Promise<SourcingFolder> {
    return this.scope(
      auth,
      async (tx, orgId) => {
        const event = await this.eventOf(tx, eventId);
        if (event.lead_user_id !== auth.userId) throw forbidden();
        const { offers, options, cost } = await this.optionsOf(tx, orgId, event);
        const option = options.find((entry) => entry.key === body.option);
        if (!option) throw notFound();
        if (option.violated.length > 0) {
          throw new ConflictException({ statusCode: 409, code: 'regel_verletzt' });
        }
        if (await this.awardOf(tx, event.id)) {
          throw new ConflictException({ statusCode: 409, code: 'schon_vergeben' });
        }
        await this.useToken(tx, body.token, sourcingAwardTool, event.id);
        const now = currentTime();
        const notices = this.noticesOf(event, option, offers, 'entwurf');
        const [award] = (
          await tx.execute<{ id: string }>(sql`
            insert into sourcing_award (org_id, sourcing_event_id, option_code, allocation,
              ebit_year_cents, gap_to_should_permille, notices, decided_by, decided_at)
            values (${orgId}, ${event.id}, ${option.key},
              ${JSON.stringify(option.allocation)}::jsonb, ${option.ebitYearCents},
              ${Math.round(option.gapToShouldPercent * 10)}, ${JSON.stringify(notices)}::jsonb,
              ${auth.userId}, ${now})
            returning id`)
        ).rows;
        await tx.execute(sql`
          update sourcing_event set state = 'vergeben' where id = ${event.id}`);
        if (event.hypothesis_id && award) {
          const [hypothesis] = (
            await tx.execute<{ effects: unknown; links: unknown }>(sql`
              select effects, links from hypothesis where id = ${event.hypothesis_id}`)
          ).rows;
          const effects = z
            .array(z.record(z.string(), z.unknown()))
            .safeParse(hypothesis?.effects).data;
          const updated = (effects ?? []).map((effect) =>
            effect.kind === 'ebit'
              ? { kind: 'ebit', lowCents: option.ebitYearCents, highCents: option.ebitYearCents }
              : effect,
          );
          const baselineOn = berlinDate(
            new Date(new Date(`${event.starts_on}T12:00:00.000Z`).getTime() - 86_400_000),
          );
          const links = {
            ...(z.record(z.string(), z.unknown()).safeParse(hypothesis?.links).data ?? {}),
            sourcing: {
              eventId: event.id,
              awardId: award.id,
              option: option.key,
              baselineOn,
              unit: cost?.unit ?? 'Stück',
            },
          };
          await tx.execute(sql`
            update hypothesis set state = 'bestaetigt', maturity = greatest(maturity, 3),
              effects = ${JSON.stringify(updated)}::jsonb, links = ${JSON.stringify(links)}::jsonb
            where id = ${event.hypothesis_id}`);
        }
        return this.folderIn(auth, tx, orgId, eventId);
      },
      false,
    );
  }

  /** Zuschläge und Absagen je Akte senden, nur der Commodity Manager mit Token (T8-09) */
  sendNotices(
    auth: AuthContext,
    groupId: string,
    eventId: string,
    token: string,
  ): Promise<SourcingView> {
    return this.scope(
      auth,
      async (tx, orgId) => {
        const event = await this.eventOf(tx, eventId);
        if (event.material_group_id !== groupId) throw notFound();
        if (event.owner_user_id !== auth.userId) throw forbidden();
        const award = await this.awardOf(tx, event.id);
        const open = award?.notices.filter((entry) => entry.state === 'entwurf') ?? [];
        if (!award || open.length === 0) {
          throw new ConflictException({ statusCode: 409, code: 'nichts_offen' });
        }
        await this.useToken(tx, token, sourcingNoticeTool, event.id);
        const now = currentTime();
        for (const notice of open) {
          await tx.execute(sql`
            update sourcing_invite set outcome = ${notice.kind}, outcome_text = ${notice.text},
              outcome_sent_by = ${auth.userId}, outcome_sent_at = ${now}
            where event_ref = ${event.id} and relationship_id = ${notice.relationshipId}
              and state = 'gesendet'`);
        }
        const notices = award.notices.map((entry) => ({ ...entry, state: 'gesendet' as const }));
        await tx.execute(sql`
          update sourcing_award set notices = ${JSON.stringify(notices)}::jsonb
          where id = ${award.id}`);
        return this.viewIn(auth, tx, orgId, groupId, eventId);
      },
      false,
    );
  }

  /**
   * Regie (K8-d.2, Drehbuch K8 Schritt 5): die Anfragen, wie Jonas Feld sie am 20.01. gesendet hat,
   * die Angebote, wie sie bis 02.02. eingingen, die Wege A bis C und die Zahl der Angebote als
   * Kennzahl der Annahme (H4 A1). Lieferanten mit Konto legen ihr Angebot in ihrer eigenen Sitzung
   * ab; null, wenn es die Vergabe nicht gibt.
   */
  async receiveDemoOffers(
    orgId: string,
    signal: SourcingOffersSignal,
    now: Date,
  ): Promise<number | null> {
    const buyer = { userId: signal.sentBy, organizationId: orgId };
    const event = await this.tenant.run(buyer, async (tx) => {
      const [row] = (
        await tx.execute<{ id: string; material_group_id: string; family: string; unit: string }>(
          sql`
            select e.id, e.material_group_id, e.family,
              coalesce(f.model ->> 'unit', 'Stück') as unit
            from sourcing_event e
            left join cost_family f on f.material_group_id = e.material_group_id
              and f.key = e.family
            where e.title = ${signal.title} and e.state <> 'abgeschlossen'
            order by e.created_at desc limit 1`,
        )
      ).rows;
      if (!row) return null;
      const [person] = (
        await tx.execute<{ name: string }>(sql`
          select name from app_user where id = ${signal.sentBy}`)
      ).rows;
      await sendInvitesIn(tx, {
        eventId: row.id,
        userId: signal.sentBy,
        name: person?.name ?? '',
        dueOn: signal.dueOn,
        at: new Date(signal.sentAt),
      });
      const invites = (
        await tx.execute<{ id: string; relationship_id: string }>(sql`
          select id, relationship_id from sourcing_invite where event_ref = ${row.id}`)
      ).rows;
      return { ...row, invites };
    });
    if (!event) return null;
    let received = 0;
    for (const offer of signal.offers) {
      const supplier = hollmannSuppliers.find((entry) => entry.key === offer.supplier);
      const invite = event.invites.find(
        (entry) => entry.relationship_id === supplier?.relationshipId,
      );
      if (!supplier || !invite) continue;
      // Lieferanten arbeiten im Kontext genau eines Kunden (PLT-04)
      const session = offer.by
        ? { userId: offer.by, organizationId: supplier.id, customerOrganizationId: orgId }
        : buyer;
      const body = offerBodySchema.parse({
        lines: [{ family: event.family, priceCents: offer.priceCents, unit: event.unit }],
        capacityCents: offer.capacityCents,
        reserved: offer.reserved,
        conditions: offer.conditions,
      });
      received += await this.tenant.run(
        session,
        async (tx) =>
          (
            await tx.execute<{ id: string }>(sql`
            insert into sourcing_offer (relationship_id, owner_org_id, visibility, invite_id,
              version, body, received_on, created_by, created_at)
            values (${supplier.relationshipId}, ${session.organizationId}, 'shared', ${invite.id},
              1, ${JSON.stringify(body)}::jsonb, ${offer.receivedOn}, ${session.userId},
              ${new Date(`${offer.receivedOn}T10:00:00.000Z`)})
            on conflict on constraint sourcing_offer_invite_version do nothing
            returning id`)
          ).rows.length,
      );
    }
    await this.tenant.run(buyer, async (tx) => {
      const paths = signal.paths.map((path) => ({
        key: path.key,
        title: path.title,
        allocation: path.allocation.flatMap(([key, volumeCents]) => {
          const supplier = hollmannSuppliers.find((entry) => entry.key === key);
          return supplier ? [{ relationshipId: supplier.relationshipId, volumeCents }] : [];
        }),
      }));
      await tx.execute(sql`
        update sourcing_event set paths = ${JSON.stringify(paths)}::jsonb, state = 'angebote'
        where id = ${event.id} and state in ('vorbereiten', 'anfragen', 'angebote')`);
      const [count] = (
        await tx.execute<{ n: number }>(sql`
          select count(distinct o.invite_id)::int as n from sourcing_offer o
          join sourcing_invite i on i.id = o.invite_id where i.event_ref = ${event.id}`)
      ).rows;
      await tx.execute(sql`
        insert into kpi_reading (org_id, material_group_id, key, measured_on, value, count, source)
        values (${orgId}, ${event.material_group_id}, ${signal.kpi}, ${berlinDate(now)},
          ${count?.n ?? 0}, ${count?.n ?? 0}, 'Vergabe: eingegangene Angebote')`);
    });
    // K8-e (Drehbuch K8 Schritt 6): Saar lässt die Verhandlung zu, Jonas Feld hat den Rahmen am
    // 02.02. als Entwurf; frei gibt er ihn in der Vergabe mit Token
    const negotiation = signal.negotiation;
    const partner = hollmannSuppliers.find((entry) => entry.key === negotiation.supplier);
    const invite = event.invites.find((entry) => entry.relationship_id === partner?.relationshipId);
    if (partner && invite) {
      await this.tenant.run(
        {
          userId: negotiation.by,
          organizationId: partner.id,
          customerOrganizationId: orgId,
        },
        async (tx) => {
          const [existing] = (
            await tx.execute<{ id: string }>(sql`
              select id from supplier_negotiation_setting where invite_id = ${invite.id}`)
          ).rows;
          if (existing) return;
          await tx.execute(sql`
            insert into supplier_negotiation_setting (relationship_id, invite_id, allowed,
              floor_percent, min_volume_cents, note, set_by)
            values (${partner.relationshipId}, ${invite.id}, ${negotiation.setting.allowed},
              ${negotiation.setting.floorPercent}, ${negotiation.setting.minVolumeCents},
              ${negotiation.setting.note}, ${negotiation.by})`);
        },
      );
      await this.tenant.run(buyer, (tx) =>
        draftFrame(tx, {
          orgId,
          eventId: event.id,
          relationshipId: partner.relationshipId,
          frame: negotiation.frame,
          userId: signal.sentBy,
        }),
      );
    }
    return received;
  }

  /** Heute: Anfragen senden und Mitteilungen senden beim Commodity Manager, Vergeben beim Lead */
  async dueItems(auth: AuthContext): Promise<DueItem[]> {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'warengruppen.sehen')) return [];
    const rows = await this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) =>
        (
          await tx.execute<{
            id: string;
            group_id: string;
            title: string;
            family: string;
            state: string;
            owner_user_id: string | null;
            lead_user_id: string | null;
            drafts: number;
            offers: number;
            paths: number;
            awarded: boolean;
            notices: unknown;
            created_at: Date | string;
          }>(sql`
            select e.id, e.material_group_id as group_id, e.title,
              coalesce(f.name, e.family) as family, e.state, e.owner_user_id, g.lead_user_id,
              (select count(*)::int from sourcing_invite i
                where i.event_ref = e.id and i.state = 'entwurf') as drafts,
              (select count(distinct o.invite_id)::int from sourcing_offer o
                join sourcing_invite i on i.id = o.invite_id where i.event_ref = e.id) as offers,
              jsonb_array_length(e.paths) as paths,
              a.id is not null as awarded, a.notices, e.created_at
            from sourcing_event e
            join material_group g on g.id = e.material_group_id
            left join cost_family f on f.material_group_id = e.material_group_id
              and f.key = e.family
            left join sourcing_award a on a.sourcing_event_id = e.id
            where e.state <> 'abgeschlossen'
              and (e.owner_user_id = ${auth.userId} or g.lead_user_id = ${auth.userId})
            order by e.created_at, e.id`)
        ).rows,
      { readOnly: true },
    );
    const today = berlinDate(currentTime());
    return rows.flatMap((row): DueItem[] => {
      const base = {
        id: row.id,
        supplier: '',
        detail: row.title,
        dueDate: today,
      };
      const items: DueItem[] = [];
      const own = row.owner_user_id === auth.userId;
      const href = `/warengruppen/${row.group_id}/vergaben/${row.id}`;
      if (own && row.drafts > 0) {
        items.push({
          ...base,
          kind: 'sourcing',
          href,
          sourcing: { step: 'anfragen', family: row.family },
        });
      }
      if (row.lead_user_id === auth.userId && !row.awarded && row.paths > 0 && row.offers > 0) {
        items.push({
          ...base,
          id: `${row.id}:vergeben`,
          kind: 'sourcing',
          href: `/mappe/vergabe/${row.id}`,
          sourcing: { step: 'vergeben', family: row.family },
        });
      }
      const notices = z.array(sourcingNoticeSchema).safeParse(row.notices).data ?? [];
      if (own && notices.some((entry) => entry.state === 'entwurf')) {
        items.push({
          ...base,
          id: `${row.id}:mitteilen`,
          kind: 'sourcing',
          href,
          sourcing: { step: 'mitteilen', family: row.family },
        });
      }
      return items;
    });
  }
}

/** Anfragen je Akte senden: geteilt, mit Frist, Person und Zeit (auch für die Regie) */
export async function sendInvitesIn(
  tx: TenantTransaction,
  input: { eventId: string; userId: string; name: string; dueOn: string; at: Date },
) {
  await tx.execute(sql`
    update sourcing_invite set state = 'gesendet', visibility = 'shared', due_on = ${input.dueOn},
      sent_by = ${input.userId}, sent_by_name = ${input.name}, sent_at = ${input.at}
    where event_ref = ${input.eventId} and state = 'entwurf'`);
  await tx.execute(sql`
    update sourcing_event set state = 'anfragen'
    where id = ${input.eventId} and state = 'vorbereiten'`);
}
