import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  buyerProposal,
  type ForbiddenFacts,
  type NegotiationFrame,
  type NegotiationRoundView,
  type NegotiationView,
  negotiationFrameSchema,
  negotiationStatusOf,
  negotiationViewSchema,
  offerBodySchema,
  type RoundEntry,
  type RoundProposal,
  roundLeaks,
  roundProposalSchema,
  roundText,
  type SupplierInquiry,
  type SupplierInquiryList,
  type SupplierNegotiation,
  shortlistEntrySchema,
  supplierInquiryListSchema,
  supplierInquirySchema,
  supplierProposal,
} from '@reziproq/shared';
import { z } from 'zod';
import { TenantDatabase } from '../../common/database.module.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { CustomersService } from '../customers/customers.service.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { familyCostOf } from './sourcing.service.js';

// VG-01 Verhandlung der Agenten (K8-e, E-K8-21, E-K8-22). Der Rahmen je Bieter liegt beim Käufer,
// frei gibt ihn der Commodity Manager mit Token (`negotiation.frame.release`). Danach laufen die
// Runden: der Käufer-Agent in der Sitzung des Käufers, der Agent des Lieferanten in der Sitzung des
// Lieferanten und nur mit dessen Zulassung; ohne Zulassung entsteht die Antwort als Entwurf für einen
// Menschen beim Lieferanten (T8-VG1). Jede Runde ist unverbindlich und geht nur durch den
// Prüfschritt hinaus (T8-10). Bindend ist erst das Angebot, das ein Mensch beim Lieferanten mit Token
// bestätigt (`offer.confirm`, T8-09).

export const frameReleaseTool = 'negotiation.frame.release';
export const offerConfirmTool = 'offer.confirm';
/** Technische Person der Agenten in beiden Sitzungen (wie die Läufe der Wert-Engine) */
const agentUser = 'system:verhandlung';

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null);
const roundOne = (value: number) => Math.round(value * 10) / 10;
const proposalOf = (raw: unknown) =>
  roundProposalSchema.safeParse(raw).data ?? {
    percent: 0,
    volumeCents: null,
    program: false,
    needsVolume: false,
  };

type RoundRow = {
  id: string;
  round_no: number;
  side: 'buyer' | 'supplier';
  proposal: unknown;
  text: string;
  author_kind: NegotiationRoundView['authorKind'];
  author_org: string;
  state: 'entwurf' | 'gesendet';
  sent_at: Date | string | null;
};

async function roundsOf(tx: TenantTransaction, inviteId: string) {
  return (
    await tx.execute<RoundRow>(sql`
      select id, round_no, side, proposal, text, author_kind, author_org, state, sent_at
      from negotiation_round where invite_id = ${inviteId}
      order by round_no, (side = 'supplier'), created_at, id`)
  ).rows;
}

const roundView = (row: RoundRow): NegotiationRoundView => ({
  id: row.id,
  round: row.round_no,
  side: row.side,
  text: row.text,
  authorKind: row.author_kind,
  authorOrg: row.author_org,
  state: row.state,
  sentAt: iso(row.sent_at),
});

/** Gesendete Runden als Eingabe der Regeln */
const entriesOf = (rows: RoundRow[]): RoundEntry[] =>
  rows
    .filter((row) => row.state === 'gesendet')
    .map((row) => ({ round: row.round_no, side: row.side, proposal: proposalOf(row.proposal) }));

type BuyerState = {
  relationshipId: string;
  inviteId: string;
  eventId: string;
  groupId: string;
  supplierOrgId: string;
  supplier: string;
  buyerName: string;
  frameId: string | null;
  frame: NegotiationFrame | null;
  frameStatus: string | null;
  releasedRounds: number;
  released: { by: string; at: string } | null;
  ownerUserId: string | null;
  leadUserId: string | null;
  todayCents: number;
  shouldCents: number;
  rows: RoundRow[];
  forbidden: ForbiddenFacts;
  confirmed: boolean;
};

const amountText = (value: number) =>
  `${Number.isInteger(value) ? value : value.toFixed(1).replace('.', ',')} %`;

/** Was der Käufer über die Verhandlung mit einem Bieter weiß, in seiner eigenen Sitzung */
async function buyerStateOf(
  tx: TenantTransaction,
  orgId: string,
  eventId: string,
  relationshipId: string,
): Promise<BuyerState> {
  if (!uuidPattern.test(eventId) || !uuidPattern.test(relationshipId)) throw notFound();
  const [row] = (
    await tx.execute<{
      invite_id: string;
      group_id: string;
      family: string;
      shortlist: unknown;
      owner_user_id: string | null;
      lead_user_id: string | null;
      supplier_org_id: string;
      supplier: string;
      buyer_name: string;
    }>(sql`
      select i.id as invite_id, e.material_group_id as group_id, e.family, e.shortlist,
        e.owner_user_id, g.lead_user_id, r.supplier_org_id,
        coalesce(side.display_name, o.name) as supplier, buyer.name as buyer_name
      from sourcing_event e
      join material_group g on g.id = e.material_group_id
      join sourcing_invite i on i.event_ref = e.id and i.relationship_id = ${relationshipId}
      join relationship r on r.id = i.relationship_id
      join organization o on o.id = r.supplier_org_id
      join organization buyer on buyer.id = ${orgId}
      left join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
      where e.id = ${eventId} and i.state = 'gesendet'`)
  ).rows;
  if (!row) throw notFound();
  const [frameRow] = (
    await tx.execute<{
      id: string;
      body: unknown;
      status: string;
      released_rounds: number;
      released_by_name: string | null;
      released_at: Date | string | null;
    }>(sql`
      select id, body, status, released_rounds, released_by_name, released_at
      from negotiation_frame where invite_id = ${row.invite_id}
      order by created_at desc limit 1`)
  ).rows;
  const cost = await familyCostOf(tx, row.group_id, row.family);
  const rows = await roundsOf(tx, row.invite_id);
  const frame = negotiationFrameSchema.safeParse(frameRow?.body).data ?? null;
  const others = (z.array(shortlistEntrySchema).safeParse(row.shortlist).data ?? [])
    .filter((entry) => entry.relationshipId !== relationshipId)
    .flatMap((entry) => [entry.name, entry.name.split(' ')[0] ?? entry.name]);
  const limits = (
    await tx.execute<{ limits: unknown }>(sql`
      select limits from mandate
      where relationship_id = ${relationshipId} and status = 'confirmed'
      order by version desc limit 1`)
  ).rows[0]?.limits;
  const mandateAmounts = (
    z
      .array(
        z.object({
          min: z.number().nullable(),
          max: z.number().nullable(),
          unit: z.string().nullable(),
        }),
      )
      .safeParse(limits).data ?? []
  ).flatMap((limit) =>
    limit.unit === 'percent'
      ? [limit.min, limit.max].flatMap((value) => (value === null ? [] : [amountText(value)]))
      : [],
  );
  const [confirmed] = (
    await tx.execute<{ confirmed: boolean }>(sql`
      select confirmed_at is not null as confirmed from sourcing_offer
      where invite_id = ${row.invite_id} order by version desc limit 1`)
  ).rows;
  const should = cost?.shouldCents ?? 0;
  return {
    relationshipId,
    inviteId: row.invite_id,
    eventId,
    groupId: row.group_id,
    supplierOrgId: row.supplier_org_id,
    supplier: row.supplier,
    buyerName: row.buyer_name,
    frameId: frameRow?.id ?? null,
    frame,
    frameStatus: frameRow?.status ?? null,
    releasedRounds: frameRow?.released_rounds ?? 0,
    released:
      frameRow?.released_by_name && frameRow.released_at
        ? { by: frameRow.released_by_name, at: iso(frameRow.released_at) ?? '' }
        : null,
    ownerUserId: row.owner_user_id,
    leadUserId: row.lead_user_id,
    todayCents: cost?.today.get(relationshipId) ?? 0,
    shouldCents: should,
    rows,
    forbidden: {
      names: others,
      amounts: [
        ...(frame ? [amountText(frame.targetGapPercent)] : []),
        ...(should > 0
          ? [`${(should / 100).toFixed(2).replace('.', ',')} €`, `${Math.round(should / 100)} €`]
          : []),
        ...mandateAmounts,
      ],
    },
    confirmed: confirmed?.confirmed ?? false,
  };
}

/** Stand je Bieter für die Seite Vergabe: „Runde 2 von 3“ */
export async function negotiationSummaries(
  tx: TenantTransaction,
  orgId: string,
  eventId: string,
): Promise<Map<string, { status: NegotiationView['status']; completed: number; max: number }>> {
  const frames = (
    await tx.execute<{ relationship_id: string }>(sql`
      select distinct f.relationship_id from negotiation_frame f
      where f.sourcing_event_id = ${eventId}`)
  ).rows;
  const result = new Map<
    string,
    { status: NegotiationView['status']; completed: number; max: number }
  >();
  for (const frame of frames) {
    const state = await buyerStateOf(tx, orgId, eventId, frame.relationship_id);
    if (!state.frame) continue;
    result.set(frame.relationship_id, {
      ...statusOf(state),
      max: state.frame.maxRounds,
    });
  }
  return result;
}

function statusOf(state: BuyerState): { status: NegotiationView['status']; completed: number } {
  // Ein geänderter Rahmen (VG-01 „Rahmen ändern“) ist wieder Entwurf; die Runden davor zählen weiter
  if (!state.frame || state.frameStatus === 'entwurf') {
    return {
      status: 'entwurf',
      completed: entriesOf(state.rows).filter((entry) => entry.side === 'supplier').length,
    };
  }
  const computed = negotiationStatusOf(
    state.frame,
    entriesOf(state.rows),
    state.todayCents,
    state.shouldCents,
    state.frameStatus === 'gestoppt',
    state.releasedRounds,
  );
  // Ein Gebot ohne gesendete Antwort: die Antwort liegt bei einem Menschen des Lieferanten
  const lastBuyer = state.rows.filter((row) => row.side === 'buyer').at(-1);
  const answered = state.rows.some(
    (row) =>
      row.side === 'supplier' && row.state === 'gesendet' && row.round_no === lastBuyer?.round_no,
  );
  if (computed.status === 'laeuft' && lastBuyer && !answered) {
    return { status: 'wartet', completed: computed.completed };
  }
  return computed;
}

@Injectable()
export class NegotiationService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(CustomersService) private readonly customers: CustomersService,
  ) {}

  private buyerScope<T>(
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

  private viewOf(auth: AuthContext, state: BuyerState): NegotiationView {
    if (!state.frame) throw notFound();
    const { status, completed } = statusOf(state);
    const lastSupplier = state.rows
      .filter((row) => row.side === 'supplier' && row.state === 'gesendet')
      .at(-1);
    const current = lastSupplier ? proposalOf(lastSupplier.proposal) : null;
    const price = current ? state.todayCents * (1 + current.percent / 100) : 0;
    const owner = state.ownerUserId === auth.userId;
    return negotiationViewSchema.parse({
      relationshipId: state.relationshipId,
      supplier: state.supplier,
      status,
      completed,
      maxRounds: state.frame.maxRounds,
      frame: state.frame,
      released: state.released,
      rounds: state.rows.map(roundView),
      current: current
        ? {
            percent: current.percent,
            gapToShouldPercent:
              state.shouldCents > 0
                ? roundOne(((price - state.shouldCents) / state.shouldCents) * 100)
                : 0,
            volumeCents: current.volumeCents,
            program: current.program,
          }
        : null,
      agent: lastSupplier ? lastSupplier.author_kind === 'reziproq' : null,
      confirmed: state.confirmed,
      canRelease: owner && status === 'entwurf',
      // VG-01 „Rahmen ändern“: solange niemand bestätigt hat und nichts gestoppt oder beendet ist
      canEditFrame:
        owner &&
        !state.confirmed &&
        (state.frameStatus === 'entwurf' || state.frameStatus === 'freigegeben'),
      canContinue: owner && status === 'pause',
      canStop:
        (owner || state.leadUserId === auth.userId) &&
        ['laeuft', 'pause', 'wartet'].includes(status),
    });
  }

  view(
    auth: AuthContext,
    groupId: string,
    eventId: string,
    relationshipId: string,
  ): Promise<NegotiationView> {
    return this.buyerScope(auth, async (tx, orgId) => {
      const state = await buyerStateOf(tx, orgId, eventId, relationshipId);
      if (state.groupId !== groupId) throw notFound();
      return this.viewOf(auth, state);
    });
  }

  /** Rahmen als Entwurf anlegen oder ändern, nur die verantwortliche Person, nur vor der Freigabe */
  saveFrame(
    auth: AuthContext,
    groupId: string,
    eventId: string,
    relationshipId: string,
    frame: NegotiationFrame,
  ): Promise<NegotiationView> {
    return this.buyerScope(
      auth,
      async (tx, orgId) => {
        const state = await buyerStateOf(tx, orgId, eventId, relationshipId);
        if (state.groupId !== groupId) throw notFound();
        if (state.ownerUserId !== auth.userId) throw forbidden();
        if (state.confirmed) {
          throw new ConflictException({ statusCode: 409, code: 'schon_bestaetigt' });
        }
        await saveFrameIn(tx, { state, frame, userId: auth.userId, relationshipId });
        const next = await buyerStateOf(tx, orgId, eventId, relationshipId);
        return this.viewOf(auth, next);
      },
      false,
    );
  }

  frameToken(
    auth: AuthContext,
    groupId: string,
    eventId: string,
    relationshipId: string,
  ): Promise<{ confirm: string }> {
    return this.buyerScope(
      auth,
      async (tx, orgId) => {
        const state = await buyerStateOf(tx, orgId, eventId, relationshipId);
        if (state.groupId !== groupId || !state.frameId) throw notFound();
        if (state.ownerUserId !== auth.userId) throw forbidden();
        return {
          confirm: await issueConfirmToken(tx, {
            orgId,
            userId: auth.userId,
            purpose: frameReleaseTool,
            objectType: 'negotiation_frame',
            objectId: state.frameId,
          }),
        };
      },
      false,
    );
  }

  /** `negotiation.frame.release` mit Token; danach laufen die Agenten (T8-08) */
  async release(
    auth: AuthContext,
    groupId: string,
    eventId: string,
    relationshipId: string,
    token: string,
  ): Promise<NegotiationView> {
    const orgId = await this.buyerScope(
      auth,
      async (tx, org) => {
        const state = await buyerStateOf(tx, org, eventId, relationshipId);
        if (state.groupId !== groupId || !state.frameId) throw notFound();
        if (state.ownerUserId !== auth.userId) throw forbidden();
        if (state.frameStatus !== 'entwurf') {
          throw new ConflictException({ statusCode: 409, code: 'schon_freigegeben' });
        }
        if (
          !uuidPattern.test(token) ||
          !(await consumeConfirmToken(
            tx,
            token,
            frameReleaseTool,
            'negotiation_frame',
            state.frameId,
          ))
        ) {
          throw new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
        }
        const [person] = (
          await tx.execute<{ name: string }>(
            sql`select name from app_user where id = ${auth.userId}`,
          )
        ).rows;
        await tx.execute(sql`
          update negotiation_frame set status = 'freigegeben', released_by = ${auth.userId},
            released_by_name = ${person?.name ?? ''}, released_at = ${currentTime()}
          where id = ${state.frameId}`);
        await tx.execute(sql`
          update sourcing_event set state = 'verhandeln'
          where id = ${eventId} and state in ('anfragen', 'angebote')`);
        return org;
      },
      false,
    );
    await this.advance(orgId, eventId, relationshipId);
    return this.view(auth, groupId, eventId, relationshipId);
  }

  /** Nach einer Runde ohne Bewegung gibt ein Mensch die nächste frei */
  async continueRound(
    auth: AuthContext,
    groupId: string,
    eventId: string,
    relationshipId: string,
  ): Promise<NegotiationView> {
    const orgId = await this.buyerScope(
      auth,
      async (tx, org) => {
        const state = await buyerStateOf(tx, org, eventId, relationshipId);
        if (state.groupId !== groupId || !state.frameId) throw notFound();
        if (state.ownerUserId !== auth.userId) throw forbidden();
        const { status, completed } = statusOf(state);
        if (status !== 'pause')
          throw new ConflictException({ statusCode: 409, code: 'keine_pause' });
        await tx.execute(sql`
          update negotiation_frame set released_rounds = ${completed + 1}
          where id = ${state.frameId}`);
        return org;
      },
      false,
    );
    await this.advance(orgId, eventId, relationshipId);
    return this.view(auth, groupId, eventId, relationshipId);
  }

  /** `negotiation.stop`: sofort, für den Commodity Manager und den Lead (T8-08) */
  stop(
    auth: AuthContext,
    groupId: string,
    eventId: string,
    relationshipId: string,
  ): Promise<NegotiationView> {
    return this.buyerScope(
      auth,
      async (tx, orgId) => {
        const state = await buyerStateOf(tx, orgId, eventId, relationshipId);
        if (state.groupId !== groupId || !state.frameId) throw notFound();
        if (state.ownerUserId !== auth.userId && state.leadUserId !== auth.userId) {
          throw forbidden();
        }
        await tx.execute(sql`
          update negotiation_frame set status = 'gestoppt', stopped_by = ${auth.userId},
            stopped_at = ${currentTime()}
          where id = ${state.frameId} and status = 'freigegeben'`);
        const next = await buyerStateOf(tx, orgId, eventId, relationshipId);
        return this.viewOf(auth, next);
      },
      false,
    );
  }

  /**
   * Die Agenten spielen Runden, solange die Verhandlung läuft: Gebot des Käufers in seiner
   * Sitzung, Antwort des Lieferanten in dessen Sitzung und nur mit Zulassung; ohne Zulassung als
   * Entwurf für einen Menschen. Jede Runde geht nur durch den Prüfschritt hinaus (T8-10).
   */
  async advance(buyerOrgId: string, eventId: string, relationshipId: string): Promise<void> {
    const buyer = { userId: agentUser, organizationId: buyerOrgId };
    for (let step = 0; step < 6; step += 1) {
      const next = await this.tenant.run(buyer, async (tx) => {
        const state = await buyerStateOf(tx, buyerOrgId, eventId, relationshipId);
        if (!state.frame || state.frameStatus !== 'freigegeben' || !state.frameId) return null;
        const { status, completed } = statusOf(state);
        if (status === 'ziel' || status === 'ende') {
          await tx.execute(sql`
            update negotiation_frame set status = 'beendet' where id = ${state.frameId}`);
          return null;
        }
        if (status !== 'laeuft' && status !== 'wartet') return null;
        const round = completed + 1;
        const asked = state.rows.some((row) => row.side === 'buyer' && row.round_no === round);
        if (!asked) {
          const ask: RoundProposal = {
            ...buyerProposal(
              state.frame,
              entriesOf(state.rows),
              state.todayCents,
              state.shouldCents,
            ),
            todayCents: state.todayCents,
          };
          const program = ask.program ? state.frame.program : null;
          if (program) ask.programDetail = program;
          const text = roundText({
            side: 'buyer',
            round,
            proposal: ask,
            arguments: state.frame.arguments,
            program,
            previous: null,
            buyerName: state.buyerName,
          });
          // T8-10: Eine Runde mit verbotenen Fakten geht nie hinaus
          if (roundLeaks(text, state.forbidden).length > 0) {
            await tx.execute(sql`
              update negotiation_frame set status = 'gestoppt', stopped_by = ${agentUser},
                stopped_at = ${currentTime()}
              where id = ${state.frameId}`);
            return null;
          }
          await tx.execute(sql`
            insert into negotiation_round (relationship_id, owner_org_id, visibility, invite_id,
              round_no, side, proposal, text, author_kind, author_org, state, sent_at)
            values (${relationshipId}, ${buyerOrgId}, 'shared', ${state.inviteId}, ${round},
              'buyer', ${JSON.stringify(ask)}::jsonb, ${text}, 'reziproq', ${state.buyerName},
              'gesendet', ${currentTime()})`);
        }
        return { state, round };
      });
      if (!next) return;
      const answered = await this.supplierAnswer(buyerOrgId, next.state, next.round);
      if (!answered) return;
    }
  }

  /** Antwort des Lieferanten in seiner Sitzung; false, wenn sie bei einem Menschen liegt */
  private supplierAnswer(buyerOrgId: string, state: BuyerState, round: number) {
    return this.tenant.run(
      {
        userId: agentUser,
        organizationId: state.supplierOrgId,
        customerOrganizationId: buyerOrgId,
      },
      async (tx) => {
        const rows = await roundsOf(tx, state.inviteId);
        const existing = rows.find((row) => row.side === 'supplier' && row.round_no === round);
        if (existing) return existing.state === 'gesendet';
        const ask = rows.find((row) => row.side === 'buyer' && row.round_no === round);
        if (!ask) return false;
        const setting = await settingOf(tx, state.inviteId);
        const askProposal = proposalOf(ask.proposal);
        // Eigenes Angebot gegen heute: ohne Untergrenze bleibt der Entwurf dabei (E-K8-22)
        const [latest] = (
          await tx.execute<{ body: unknown }>(sql`
            select body from sourcing_offer where invite_id = ${state.inviteId}
            order by version desc limit 1`)
        ).rows;
        const price = offerBodySchema.safeParse(latest?.body).data?.lines[0]?.priceCents ?? null;
        const today = askProposal.todayCents ?? 0;
        const current = price && today > 0 ? Math.round((price / today - 1) * 1000) / 10 : null;
        const answer: RoundProposal = {
          ...supplierProposal(setting, askProposal, current),
          ...(askProposal.todayCents ? { todayCents: askProposal.todayCents } : {}),
        };
        const previous =
          rows.filter((row) => row.side === 'supplier' && row.state === 'gesendet').at(-1) ?? null;
        const [own] = (
          await tx.execute<{ name: string }>(sql`
            select name from organization where id = ${state.supplierOrgId}`)
        ).rows;
        const text = roundText({
          side: 'supplier',
          round,
          proposal: answer,
          arguments: [],
          program: askProposal.programDetail ?? null,
          previous: previous ? proposalOf(previous.proposal) : null,
          buyerName: state.buyerName,
        });
        if (roundLeaks(text, state.forbidden).length > 0) return false;
        const allowed = setting.allowed && setting.floorPercent !== null;
        await tx.execute(sql`
          insert into negotiation_round (relationship_id, owner_org_id, visibility, invite_id,
            round_no, side, proposal, text, author_kind, author_org, state, sent_at)
          values (${state.relationshipId}, ${state.supplierOrgId},
            ${allowed ? 'shared' : 'internal'}, ${state.inviteId}, ${round}, 'supplier',
            ${JSON.stringify(answer)}::jsonb, ${text}, ${allowed ? 'reziproq' : 'mit_reziproq'},
            ${own?.name ?? state.supplier}, ${allowed ? 'gesendet' : 'entwurf'},
            ${allowed ? currentTime() : null})`);
        return allowed;
      },
    );
  }

  // Lieferantenseite (Vorlage L8-Angebot), immer im Kontext genau dieses Kunden

  inquiries(auth: AuthContext, relationshipId: string): Promise<SupplierInquiryList> {
    return this.customers.inCustomer(auth, relationshipId, async (tx) => {
      const rows = (
        await tx.execute<{
          id: string;
          title: string;
          due_on: string | null;
          offered: boolean;
          outcome: 'zuschlag' | 'absage' | null;
        }>(sql`
          select i.id, i.title, i.due_on::text as due_on, i.outcome,
            exists (select 1 from sourcing_offer o where o.invite_id = i.id) as offered
          from sourcing_invite i
          where i.relationship_id = ${relationshipId} and i.state = 'gesendet'
          order by i.sent_at desc nulls last, i.id`)
      ).rows;
      return supplierInquiryListSchema.parse({
        inquiries: rows.map((row) => ({
          inviteId: row.id,
          title: row.title,
          dueOn: row.due_on,
          offered: row.offered,
          outcome: row.outcome,
          href: `/kunden/${relationshipId}/anfragen/${row.id}`,
        })),
      });
    });
  }

  inquiry(auth: AuthContext, relationshipId: string, inviteId: string): Promise<SupplierInquiry> {
    return this.customers.inCustomer(auth, relationshipId, (tx, customer) =>
      inquiryIn(tx, relationshipId, inviteId, customer.name),
    );
  }

  /** Zulassung, Untergrenze und Kalkulation; nur beim Lieferanten (E-K8-22) */
  async saveSetting(
    auth: AuthContext,
    relationshipId: string,
    inviteId: string,
    setting: SupplierNegotiation,
  ): Promise<SupplierInquiry> {
    const customer = await this.customers.inCustomer(auth, relationshipId, async (tx, own) => {
      const invite = await inviteOf(tx, relationshipId, inviteId);
      const existing = (
        await tx.execute<{ id: string }>(sql`
          select id from supplier_negotiation_setting where invite_id = ${invite.id}`)
      ).rows[0];
      if (existing) {
        await tx.execute(sql`
          update supplier_negotiation_setting set allowed = ${setting.allowed},
            floor_percent = ${setting.floorPercent}, min_volume_cents = ${setting.minVolumeCents},
            note = ${setting.note}, set_by = ${auth.userId}, updated_at = ${currentTime()}
          where id = ${existing.id}`);
      } else {
        await tx.execute(sql`
          insert into supplier_negotiation_setting (relationship_id, invite_id, allowed,
            floor_percent, min_volume_cents, note, set_by)
          values (${relationshipId}, ${invite.id}, ${setting.allowed}, ${setting.floorPercent},
            ${setting.minVolumeCents}, ${setting.note}, ${auth.userId})`);
      }
      return { ...own, eventRef: invite.event_ref };
    });
    return this.inquiry(auth, customer.relationshipId, inviteId);
  }

  /** T8-VG1: Ohne Zulassung sendet ein Mensch die vorbereitete Antwort */
  async sendDraft(
    auth: AuthContext,
    relationshipId: string,
    inviteId: string,
    roundId: string,
  ): Promise<SupplierInquiry> {
    if (!uuidPattern.test(roundId)) throw notFound();
    const sent = await this.customers.inCustomer(auth, relationshipId, async (tx, customer) => {
      const invite = await inviteOf(tx, relationshipId, inviteId);
      const changed = (
        await tx.execute<{ id: string }>(sql`
          update negotiation_round set state = 'gesendet', visibility = 'shared',
            sent_by = ${auth.userId}, sent_at = ${currentTime()}, author_kind = 'mit_reziproq'
          where id = ${roundId} and invite_id = ${invite.id} and state = 'entwurf'
          returning id`)
      ).rows;
      if (changed.length === 0)
        throw new ConflictException({ statusCode: 409, code: 'nicht_offen' });
      return { buyerOrgId: customer.buyerOrgId, eventRef: invite.event_ref };
    });
    await this.advance(sent.buyerOrgId, sent.eventRef, relationshipId);
    return this.inquiry(auth, relationshipId, inviteId);
  }

  confirmToken(
    auth: AuthContext,
    relationshipId: string,
    inviteId: string,
  ): Promise<{ confirm: string }> {
    const organization = auth.organization;
    if (!organization) throw notFound();
    return this.customers.inCustomer(auth, relationshipId, async (tx) => {
      const invite = await inviteOf(tx, relationshipId, inviteId);
      return {
        confirm: await issueConfirmToken(tx, {
          orgId: organization.id,
          userId: auth.userId,
          purpose: offerConfirmTool,
          objectType: 'sourcing_invite',
          objectId: invite.id,
        }),
      };
    });
  }

  /** `offer.confirm`: nur ein Mensch beim Lieferanten, nur mit Token (T8-09) */
  confirm(
    auth: AuthContext,
    relationshipId: string,
    inviteId: string,
    token: string,
  ): Promise<SupplierInquiry> {
    const organization = auth.organization;
    if (!organization) throw notFound();
    return this.customers.inCustomer(auth, relationshipId, async (tx, customer) => {
      const invite = await inviteOf(tx, relationshipId, inviteId);
      const view = await inquiryIn(tx, relationshipId, invite.id, customer.name);
      if (!view.canConfirm || !view.proposal) {
        throw new ConflictException({ statusCode: 409, code: 'nichts_zu_bestaetigen' });
      }
      if (
        !uuidPattern.test(token) ||
        !(await consumeConfirmToken(tx, token, offerConfirmTool, 'sourcing_invite', invite.id))
      ) {
        throw new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
      }
      const latest = view.offers.at(-1);
      const family = (
        await tx.execute<{ body: unknown }>(sql`
          select body from sourcing_offer where invite_id = ${invite.id}
          order by version desc limit 1`)
      ).rows[0]?.body;
      const line = offerBodySchema.safeParse(family).data?.lines[0];
      const now = currentTime();
      const body = {
        lines: [
          {
            family: line?.family ?? view.request.family,
            priceCents: view.proposal.priceCents,
            unit: line?.unit ?? view.request.unit,
          },
        ],
        capacityCents: latest?.capacityCents ?? view.proposal.volumeCents ?? 0,
        reserved: null,
        conditions: [
          ...(latest?.conditions ?? []),
          ...(view.proposal.program ? [view.proposal.program] : []),
        ],
      };
      await tx.execute(sql`
        insert into sourcing_offer (relationship_id, owner_org_id, visibility, invite_id, version,
          body, received_on, confirmed_by, confirmed_at, created_by)
        values (${relationshipId}, ${organization.id}, 'shared', ${invite.id},
          ${(latest?.version ?? 0) + 1}, ${JSON.stringify(offerBodySchema.parse(body))}::jsonb,
          ${now.toISOString().slice(0, 10)}, ${auth.userId}, ${now}, ${auth.userId})`);
      return inquiryIn(tx, relationshipId, invite.id, customer.name);
    });
  }
}

async function saveFrameIn(
  tx: TenantTransaction,
  input: { state: BuyerState; frame: NegotiationFrame; userId: string; relationshipId: string },
) {
  // VG-01 „Rahmen ändern“: auch einen freigegebenen Rahmen; er wird wieder Entwurf, die Agenten
  // warten, bis ihn ein Mensch mit Token erneut freigibt. Gestoppt oder beendet bleibt er so.
  const status = input.state.frameStatus;
  if (status && status !== 'entwurf' && status !== 'freigegeben') {
    throw new ConflictException({ statusCode: 409, code: 'nicht_aenderbar' });
  }
  if (input.state.frameId) {
    await tx.execute(sql`
      update negotiation_frame set body = ${JSON.stringify(input.frame)}::jsonb, status = 'entwurf',
        released_by = null, released_by_name = null, released_at = null
      where id = ${input.state.frameId}`);
    return;
  }
  await tx.execute(sql`
    insert into negotiation_frame (relationship_id, sourcing_event_id, invite_id, body, status,
      created_by)
    values (${input.relationshipId}, ${input.state.eventId}, ${input.state.inviteId},
      ${JSON.stringify(input.frame)}::jsonb, 'entwurf', ${input.userId})`);
}

/** Rahmen als Entwurf für die Regie (Drehbuch K8): wie Jonas Feld ihn am 02.02. anlegte */
export async function draftFrame(
  tx: TenantTransaction,
  input: {
    orgId: string;
    eventId: string;
    relationshipId: string;
    frame: NegotiationFrame;
    userId: string;
  },
) {
  const state = await buyerStateOf(tx, input.orgId, input.eventId, input.relationshipId);
  if (state.frameId) return;
  await saveFrameIn(tx, {
    state,
    frame: input.frame,
    userId: input.userId,
    relationshipId: input.relationshipId,
  });
}

async function inviteOf(tx: TenantTransaction, relationshipId: string, inviteId: string) {
  if (!uuidPattern.test(inviteId)) throw notFound();
  const [row] = (
    await tx.execute<{ id: string; event_ref: string }>(sql`
      select id, event_ref from sourcing_invite
      where id = ${inviteId} and relationship_id = ${relationshipId} and state = 'gesendet'`)
  ).rows;
  if (!row) throw notFound();
  return row;
}

async function settingOf(tx: TenantTransaction, inviteId: string): Promise<SupplierNegotiation> {
  const [row] = (
    await tx.execute<{
      allowed: boolean;
      floor_percent: string | number | null;
      min_volume_cents: string | number | null;
      note: string | null;
    }>(sql`
      select allowed, floor_percent, min_volume_cents, note from supplier_negotiation_setting
      where invite_id = ${inviteId} order by updated_at desc limit 1`)
  ).rows;
  return {
    allowed: row?.allowed ?? false,
    floorPercent:
      row?.floor_percent === null || row === undefined ? null : Number(row.floor_percent),
    minVolumeCents:
      row?.min_volume_cents === null || row === undefined ? null : Number(row.min_volume_cents),
    note: row?.note ?? null,
  };
}

/** Anfrage beim Lieferanten: nur die eigene, mit eigenen Angeboten und Runden (T8-07) */
async function inquiryIn(
  tx: TenantTransaction,
  relationshipId: string,
  inviteId: string,
  customer: string,
): Promise<SupplierInquiry> {
  if (!uuidPattern.test(inviteId)) throw notFound();
  const [invite] = (
    await tx.execute<{
      id: string;
      title: string;
      body: unknown;
      sent_at: Date | string | null;
      due_on: string | null;
      outcome: 'zuschlag' | 'absage' | null;
      outcome_text: string | null;
    }>(sql`
      select id, title, body, sent_at, due_on::text as due_on, outcome, outcome_text
      from sourcing_invite
      where id = ${inviteId} and relationship_id = ${relationshipId} and state = 'gesendet'`)
  ).rows;
  if (!invite) throw notFound();
  const request = z
    .object({
      text: z.string(),
      family: z.string(),
      unit: z.string(),
      startsOn: z.iso.date(),
      period: z.string().nullable(),
      mandatory: z.array(z.string()),
    })
    .parse(invite.body);
  const offers = (
    await tx.execute<{
      version: number;
      received_on: string;
      body: unknown;
      confirmed_at: Date | string | null;
      created_at: Date | string;
    }>(sql`
      select version, received_on::text as received_on, body, confirmed_at, created_at
      from sourcing_offer where invite_id = ${invite.id} order by version`)
  ).rows;
  const rows = await roundsOf(tx, invite.id);
  const setting = await settingOf(tx, invite.id);
  const lastSupplier = rows
    .filter((row) => row.side === 'supplier' && row.state === 'gesendet')
    .at(-1);
  const lastBuyer = rows.filter((row) => row.side === 'buyer').at(-1);
  const proposal = lastSupplier ? proposalOf(lastSupplier.proposal) : null;
  const today = proposal?.todayCents ?? proposalOf(lastBuyer?.proposal).todayCents ?? 0;
  const program = proposalOf(lastBuyer?.proposal).programDetail ?? null;
  const latestOffer = offers.at(-1);
  // Bestätigen geht, solange das neueste Angebot älter ist als die letzte Runde des Lieferanten
  const confirmedAfter =
    latestOffer?.confirmed_at &&
    lastSupplier?.sent_at &&
    new Date(latestOffer.confirmed_at) >= new Date(lastSupplier.sent_at);
  return supplierInquirySchema.parse({
    inviteId: invite.id,
    title: invite.title,
    customer,
    sentAt: iso(invite.sent_at),
    dueOn: invite.due_on,
    request,
    offers: offers.map((offer) => {
      const body = offerBodySchema.safeParse(offer.body).data;
      return {
        version: offer.version,
        receivedOn: offer.received_on,
        priceCents: body?.lines[0]?.priceCents ?? 0,
        capacityCents: body?.capacityCents ?? 0,
        conditions: body?.conditions ?? [],
        confirmed: offer.confirmed_at !== null,
      };
    }),
    rounds: rows.map(roundView),
    setting,
    proposal:
      proposal && today > 0
        ? {
            percent: proposal.percent,
            priceCents: Math.round(today * (1 + proposal.percent / 100)),
            volumeCents: proposal.volumeCents,
            program:
              proposal.program && program ? `${program.name} mit Ziel ${program.goal}` : null,
            aboveFloor: setting.floorPercent === null || proposal.percent >= setting.floorPercent,
          }
        : null,
    canConfirm: Boolean(proposal && today > 0 && !confirmedAfter && !invite.outcome),
    outcome:
      invite.outcome && invite.outcome_text
        ? { kind: invite.outcome, text: invite.outcome_text }
        : null,
  });
}
