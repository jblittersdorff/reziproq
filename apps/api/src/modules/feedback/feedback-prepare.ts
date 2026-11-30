import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { currentTime, schema, sql, type TenantTransaction } from '@reziproq/db';
import {
  type FeedbackWaveDraftContent,
  type FeedbackWaveParticipant,
  feedbackWaveAnswerDays,
  feedbackWaveDraftContentSchema,
  feedbackWaveDueBeforeDays,
  feedbackWaveEarliestDays,
  feedbackWaveLatestDays,
  feedbackWaveName,
  feedbackWavePauseMonths,
  type SurveyFunction,
  type SurveyKind,
  type SurveyQuestion,
  surveyFunctions,
} from '@reziproq/shared';
import { AccountStore, ActionDueStore, TenantDatabase } from '../../common/database.module.js';
import { inOrgClock } from '../../common/org-clock.js';
import { workerEnabled } from '../agents/worker-levels.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { workerLevelForRelationship } from '../mandates/mandates.service.js';
import { berlinDate } from '../today/berlin.js';
import { workerVersion } from '../today/erledigt.js';
import { SurveyService } from './survey.service.js';
import { type WaveScope, WavesService } from './waves.service.js';

// AK-01, MA-01 (K2-f.2, E-K2-39, T2-I28): Aufgabe „Feedback“, Stufe Vorbereiten. Täglich um 06:00
// (in der Demo bei „Neuer Tag“) sucht Reziproq je Beziehung den nächsten QBR bzw. JBP, der 3 bis
// 6 Wochen entfernt ist: vor einem QBR ein Puls, vor dem JBP das Jahres-Feedback. Läuft keine Welle,
// liegt keine bereit und ist die letzte dieser Art beim Termin älter als 5 Monate, legt Reziproq
// beim SRO einen Entwurf in Kurz prüfen an: Art, Fragen, Personen beider Seiten, Frist eine Woche vor
// dem Termin. Der Code rechnet alles aus den Daten (G-6); ein Modell formuliert nichts. Übernehmen
// legt die Welle bereit, die Einladungen gehen erst mit „Freigeben“ hinaus (E-K2-35, E-K2-40).

export const feedbackWorkerKey = 'feedback';
const systemUser = 'system:feedback';

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });

interface Occasion {
  meetingId: string;
  title: string;
  startsAt: string;
  type: 'quarterly_review' | 'jbp';
}

interface Candidate {
  relationshipId: string;
  supplier: string;
  occasion: Occasion;
}

const kindOf = (type: Occasion['type']): SurveyKind => (type === 'jbp' ? 'annual' : 'pulse');

/** Tage zu einem Datum JJJJ-MM-TT */
export const addDays = (date: string, days: number) => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};

/** Das spätere von zwei Daten JJJJ-MM-TT */
export const laterDate = (a: string, b: string) => (a > b ? a : b);

/** Monate zurück von einem Datum JJJJ-MM-TT */
const monthsBefore = (date: string, months: number) => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() - months);
  return value.toISOString().slice(0, 10);
};

const isFunction = (value: string | null | undefined): value is SurveyFunction =>
  !!value && (surveyFunctions as readonly string[]).includes(value);

/** Tag und Monat für Aussagen, z. B. „07.04.“ */
const dayMonth = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}.`;

/**
 * Läuft eine Welle, liegt eine bereit oder ist die letzte dieser Art jünger als 5 Monate (gemessen am
 * Termin, E-K2-39)? Dann entsteht nichts. Ein Termin bekommt höchstens einen Entwurf, auch nach
 * Verwerfen nicht noch einen.
 */
export async function feedbackBlocked(
  tx: TenantTransaction,
  input: {
    orgId: string;
    relationshipId: string;
    kind: SurveyKind;
    /** Bezugstag der Pause: der Termin, ohne Termin heute */
    reference: string;
    meetingId?: string;
  },
): Promise<'running' | 'prepared' | 'recent' | 'proposed' | null> {
  const today = berlinDate(currentTime());
  const [row] = (
    await tx.execute<{ running: boolean; prepared: boolean; recent: boolean; proposed: boolean }>(
      sql`
      select
        exists (
          select 1 from survey_wave w
          where w.relationship_id = ${input.relationshipId} and w.revealed_at is null
            and w.due_date >= ${today}::date
            and not (w.buyer_closed_at is not null and w.supplier_closed_at is not null)
        ) as running,
        exists (
          select 1 from ai_draft d
          where d.org_id = ${input.orgId} and d.relationship_id = ${input.relationshipId}
            and d.kind = 'feedback_wave'
            and (d.status = 'draft' or (d.status = 'accepted' and d.object_type <> 'survey_wave'))
        ) as prepared,
        exists (
          select 1 from survey_wave w
          where w.relationship_id = ${input.relationshipId} and w.kind = ${input.kind}
            and (w.created_at at time zone 'Europe/Berlin')::date
              > ${monthsBefore(input.reference, feedbackWavePauseMonths)}::date
        ) as recent,
        exists (
          select 1 from ai_draft d
          where d.org_id = ${input.orgId} and d.kind = 'feedback_wave'
            and d.object_type = 'meeting' and d.object_id = ${input.meetingId ?? null}::uuid
        ) as proposed`,
    )
  ).rows;
  if (row?.running) return 'running';
  if (row?.prepared) return 'prepared';
  if (row?.proposed) return 'proposed';
  if (row?.recent) return 'recent';
  return null;
}

/** Nächster QBR bzw. JBP einer Beziehung in einem Fenster von Tagen ab heute (Berlin) */
export async function nextOccasion(
  tx: TenantTransaction,
  relationshipId: string,
  window: { fromDays: number; toDays: number },
): Promise<Occasion | null> {
  const today = berlinDate(currentTime());
  const [row] = (
    await tx.execute<{
      id: string;
      title: string;
      starts_at: Date | string;
      type: Occasion['type'];
    }>(
      sql`
      select m.id, m.title, m.starts_at, m.type from meeting m
      where m.relationship_id = ${relationshipId} and m.type in ('quarterly_review', 'jbp')
        and m.status = 'planned'
        and (m.starts_at at time zone 'Europe/Berlin')::date
          between ${addDays(today, window.fromDays)}::date and ${addDays(today, window.toDays)}::date
      order by m.starts_at, m.id limit 1`,
    )
  ).rows;
  return row
    ? {
        meetingId: row.id,
        title: row.title,
        startsAt: new Date(row.starts_at).toISOString(),
        type: row.type,
      }
    : null;
}

@Injectable()
export class FeedbackPrepareService {
  private readonly logger = new Logger(FeedbackPrepareService.name);

  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(ActionDueStore) private readonly store: ActionDueStore,
    @Inject(AccountStore) private readonly accounts: AccountStore,
    @Inject(SurveyService) private readonly surveys: SurveyService,
    @Inject(WavesService) private readonly waves: WavesService,
  ) {}

  /** Ein Durchlauf über die Käufer ohne Demo-Mandanten; für Regie und Tests mit Organisationen */
  async runDaily(organizationIds?: string[]): Promise<number> {
    const organizations = organizationIds ?? (await this.store.hintOrganizations());
    let drafts = 0;
    for (const orgId of organizations) {
      try {
        drafts += await inOrgClock(this.accounts, orgId, () => this.processOrganization(orgId));
      } catch (error) {
        this.logger.warn(
          `Feedback vorbereiten ${orgId}: ${error instanceof Error ? error.message : 'Fehler'}`,
        );
      }
    }
    return drafts;
  }

  async processOrganization(orgId: string): Promise<number> {
    const found = await this.tenant.run(
      { userId: systemUser, organizationId: orgId },
      async (tx) => {
        if (!(await workerEnabled(tx, orgId, feedbackWorkerKey))) return [];
        const relationships = (
          await tx.execute<{ id: string; supplier: string }>(sql`
            select r.id, coalesce(rs.display_name, o.name) as supplier
            from relationship r
            join organization o on o.id = r.supplier_org_id
            left join relationship_side rs on rs.relationship_id = r.id and rs.org_id = ${orgId}
            where r.buyer_org_id = ${orgId} and r.status = 'active'
            order by r.id`)
        ).rows;
        const candidates: (Candidate & { sros: string[] })[] = [];
        for (const relationship of relationships) {
          const occasion = await nextOccasion(tx, relationship.id, {
            fromDays: feedbackWaveLatestDays,
            toDays: feedbackWaveEarliestDays,
          });
          if (!occasion) continue;
          const blocked = await feedbackBlocked(tx, {
            orgId,
            relationshipId: relationship.id,
            kind: kindOf(occasion.type),
            reference: berlinDate(new Date(occasion.startsAt)),
            meetingId: occasion.meetingId,
          });
          if (blocked) continue;
          const sros = (
            await tx.execute<{ user_id: string }>(sql`
              select m.user_id from relationship_member m
              where m.relationship_id = ${relationship.id} and m.org_id = ${orgId}
                and m.team_role = 'sro' and m.user_id is not null
              order by m.user_id`)
          ).rows.map((row) => row.user_id);
          if (sros.length === 0) continue;
          candidates.push({
            relationshipId: relationship.id,
            supplier: relationship.supplier,
            occasion,
            sros,
          });
        }
        return candidates;
      },
      { readOnly: true },
    );
    let created = 0;
    for (const candidate of found) {
      for (const sro of candidate.sros) {
        try {
          const draft = await this.tenant.run(
            { userId: sro, organizationId: orgId },
            async (tx) => {
              // E-K2-54: das Mandat der Beziehung senkt die Stufe aus Mein Agent
              const level = await workerLevelForRelationship(
                tx,
                { orgId, userId: sro },
                feedbackWorkerKey,
                candidate.relationshipId,
              );
              if (level !== 'prepare') return null;
              return this.createDraft(tx, { orgId, userId: sro, trigger: 'schedule' }, candidate);
            },
          );
          if (draft) created += 1;
        } catch (error) {
          this.logger.warn(
            `Feedback vorbereiten ${candidate.relationshipId}: ${error instanceof Error ? error.message : 'Fehler'}`,
          );
        }
      }
    }
    return created;
  }

  /**
   * „Welle vorbereiten“ auf der Feedback-Seite (E-K2-41): SRO oder Admin. Reziproq wählt die Art
   * nach dem nächsten QBR bzw. JBP in 6 Wochen (sonst Puls) und legt den Entwurf sofort an. Liegt
   * schon einer bereit oder in Kurz prüfen, gibt es diesen zurück.
   */
  prepare(auth: AuthContext, relationshipId: string, kind?: SurveyKind) {
    return this.waves.buyer(auth, relationshipId, async (scope) => {
      if (!this.waves.canLead(scope)) throw forbidden();
      const { tx, orgId } = scope;
      if (!(await workerEnabled(tx, orgId, feedbackWorkerKey))) throw forbidden();
      const [existing] = (
        await tx.execute<{ id: string }>(sql`
          select d.id from ai_draft d
          where d.org_id = ${orgId} and d.relationship_id = ${relationshipId}
            and d.kind = 'feedback_wave'
            and (d.status = 'draft' or (d.status = 'accepted' and d.object_type <> 'survey_wave'))
            and (d.status = 'accepted' or d.created_by = ${scope.auth.userId})
          order by d.created_at desc limit 1`)
      ).rows;
      if (existing) return { draftId: existing.id };
      const occasion = await nextOccasion(tx, relationshipId, {
        fromDays: 0,
        toDays: feedbackWaveEarliestDays,
      });
      const chosen = kind ?? (occasion ? kindOf(occasion.type) : 'pulse');
      const blocked = await feedbackBlocked(tx, {
        orgId,
        relationshipId,
        kind: chosen,
        reference: berlinDate(currentTime()),
      });
      if (blocked === 'running') {
        throw new ConflictException({ statusCode: 409, code: 'welle_offen' });
      }
      const fitting = occasion && kindOf(occasion.type) === chosen ? occasion : null;
      const draftId = await this.createDraft(
        tx,
        { orgId, userId: scope.auth.userId, trigger: 'manual' },
        { relationshipId, supplier: scope.names.supplier, occasion: fitting, kind: chosen },
      );
      return { draftId };
    });
  }

  /** Inhalt, Lauf, Entwurf mit Aussagen und Quellen (KI-03) */
  private async createDraft(
    tx: TenantTransaction,
    who: { orgId: string; userId: string; trigger: 'schedule' | 'manual' },
    input: {
      relationshipId: string;
      supplier: string;
      occasion: Occasion | null;
      kind?: SurveyKind;
    },
  ): Promise<string> {
    const { orgId, userId } = who;
    const { content, templateId } = await this.contentOf(tx, orgId, input);
    const now = currentTime();
    const versionId = await workerVersion(tx, orgId, feedbackWorkerKey);
    const [run] = await tx
      .insert(schema.agentRun)
      .values({
        orgId,
        agentVersionId: versionId,
        actingUserId: userId,
        startedBy: who.trigger === 'schedule' ? `system:${feedbackWorkerKey}` : userId,
        trigger: who.trigger,
        contextRelationshipId: input.relationshipId,
        contextType: 'relationship',
        contextId: input.relationshipId,
        status: 'done',
        startedAt: now,
        finishedAt: now,
      })
      .returning({ id: schema.agentRun.id });
    if (!run) throw new Error('Lauf nicht angelegt');
    const claims = claimsOf(content, input.supplier, {
      relationshipId: input.relationshipId,
      templateId,
    });
    const buyers = content.participants.filter((entry) => entry.side === 'buyer').length;
    const suppliers = content.participants.length - buyers;
    const [draft] = await tx
      .insert(schema.aiDraft)
      .values({
        orgId,
        relationshipId: input.relationshipId,
        kind: 'feedback_wave',
        objectType: input.occasion ? 'meeting' : 'relationship',
        objectId: input.occasion?.meetingId ?? input.relationshipId,
        subject: `${content.name} vorbereitet: Frist ${dayMonth(content.dueDate)}, ${buyers} und ${suppliers} Personen`,
        content: JSON.stringify(content),
        claims: claims.map(({ key, text }) => ({ key, text })),
        model: feedbackWorkerKey,
        runId: run.id,
        createdBy: userId,
        createdAt: now,
        reviewSeconds: 45,
      })
      .returning({ id: schema.aiDraft.id });
    if (!draft) throw new Error('Entwurf nicht angelegt');
    await tx.insert(schema.aiSource).values(
      claims.map((claim) => ({
        orgId,
        draftId: draft.id,
        claimKey: claim.key,
        objectType: claim.source.type,
        objectId: claim.source.id,
        targetType: claim.source.type,
        targetId: claim.source.id,
        kind: 'own_data' as const,
        title: claim.source.title,
      })),
    );
    return draft.id;
  }

  /** Art, Frist, Fragen der aktuellen Version und Personen beider Seiten */
  private async contentOf(
    tx: TenantTransaction,
    orgId: string,
    input: { relationshipId: string; occasion: Occasion | null; kind?: SurveyKind },
  ): Promise<{ content: FeedbackWaveDraftContent; templateId: string }> {
    const today = berlinDate(currentTime());
    const kind = input.kind ?? (input.occasion ? kindOf(input.occasion.type) : 'pulse');
    const meetingDay = input.occasion ? berlinDate(new Date(input.occasion.startsAt)) : null;
    // Frist eine Woche vor dem Termin; ohne Termin oder bei knapper Zeit zwei Wochen ab heute
    const dueByMeeting = meetingDay ? addDays(meetingDay, -feedbackWaveDueBeforeDays) : null;
    const dueDate =
      dueByMeeting && dueByMeeting >= addDays(today, feedbackWaveAnswerDays)
        ? dueByMeeting
        : addDays(today, feedbackWaveAnswerDays);
    const sendBy = addDays(dueDate, -feedbackWaveAnswerDays);
    const template = (await this.surveys.ensureTemplates(tx, orgId))[kind];
    const questions = (template.questions as SurveyQuestion[])
      .filter((question) => question.active)
      .map((question) => ({
        key: question.key,
        dimension: question.dimension,
        textDe: question.textDe,
        textEn: question.textEn,
      }));
    const previousRows = (
      await tx.execute<{ id: string; created_at: Date | string; kind: SurveyKind }>(sql`
        select w.id, w.created_at, w.kind from survey_wave w
        where w.relationship_id = ${input.relationshipId}
        order by (w.kind = ${kind}) desc, w.created_at desc limit 1`)
    ).rows;
    const previous = previousRows[0] ?? null;
    const participants = previous
      ? await this.fromWave(tx, orgId, previous.id)
      : await this.fromTeam(tx, orgId, input.relationshipId);
    const ofKind = previous && previous.kind === kind ? previous : null;
    const content = feedbackWaveDraftContentSchema.parse({
      kind,
      name: feedbackWaveName(kind, today),
      dueDate,
      sendBy: laterDate(sendBy, today),
      occasion: input.occasion,
      templateVersion: template.version,
      questions,
      participants,
      previous: ofKind
        ? { id: ofKind.id, createdAt: new Date(ofKind.created_at).toISOString() }
        : null,
    });
    return { content, templateId: template.id };
  }

  /** Eingeladene der letzten Welle (eigene Einladungen), Funktion wie damals */
  private async fromWave(
    tx: TenantTransaction,
    orgId: string,
    waveId: string,
  ): Promise<FeedbackWaveParticipant[]> {
    const rows = (
      await tx.execute<{
        side: 'buyer' | 'supplier';
        email: string;
        name: string | null;
        function: string;
      }>(sql`
        select p.side, lower(p.email) as email, p.name, p.function from survey_participant p
        where p.wave_id = ${waveId} and p.owner_org_id = ${orgId}
        order by p.side, p.invited_at, p.id`)
    ).rows;
    const seen = new Set<string>();
    return rows.flatMap((row) => {
      if (seen.has(row.email)) return [];
      seen.add(row.email);
      return [
        {
          side: row.side,
          email: row.email,
          name: row.name,
          function: isFunction(row.function) ? row.function : 'other',
          source: 'previous' as const,
        },
      ];
    });
  }

  /** Ohne frühere Welle: Team der Beziehung und Kontakte des Lieferanten (wie PUL-02a) */
  private async fromTeam(
    tx: TenantTransaction,
    orgId: string,
    relationshipId: string,
  ): Promise<FeedbackWaveParticipant[]> {
    const team = (
      await tx.execute<{ email: string | null; name: string; function: string | null }>(sql`
        select lower(u.email) as email, u.name, u.default_function as function
        from relationship_member m join app_user u on u.id = m.user_id
        where m.relationship_id = ${relationshipId} and m.org_id = ${orgId}
        order by u.name, u.id`)
    ).rows;
    const contacts = (
      await tx.execute<{ email: string; name: string; function: string | null }>(sql`
        select lower(c.email) as email, c.name, c.function from supplier_contact c
        where c.relationship_id = ${relationshipId}
        order by c.name, c.id`)
    ).rows;
    const seen = new Set<string>();
    const people: FeedbackWaveParticipant[] = [];
    for (const person of team) {
      if (!person.email || seen.has(person.email)) continue;
      seen.add(person.email);
      people.push({
        side: 'buyer',
        email: person.email,
        name: person.name,
        function: isFunction(person.function) ? person.function : 'other',
        source: 'team',
      });
    }
    for (const contact of contacts) {
      if (seen.has(contact.email)) continue;
      seen.add(contact.email);
      people.push({
        side: 'supplier',
        email: contact.email,
        name: contact.name,
        function: isFunction(contact.function) ? contact.function : 'other',
        source: 'contact',
      });
    }
    return people;
  }

  /** Bereitliegender Entwurf einer Welle laden (Übernommen, noch nicht freigegeben) */
  async readyDraft(tx: TenantTransaction, orgId: string, relationshipId: string, draftId: string) {
    const [row] = (
      await tx.execute<{ id: string; status: string; object_type: string; content: string }>(sql`
        select d.id, d.status, d.object_type, d.content from ai_draft d
        where d.id = ${draftId} and d.org_id = ${orgId} and d.relationship_id = ${relationshipId}
          and d.kind = 'feedback_wave'`)
    ).rows;
    if (!row || row.object_type === 'survey_wave' || row.status === 'discarded') return null;
    return {
      id: row.id,
      status: row.status as 'draft' | 'accepted',
      content: feedbackWaveDraftContentSchema.parse(JSON.parse(row.content)),
    };
  }

  /** Inhalt eines offenen oder bereitliegenden Entwurfs (SRO oder Admin), für den Ablauf */
  draftContent(auth: AuthContext, relationshipId: string, draftId: string) {
    return this.waves.buyer(auth, relationshipId, async (scope) => {
      if (!this.waves.canLead(scope)) throw forbidden();
      const draft = await this.readyDraft(scope.tx, scope.orgId, relationshipId, draftId);
      if (!draft) throw new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
      return draft.content;
    });
  }

  /** Scope für Freigeben am Objekt */
  scope<T>(auth: AuthContext, relationshipId: string, work: (scope: WaveScope) => Promise<T>) {
    return this.waves.buyer(auth, relationshipId, work);
  }
}

/** Aussagen des Entwurfs mit je einer Quelle; jede Zahl kommt aus den Daten (G-6) */
function claimsOf(
  content: FeedbackWaveDraftContent,
  supplier: string,
  refs: { relationshipId: string; templateId: string },
) {
  const buyers = content.participants.filter((entry) => entry.side === 'buyer').length;
  const suppliers = content.participants.length - buyers;
  const kindName = content.kind === 'annual' ? 'Jahres-Feedback' : 'Puls';
  const claims: {
    key: string;
    text: string;
    source: { type: string; id: string; title: string };
  }[] = [];
  const occasion = content.occasion;
  if (occasion) {
    claims.push({
      key: 'occasion',
      text: `${content.name} vor dem Termin „${occasion.title}“ am ${dayMonth(berlinDate(new Date(occasion.startsAt)))}`,
      source: { type: 'meeting', id: occasion.meetingId, title: occasion.title },
    });
  }
  claims.push({
    key: 'questions',
    text: `Frist ${dayMonth(content.dueDate)}, ${content.questions.length} Fragen aus eurem ${kindName} (Version ${content.templateVersion})`,
    source: { type: 'survey_template', id: refs.templateId, title: `Fragebogen ${kindName}` },
  });
  const fromPrevious = content.participants.some((entry) => entry.source === 'previous');
  claims.push({
    key: 'people',
    text: `${buyers} ${buyers === 1 ? 'Person' : 'Personen'} bei euch, ${suppliers} bei ${supplier}${fromPrevious ? ', wie in der letzten Welle' : ', aus Team und Kontakten'}`,
    source: content.previous
      ? { type: 'survey_wave', id: content.previous.id, title: 'Letzte Welle' }
      : fromPrevious
        ? { type: 'relationship', id: refs.relationshipId, title: 'Letzte Welle' }
        : { type: 'relationship', id: refs.relationshipId, title: 'Team und Kontakte' },
  });
  return claims;
}
