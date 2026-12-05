import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { currentTime, schema, sql, type TenantTransaction } from '@reziproq/db';
import {
  type AutonomyOffer,
  type AutonomyResult,
  autonomyCheck,
  autonomyDeferDays,
  autonomyOfferSchema,
  type DueItem,
  displayNameOf,
  type GoldsetResult,
  levelRank,
  liveWorkers,
  orgWorkerState,
  resolveLevel,
  runRoutineRepliesGoldset,
  selectableLevels,
  type WorkerLevel,
  workerByKey,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import { readAiSettings } from '../ai-gateway/ai-settings.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { berlinDate } from '../today/berlin.js';
import { consumeConfirmToken } from './binding-guard.js';

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });

/** Werkzeug für das Annehmen eines Angebots: nur ein Mensch, mit Token (AU-01 Werkzeuge) */
export const autonomyAcceptTool = 'autonomy.accept';
/** So lange nennt Heute den Grund eines Rücksetzens */
const resetNoticeDays = 3;
/** Acht Wochen wie die Übernahmequote in Mein Agent (MA-01) */
const windowDays = 56;
const day = 86_400_000;

/**
 * Goldset je Aufgabe (E-K5-26): Testfälle im Code, geprüft gegen den laufenden Code. Aufgaben ohne
 * Eintrag haben kein Goldset und bekommen kein Angebot (T5-AU1).
 */
const goldsets: Record<string, () => GoldsetResult> = {
  routine_replies: runRoutineRepliesGoldset,
};

type OfferRow = {
  id: string;
  agent_key: string;
  from_level: WorkerLevel;
  to_level: WorkerLevel;
  total_n: number;
  accepted_n: number;
  breakdown: { kind: string; decided: number; unchanged: number }[];
  goldset_passed: number;
  goldset_total: number;
  goldset_at: Date | string;
  since: string;
  offered_at: Date | string;
  decision: 'offen' | 'angenommen' | 'nicht_jetzt';
  decided_at: Date | string | null;
  defer_until: Date | string | null;
  reset_at: Date | string | null;
};

const iso = (value: Date | string) => new Date(value).toISOString();

/**
 * AU-01 KN-14 (K5-f.1, E-K5-25): Reziproq zählt je Person und Aufgabe die unverändert übernommenen
 * Entwürfe und bietet eine höhere Stufe nur an, wenn mindestens 40 Fälle, 95 % unverändert und das
 * Goldset bestanden sind. Annehmen tut ein Mensch mit Token; „Nicht jetzt“ verschiebt um 30 Tage.
 * Angebote sieht nur die Person selbst (Policy autonomy_offer_own).
 */
@Injectable()
export class AutonomyService {
  constructor(@Inject(TenantDatabase) private readonly tenant: TenantDatabase) {}

  private buyerSession(auth: AuthContext) {
    const organization = auth.organization;
    // Beim Lieferanten hat heute keine Aufgabe eine höhere wirksame Stufe (LA-01)
    if (!organization?.buyer || auth.supportOrganization) return null;
    return { userId: auth.userId, organizationId: organization.id };
  }

  /** Neue Angebote der Person rechnen und anlegen: im Lauf um 06:00 und beim Laden von Heute */
  async refresh(auth: AuthContext): Promise<void> {
    const session = this.buyerSession(auth);
    if (!session) return;
    await this.tenant.run(session, (tx) =>
      this.evaluate(tx, session.organizationId, session.userId, currentTime()),
    );
  }

  private async evaluate(tx: TenantTransaction, orgId: string, userId: string, now: Date) {
    const settings = await readAiSettings(tx, orgId);
    const chosen = new Map(
      (
        await tx.execute<{ agent_key: string; level: WorkerLevel }>(sql`
          select agent_key, level from worker_setting
          where org_id = ${orgId} and user_id = ${userId}`)
      ).rows.map((row) => [row.agent_key, row.level] as const),
    );
    const offers = (
      await tx.execute<OfferRow>(sql`
        select * from autonomy_offer where org_id = ${orgId} and user_id = ${userId}`)
    ).rows;
    for (const worker of liveWorkers) {
      const kinds = worker.draftKinds ?? [];
      const goldsetOf = goldsets[worker.key];
      if (kinds.length === 0 || !goldsetOf) continue;
      const own = offers.filter((offer) => offer.agent_key === worker.key);
      if (own.some((offer) => offer.decision === 'offen')) continue;
      if (
        own.some(
          (offer) =>
            offer.decision === 'nicht_jetzt' &&
            offer.defer_until !== null &&
            new Date(offer.defer_until) > now,
        )
      ) {
        continue;
      }
      const state = orgWorkerState(settings.workers, worker);
      const current = resolveLevel(worker, {
        personal: chosen.get(worker.key) ?? null,
        enabled: state.enabled,
        orgCap: state.cap,
      });
      if (!current) continue;
      // Ein Rücksetzen lässt die Zählung neu beginnen (AU-01 Regel 5)
      const resets = own.flatMap((offer) => (offer.reset_at ? [new Date(offer.reset_at)] : []));
      const since = new Date(
        Math.max(now.getTime() - windowDays * day, ...resets.map((at) => at.getTime())),
      );
      const breakdown = (
        await tx.execute<{ kind: string; decided: number; unchanged: number }>(sql`
          select kind, count(*)::int as decided,
            count(*) filter (where status = 'accepted' and not edited)::int as unchanged
          from ai_draft
          where org_id = ${orgId} and decided_by = ${userId}
            and status in ('accepted', 'discarded') and decided_at >= ${since.toISOString()}::timestamptz
            and kind in ${kinds}
          group by kind order by kind`)
      ).rows
        .map((row) => ({
          kind: row.kind,
          decided: Number(row.decided),
          unchanged: Number(row.unchanged),
        }))
        // In der Reihenfolge der Aufgabe: Empfang vor Termin (Vorlage K5-Autonomie)
        .sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind));
      const decided = breakdown.reduce((total, row) => total + row.decided, 0);
      const unchanged = breakdown.reduce((total, row) => total + row.unchanged, 0);
      const goldset = goldsetOf();
      const check = autonomyCheck({
        worker,
        current,
        orgCap: state.cap,
        decided,
        unchanged,
        goldset,
      });
      if (!check.ok) continue;
      await tx
        .insert(schema.autonomyOffer)
        .values({
          orgId,
          userId,
          agentKey: worker.key,
          fromLevel: current,
          toLevel: check.toLevel,
          totalN: decided,
          acceptedN: unchanged,
          breakdown,
          goldsetPassed: goldset.passed,
          goldsetTotal: goldset.total,
          goldsetAt: now,
          since: berlinDate(since),
          offeredAt: now,
        })
        // Rechnet eine zweite Abfrage zugleich, legt sie kein zweites offenes Angebot an
        .onConflictDoNothing();
    }
  }

  /**
   * „Mehr Spielraum für …?“ als Fokus-Thema in Heute, bis die Person entschieden hat; drei Tage nach
   * einem Rücksetzen dazu der Grund (AU-01 Regel 5)
   */
  async dueItems(auth: AuthContext): Promise<DueItem[]> {
    const session = this.buyerSession(auth);
    if (!session) return [];
    await this.refresh(auth);
    const since = new Date(currentTime().getTime() - resetNoticeDays * day);
    const resets = await this.tenant.run(
      session,
      async (tx) =>
        (
          await tx.execute<OfferRow & { reset_reason: 'zurueckgenommen' | 'korrigiert' }>(sql`
            select * from autonomy_offer
            where org_id = ${session.organizationId} and user_id = ${session.userId}
              and reset_at >= ${since.toISOString()}::timestamptz
            order by reset_at, id`)
        ).rows.map(
          (row): DueItem => ({
            id: row.id,
            kind: 'autonomy_reset',
            supplier: '',
            detail: row.agent_key,
            dueDate: berlinDate(new Date(row.reset_at ?? row.offered_at)),
            href: '/mein-agent',
            autonomy: {
              unchanged: 0,
              decided: 0,
              level: row.from_level,
              reason: row.reset_reason,
            },
          }),
        ),
      { readOnly: true },
    );
    const offers = await this.tenant.run(
      session,
      async (tx) =>
        (
          await tx.execute<OfferRow>(sql`
            select * from autonomy_offer
            where org_id = ${session.organizationId} and user_id = ${session.userId}
              and decision = 'offen'
            order by offered_at, id`)
        ).rows.map((row) => ({
          id: row.id,
          kind: 'autonomy_offer' as const,
          supplier: '',
          detail: row.agent_key,
          dueDate: berlinDate(new Date(row.offered_at)),
          href: `/mappe/autonomie/${row.id}`,
          autonomy: { unchanged: Number(row.accepted_n), decided: Number(row.total_n) },
        })),
      { readOnly: true },
    );
    return [...offers, ...resets];
  }

  /** Mappe des Angebots (Vorlage K5-Autonomie) */
  async view(auth: AuthContext, id: string): Promise<AutonomyOffer> {
    const session = this.buyerSession(auth);
    if (!session) throw notFound();
    return this.tenant.run(
      session,
      async (tx) => {
        const offer = await this.offer(tx, session, id);
        const worker = workerByKey(offer.agent_key);
        if (!worker) throw notFound();
        const settings = await readAiSettings(tx, session.organizationId);
        const [organization] = (
          await tx.execute<{ name: string }>(sql`
            select name from organization where id = ${session.organizationId}`)
        ).rows;
        // Mandate der eigenen Beziehungen: „wie in Mein Agent“ folgt der Stufe, eine eigene
        // Obergrenze bleibt (T5-AU2)
        const mandates = (
          await tx.execute<{ relationship_id: string; supplier: string; cap: WorkerLevel | null }>(
            sql`
            select distinct on (m.relationship_id) m.relationship_id, o.name as supplier,
              m.autonomy_caps ->> ${offer.agent_key} as cap
            from mandate m
            join relationship r on r.id = m.relationship_id
            join organization o on o.id = r.supplier_org_id
            where m.status = 'confirmed' and r.buyer_org_id = ${session.organizationId}
              and exists (select 1 from relationship_member rm
                where rm.relationship_id = r.id and rm.user_id = ${session.userId})
            order by m.relationship_id, m.version desc`,
          )
        ).rows
          .map((row) => ({
            relationshipId: row.relationship_id,
            supplier: displayNameOf(row.supplier).name,
            cap: row.cap,
          }))
          .sort((a, b) => a.supplier.localeCompare(b.supplier, 'de'));
        return autonomyOfferSchema.parse({
          id: offer.id,
          agentKey: offer.agent_key,
          fromLevel: offer.from_level,
          toLevel: offer.to_level,
          decided: Number(offer.total_n),
          unchanged: Number(offer.accepted_n),
          since: offer.since,
          breakdown: offer.breakdown,
          goldset: {
            total: Number(offer.goldset_total),
            passed: Number(offer.goldset_passed),
            at: iso(offer.goldset_at),
          },
          offeredAt: iso(offer.offered_at),
          decision: offer.decision,
          decidedAt: offer.decided_at ? iso(offer.decided_at) : null,
          deferUntil: offer.defer_until ? iso(offer.defer_until) : null,
          organization: displayNameOf(organization?.name ?? '').name,
          mandates,
          orgCap: orgWorkerState(settings.workers, worker).cap,
          canDecide: offer.decision === 'offen' && can(auth, 'mein_agent.einstellen'),
        });
      },
      { readOnly: true },
    );
  }

  private async offer(
    tx: TenantTransaction,
    session: { userId: string; organizationId: string },
    id: string,
  ): Promise<OfferRow> {
    const [row] = (
      await tx.execute<OfferRow>(sql`
        select * from autonomy_offer
        where id = ${id} and org_id = ${session.organizationId} and user_id = ${session.userId}`)
    ).rows;
    if (!row) throw notFound();
    return row;
  }

  /** Token für „Annehmen“; das Annehmen bindet nur die Person selbst, aber nie ohne sie */
  async token(auth: AuthContext, id: string): Promise<{ confirm: string }> {
    const session = this.buyerSession(auth);
    if (!session) throw notFound();
    if (!can(auth, 'mein_agent.einstellen')) throw forbidden();
    return this.tenant.run(session, async (tx) => {
      const offer = await this.offer(tx, session, id);
      if (offer.decision !== 'offen')
        throw new ConflictException({ statusCode: 409, code: 'entschieden' });
      return {
        confirm: await issueConfirmToken(tx, {
          orgId: session.organizationId,
          userId: session.userId,
          purpose: autonomyAcceptTool,
          objectType: 'autonomy_offer',
          objectId: id,
        }),
      };
    });
  }

  /**
   * Annehmen (AU-01 Regel 4): setzt die eigene Stufe der Aufgabe auf die angebotene, höchstens bis
   * zur Obergrenze der Organisation (T5-AU2); Mandate mit eigener Obergrenze bleiben, wie sie sind.
   */
  async accept(auth: AuthContext, id: string, token: string): Promise<AutonomyResult> {
    const session = this.buyerSession(auth);
    if (!session) throw notFound();
    if (!can(auth, 'mein_agent.einstellen')) throw forbidden();
    return this.tenant.run(session, async (tx) => {
      const offer = await this.offer(tx, session, id);
      if (offer.decision !== 'offen')
        throw new ConflictException({ statusCode: 409, code: 'entschieden' });
      if (!(await consumeConfirmToken(tx, token, autonomyAcceptTool, 'autonomy_offer', id))) {
        throw new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
      }
      const worker = workerByKey(offer.agent_key);
      if (!worker) throw notFound();
      const settings = await readAiSettings(tx, session.organizationId);
      const cap = orgWorkerState(settings.workers, worker).cap;
      const level =
        selectableLevels(worker, cap)
          .filter((entry) => levelRank(entry) <= levelRank(offer.to_level))
          .at(-1) ?? null;
      if (!level || levelRank(level) <= levelRank(offer.from_level)) {
        throw new ConflictException({ statusCode: 409, code: 'obergrenze' });
      }
      const now = currentTime();
      await tx
        .insert(schema.workerSetting)
        .values({
          orgId: session.organizationId,
          userId: session.userId,
          agentKey: offer.agent_key,
          level,
        })
        .onConflictDoUpdate({
          target: [
            schema.workerSetting.orgId,
            schema.workerSetting.userId,
            schema.workerSetting.agentKey,
          ],
          set: { level, updatedAt: now },
        });
      await tx.execute(sql`
        update autonomy_offer set decision = 'angenommen', decided_at = ${now.toISOString()}::timestamptz
        where id = ${id}`);
      return { decision: 'angenommen', level };
    });
  }

  /** „Nicht jetzt“: frühestens in 30 Tagen ein neues Angebot (AU-01 Regel 4) */
  async later(auth: AuthContext, id: string): Promise<AutonomyResult> {
    const session = this.buyerSession(auth);
    if (!session) throw notFound();
    return this.tenant.run(session, async (tx) => {
      const offer = await this.offer(tx, session, id);
      if (offer.decision !== 'offen')
        throw new ConflictException({ statusCode: 409, code: 'entschieden' });
      const now = currentTime();
      const until = new Date(now.getTime() + autonomyDeferDays * day);
      await tx.execute(sql`
        update autonomy_offer set decision = 'nicht_jetzt',
          decided_at = ${now.toISOString()}::timestamptz,
          defer_until = ${until.toISOString()}::timestamptz
        where id = ${id}`);
      return { decision: 'nicht_jetzt', level: null };
    });
  }
}
