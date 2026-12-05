import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  and,
  currentTime,
  eq,
  or,
  schema,
  sql,
  type TenantSession,
  type TenantTransaction,
} from '@reziproq/db';
import {
  acceptPreReadSchema,
  displayNameOf,
  editCaptureItemSchema,
  feedbackWaveDraftContentSchema,
  invitationDraftContentSchema,
  type ReviewAdjust,
  type ReviewCascade,
  type ReviewDecision,
  type ReviewItem,
  type ReviewRating,
  type ReviewResult,
  type ReviewStack,
  type RoutineReplyContent,
  reviewStackSchema,
  roundProposalContentSchema,
  routineReplyContentSchema,
  selfAssessmentDraftContentSchema,
} from '@reziproq/shared';
import { AccountStore, TenantDatabase } from '../../common/database.module.js';
import { actorOf } from '../audit/actor.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CalendarIntakeService } from '../calendar/calendar.service.js';
import { CustomersService } from '../customers/customers.service.js';
import { wavePreview } from '../feedback/feedback-release.js';
import { FeedbackThemesService } from '../feedback/feedback-themes.service.js';
import { previewOf } from '../invitations/invitation-content.js';
import { sendPreparedRoutineReply } from '../mails/routine-replies.js';
import { MeetingBriefService } from '../meetings/meeting-brief.service.js';
import { MeetingCaptureService } from '../meetings/meeting-capture.service.js';
import { PreReadDraftService } from '../meetings/pre-read-draft.service.js';
import { RuleSetsService } from '../playbook/rule-sets.service.js';
import { DeviationExplanationsService } from '../ratings/deviation-explanations.service.js';
import { prefillReview } from '../ratings/rating-prefill.js';
import { RatingsService } from '../ratings/ratings.service.js';
import { RoundsService } from '../rounds/rounds.service.js';
import { visibleRelationships } from '../start/my-day-data.js';
import {
  acceptCascadeDraft,
  cascadeContentOf,
  cascadeDraftKind,
  reviewCascadeOf,
} from '../strategies/share-cascade.js';
import { PlanSummaryDraftService } from '../supplier-plans/plan-summary-draft.service.js';
import { nextMorning } from '../today/berlin.js';
import { TriageService } from '../today/triage.service.js';

// HE-01 Kurz prüfen (K1-e.2): der Stapel aus den Fokus-Themen der Stufe review und die
// Entscheidung je Entwurf. Übernehmen und Verwerfen laufen über den Dienst des Moduls, dem der
// Entwurf gehört; dessen Rechte und Regeln gelten unverändert. Nie hier: alles, was an das
// Gegenüber geht oder im Namen der eigenen Seite bindet (die Triage macht daraus Fokus-Themen).

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const unprocessable = (code: string) => new UnprocessableEntityException({ statusCode: 422, code });

/** Arten, die nie in Kurz prüfen entschieden werden (HE-01, E-K0-27); doppelt gesichert */
const neverHere = new Set([
  'share_request',
  'brief_agenda',
  'data_request',
  'capture_commitment_change',
  'hint_explanation',
]);

/** Ohne Schätzung am Entwurf eine Minute je Entwurf (wie die Triage) */
const defaultReviewSeconds = 60;

/** „ISO-9001-Zertifikat, Seite 1“ → „ISO-9001-Zertifikat“ (K5-e.5, Quellen der Selbstauskunft) */
const documentOf = (source: string) =>
  source.replace(/,\s*(Seite|Abschnitt|Tabelle|Kapitel)\b.*$/u, '').trim();

interface StackRow extends Record<string, unknown> {
  id: string;
  title: string;
  source_type: string;
  source_id: string;
  relationship_id: string | null;
  href: string | null;
  created_at: Date | string;
  kind: string | null;
  object_type: string | null;
  object_id: string | null;
  subject: string | null;
  content: string | null;
  claims: { key: string; text: string }[] | null;
  review_seconds: number | null;
  draft_created_at: Date | string | null;
  meeting_title: string | null;
  inbound_subject: string | null;
  inbound_details: { startsAt?: string } | null;
  inbound_kind: string | null;
  inbound_suggested: string[] | null;
  inbound_type: string | null;
  inbound_reason: string | null;
  inbound_received_at: Date | string | null;
  inbound_item_kind: 'meeting' | 'mail' | null;
  inbound_from: string | null;
}

interface DraftRecord {
  focusId: string;
  sourceType: 'ai_draft' | 'inbound';
  sourceId: string;
  kind: string;
  objectType: string;
  objectId: string;
  relationshipId: string | null;
  content: string;
  status: string;
}

/** AU-01 (K5-f.3): Routineantworten an das Gegenüber */
const routineKinds = new Set(['routine_receipt', 'routine_meeting']);

/** Inhalt einer Routineantwort, null bei altem oder kaputtem Inhalt */
function routineContent(content: string | null): RoutineReplyContent | null {
  try {
    const parsed = routineReplyContentSchema.safeParse(JSON.parse(content ?? ''));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Was „Anpassen“ je Art heißt (siehe reviewAdjustKinds) */
function adjustOf(kind: string): ReviewAdjust {
  // K2-e.1: vorausgefüllte Bewertung, je Kriterium mit Grund anpassbar
  if (kind === 'rating_prefill') return 'rating';
  // K2-e.4c (E-K2-28): Anpassen legt die Runde als Entwurf an und öffnet den bisherigen Ablauf
  if (kind === 'round_proposal') return 'round';
  // K2-f.2 (E-K2-41): Eine vorbereitete Welle passt man im bisherigen Ablauf an
  if (kind === 'feedback_wave') return 'wave';
  // K2-f.3 (E-K2-43): „Änderungen teilen“ passt man am Ort an (Bearbeiten der Fassung)
  if (kind === 'rules_share') return 'place';
  // K2-f.4 (E-K2-47): Anpassen ändert die persönliche Nachricht der Einladung
  if (kind === 'invitation') return 'text';
  // K5-f.3 (AU-01): Anpassen ändert den Text der Routineantwort
  if (routineKinds.has(kind)) return 'text';
  // K8-c.3 (SZ-01): Anpassen ändert, was die Folge der Entscheidung vorschlägt
  if (kind === cascadeDraftKind) return 'text';
  if (['plan_summary', 'deviation_explanation', 'pre_read', 'feedback_themes'].includes(kind)) {
    return 'text';
  }
  if (kind.startsWith('capture_')) return 'title';
  return 'place';
}

/** Inhalt eines Entwurfs „Einladung“ (K2-f.4), sonst null */
function invitationContent(content: string | null) {
  try {
    return invitationDraftContentSchema.parse(JSON.parse(content ?? ''));
  } catch {
    return null;
  }
}

function captureTitle(content: string | null): string | null {
  try {
    const parsed = JSON.parse(content ?? '') as { title?: unknown };
    return typeof parsed.title === 'string' ? parsed.title : null;
  } catch {
    return null;
  }
}

@Injectable()
export class ReviewService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(TriageService) private readonly triage: TriageService,
    @Inject(MeetingBriefService) private readonly brief: MeetingBriefService,
    @Inject(MeetingCaptureService) private readonly capture: MeetingCaptureService,
    @Inject(PreReadDraftService) private readonly preRead: PreReadDraftService,
    @Inject(PlanSummaryDraftService) private readonly planSummary: PlanSummaryDraftService,
    @Inject(FeedbackThemesService) private readonly themes: FeedbackThemesService,
    @Inject(DeviationExplanationsService)
    private readonly deviations: DeviationExplanationsService,
    @Inject(CalendarIntakeService) private readonly intake: CalendarIntakeService,
    @Inject(RatingsService) private readonly ratings: RatingsService,
    @Inject(RoundsService) private readonly rounds: RoundsService,
    @Inject(AccountStore) private readonly accounts: AccountStore,
    @Inject(RuleSetsService) private readonly ruleSets: RuleSetsService,
    @Inject(CustomersService) private readonly customers: CustomersService,
  ) {}

  private session(auth: AuthContext): TenantSession | null {
    return auth.organization ? { userId: auth.userId, organizationId: auth.organization.id } : null;
  }

  /** Der Stapel: offene Entwürfe der Person in der Reihenfolge der Triage, mit Text und Quellen */
  /**
   * Stapel der Entwürfe. `entwurf` nimmt dazu einen Vorschlag zum Zuordnen auf, der nicht im
   * Stapel liegt (Stufe Vorschlagen der Aufgabe Postfach, MA-01, K1-f): Die Zeile in Alles öffnet
   * ihn hier.
   */
  async stack(auth: AuthContext, entwurf?: string): Promise<ReviewStack> {
    const session = this.session(auth);
    const organization = auth.organization;
    if (!session || !organization) return { items: [], minutes: 0 };
    // K5-e.5 (LA-01): Beim Lieferanten liegen Entwürfe je Akte lieferantenprivat; der Stapel
    // entsteht je Kunde in dessen Kontext, ohne die Triage des Käufers
    if (!organization.buyer) return this.supplierStack(auth);
    await this.triage.refresh(auth);
    const locale = (await this.accounts.localeOf(auth.userId)) === 'en' ? 'en' : 'de';
    const stack = await this.tenant.run(
      session,
      async (tx) => {
        const rows = await tx.execute<StackRow>(sql`
          select f.id, f.title, f.source_type, f.source_id, f.relationship_id, f.href, f.created_at,
            d.kind, d.object_type, d.object_id, d.subject, d.content, d.claims, d.review_seconds,
            d.created_at as draft_created_at,
            m.title as meeting_title,
            i.subject as inbound_subject, i.details as inbound_details,
            i.suggestion_kind as inbound_kind, i.suggested_relationship_ids as inbound_suggested,
            i.suggested_type as inbound_type, i.suggestion_reason as inbound_reason,
            i.received_at as inbound_received_at, i.kind as inbound_item_kind,
            coalesce(i.details->>'organizerName', i.details->>'organizerEmail', i.from_email)
              as inbound_from
          from focus_item f
          left join ai_draft d on f.source_type = 'ai_draft' and d.id = f.source_id
          left join meeting m on d.object_type = 'meeting' and m.id = d.object_id
          left join inbound_item i on f.source_type = 'inbound' and i.id = f.source_id
          where f.org_id = ${organization.id} and f.user_id = ${auth.userId}
            and f.state = 'open'
            and (f.level = 'review' or (f.level = 'focus' and f.source_type = 'inbound'
              and f.id = ${entwurf ?? null}::uuid))
          order by d.review_order nulls last,
            coalesce(d.created_at, i.received_at, f.created_at), f.id`);
        const draftIds = rows.rows.flatMap((row) =>
          row.source_type === 'ai_draft' ? [row.source_id] : [],
        );
        const sources = draftIds.length
          ? await tx.execute<{ draft_id: string; title: string }>(sql`
              select draft_id, title from ai_source
              where draft_id = any(${sql`${`{${draftIds.join(',')}}`}::uuid[]`})
              order by draft_id, claim_key nulls last, title`)
          : { rows: [] };
        const names = organization.buyer
          ? await visibleRelationships(tx, {
              orgId: organization.id,
              userId: auth.userId,
              admin: auth.orgRole === 'admin',
            })
          : new Map<string, string>();
        // K2-f.4: Absender der Einladung ist der SRO der Beziehung (wie beim Senden)
        const senders = new Map<string, string>();
        for (const row of rows.rows) {
          if (row.kind !== 'invitation' || !row.relationship_id) continue;
          const [sro] = (
            await tx.execute<{ name: string }>(sql`
              select u.name from relationship_member m join app_user u on u.id = m.user_id
              where m.relationship_id = ${row.relationship_id} and m.org_id = ${organization.id}
                and m.team_role = 'sro'
              order by u.name limit 1`)
          ).rows;
          if (sro) senders.set(row.relationship_id, sro.name);
        }
        // K2-e.1: vorausgefüllte Bewertungen mit Kriterien, Runde und eigenen Bewertungen
        const ratings = new Map<string, ReviewRating>();
        for (const row of rows.rows) {
          if (row.kind !== 'rating_prefill') continue;
          const rating = await prefillReview(tx, organization.id, auth.userId, row);
          if (rating) ratings.set(row.id, rating);
        }
        // K8-c.3 (SZ-01 Weitergabe): alle Entwürfe derselben Entscheidung, mit Person und Stand
        const cascades = new Map<string, ReviewCascade>();
        for (const row of rows.rows) {
          if (row.kind !== cascadeDraftKind) continue;
          const content = cascadeContentOf(row.content);
          if (content) {
            cascades.set(row.id, await reviewCascadeOf(tx, auth.userId, row.source_id, content));
          }
        }
        let seconds = 0;
        const items: ReviewItem[] = rows.rows.flatMap((row): ReviewItem[] => {
          const createdAt = new Date(
            row.draft_created_at ?? row.inbound_received_at ?? row.created_at,
          ).toISOString();
          const counterpart = row.relationship_id ? (names.get(row.relationship_id) ?? null) : null;
          if (row.source_type === 'inbound') {
            const suggested = (row.inbound_suggested ?? []).filter((id) => names.has(id));
            const kind = (row.inbound_kind ?? 'none') as 'supplier' | 'several' | 'event' | 'none';
            // Übernehmen geht immer: mit Vorschlag direkt, sonst nach der Wahl in der Karte.
            const canAccept = true;
            // Zur Wahl: erst die Vorschläge, dann alle übrigen Beziehungen der Person
            const options = [
              ...suggested,
              ...[...names.keys()].filter((id) => !suggested.includes(id)),
            ]
              .slice(0, 500)
              .map((id) => ({ relationshipId: id, name: names.get(id) ?? '' }));
            seconds += 20;
            return [
              {
                id: row.id,
                source: 'inbound',
                sourceId: row.source_id,
                kind: 'inbound',
                objectType: 'inbound_item',
                subject: row.inbound_subject,
                counterpart,
                relationshipId: row.relationship_id,
                title: row.title,
                lines: [],
                sources: [],
                createdAt,
                reviewSeconds: 20,
                adjust: 'place',
                text: null,
                href: row.href,
                canAccept,
                inbound: {
                  kind: row.inbound_item_kind ?? 'meeting',
                  from: row.inbound_from,
                  startsAt: new Date(
                    row.inbound_details?.startsAt ?? row.inbound_received_at ?? row.created_at,
                  ).toISOString(),
                  suggestionKind: kind,
                  suggestions: suggested.map((id) => ({
                    relationshipId: id,
                    name: names.get(id) ?? '',
                  })),
                  suggestedType: row.inbound_type ?? 'other',
                  reason: row.inbound_reason,
                  options,
                },
              },
            ];
          }
          if (!row.kind || neverHere.has(row.kind)) return [];
          const rating = ratings.get(row.id);
          if (row.kind === 'rating_prefill' && !rating) return [];
          const reviewSeconds = row.review_seconds ?? defaultReviewSeconds;
          seconds += reviewSeconds;
          const adjust = adjustOf(row.kind);
          const lines = (row.claims ?? []).map((claim) => claim.text).filter(Boolean);
          return [
            {
              id: row.id,
              source: 'ai_draft',
              sourceId: row.source_id,
              kind: row.kind,
              objectType: row.object_type ?? '',
              subject: row.meeting_title ?? null,
              counterpart,
              relationshipId: row.relationship_id,
              title: row.title,
              lines: lines.length > 0 ? lines : (row.content ?? '').split('\n').slice(0, 6),
              sources: [
                ...new Set(
                  sources.rows
                    .filter((source) => source.draft_id === row.source_id)
                    .map((source) => source.title),
                ),
              ],
              createdAt,
              reviewSeconds,
              adjust,
              text:
                row.kind === cascadeDraftKind
                  ? (cascadeContentOf(row.content)?.text ?? '')
                  : row.kind === 'invitation'
                    ? (invitationContent(row.content)?.message ?? '')
                    : routineKinds.has(row.kind)
                      ? (routineContent(row.content)?.text ?? '')
                      : adjust === 'text'
                        ? (row.content ?? '')
                        : adjust === 'title'
                          ? captureTitle(row.content)
                          : null,
              href: row.href,
              canAccept: true,
              inbound: null,
              ...(rating ? { rating } : {}),
              ...(cascades.has(row.id) ? { cascade: cascades.get(row.id) } : {}),
              ...(row.kind === 'feedback_wave'
                ? {
                    wave: wavePreview(
                      { id: row.source_id, status: 'draft' },
                      feedbackWaveDraftContentSchema.parse(JSON.parse(row.content ?? '{}')),
                      { buyer: organization.name, supplier: counterpart ?? '' },
                      locale,
                    ),
                  }
                : {}),
              // K5-f.3: An wen die Routineantwort geht; gesendet wird nur mit dem Knopf
              ...(routineKinds.has(row.kind) && routineContent(row.content)
                ? {
                    routineReply: {
                      recipient: routineContent(row.content)?.toName ?? '',
                      subject: routineContent(row.content)?.subject ?? '',
                    },
                  }
                : {}),
              ...(row.kind === 'invitation' && invitationContent(row.content)
                ? {
                    invitation: previewOf(
                      invitationContent(row.content) as NonNullable<
                        ReturnType<typeof invitationContent>
                      >,
                      {
                        buyer: organization.name,
                        sender:
                          (row.relationship_id && senders.get(row.relationship_id)) ||
                          organization.name,
                      },
                      locale,
                    ),
                  }
                : {}),
            },
          ];
        });
        return reviewStackSchema.parse({ items, minutes: Math.ceil(seconds / 60) });
      },
      { readOnly: true },
    );
    return stack;
  }

  /**
   * K5-e.5 (LA-01 KN-50, T5-LA4): Kurz prüfen beim Lieferanten. Je Kunde im Kontext genau dieses
   * Kunden (zwischen den Akten fließt nichts, T5-15): offene Entwürfe der Person, heute die
   * vorausgefüllte Selbstauskunft mit Fundstelle je Antwort; offene Fragen bleiben leer.
   */
  private async supplierStack(auth: AuthContext): Promise<ReviewStack> {
    const items: ReviewItem[] = [];
    let seconds = 0;
    for (const customer of await this.customers.customersOf(auth)) {
      const name = displayNameOf(customer.name).name;
      const found = await this.customers.inCustomer(auth, customer.relationshipId, async (tx) => {
        const rows = (
          await tx.execute<{
            id: string;
            title: string;
            source_id: string;
            created_at: Date | string;
            kind: string;
            object_id: string;
            content: string;
            review_seconds: number | null;
            assessment_title: string | null;
            questions: { key: string; section: string; text: string }[] | null;
            requested_by_name: string | null;
            due_on: string | null;
          }>(sql`
            select f.id, f.title, f.source_id, f.created_at, d.kind, d.object_id, d.content,
              d.review_seconds, a.title as assessment_title, a.questions, a.requested_by_name,
              a.due_on::text as due_on
            from focus_item f
            join ai_draft d on f.source_type = 'ai_draft' and d.id = f.source_id
              and d.status = 'draft'
            left join self_assessment a on d.object_type = 'self_assessment' and a.id = d.object_id
            where f.org_id = ${auth.organization?.id}
              and f.user_id = ${auth.userId} and f.state = 'open' and f.level = 'review'
              and f.relationship_id = ${customer.relationshipId}
            order by d.review_order nulls last, d.created_at, f.id`)
        ).rows;
        return rows.flatMap((row): ReviewItem[] => {
          if (row.kind !== 'self_assessment' || !row.assessment_title || !row.questions) return [];
          const content = selfAssessmentDraftContentSchema.safeParse(JSON.parse(row.content));
          if (!content.success) return [];
          const answers = new Map(content.data.answers.map((answer) => [answer.key, answer]));
          const questions = row.questions.map((question) => ({
            ...question,
            answer: answers.get(question.key)?.value ?? null,
            source: answers.get(question.key)?.source ?? null,
          }));
          const answered = questions.filter((question) => question.answer !== null).length;
          const reviewSeconds = row.review_seconds ?? defaultReviewSeconds;
          seconds += reviewSeconds;
          return [
            {
              id: row.id,
              source: 'ai_draft',
              sourceId: row.source_id,
              kind: row.kind,
              objectType: 'self_assessment',
              subject: row.assessment_title,
              counterpart: name,
              relationshipId: customer.relationshipId,
              title: row.title,
              lines: [],
              // Die Unterlagen; die Fundstelle im Dokument steht je Antwort
              sources: [
                ...new Set(
                  questions.flatMap((question) =>
                    question.source ? [documentOf(question.source)] : [],
                  ),
                ),
              ],
              createdAt: new Date(row.created_at).toISOString(),
              reviewSeconds,
              adjust: 'place',
              text: null,
              href: null,
              canAccept: true,
              inbound: null,
              selfAssessment: {
                assessmentId: row.object_id,
                title: row.assessment_title,
                customer: name,
                requestedByName: row.requested_by_name ?? '',
                dueOn: row.due_on,
                answered,
                total: questions.length,
                questions,
              },
            },
          ];
        });
      });
      items.push(...found);
    }
    return reviewStackSchema.parse({ items, minutes: Math.ceil(seconds / 60) });
  }

  /**
   * K5-e.5: Entscheiden beim Lieferanten, im Kontext des Kunden des Eintrags. Übernehmen sendet die
   * Selbstauskunft an den Kunden (geteilte Zeile des Lieferanten, offene Fragen leer), nur durch den
   * Menschen, dem der Entwurf gehört; Verwerfen schickt nichts; Später bis morgen früh.
   */
  private async supplierDecide(
    auth: AuthContext,
    id: string,
    decision: ReviewDecision,
  ): Promise<ReviewResult> {
    const orgId = auth.organization?.id as string;
    for (const customer of await this.customers.customersOf(auth)) {
      const result = await this.customers.inCustomer(auth, customer.relationshipId, async (tx) => {
        const [row] = (
          await tx.execute<{
            draft_id: string;
            kind: string;
            object_id: string;
            content: string;
            created_by: string;
            status: string;
          }>(sql`
            select d.id as draft_id, d.kind, d.object_id, d.content, d.created_by, d.status
            from focus_item f
            join ai_draft d on f.source_type = 'ai_draft' and d.id = f.source_id
            where f.id = ${id} and f.org_id = ${orgId} and f.user_id = ${auth.userId}
              and f.relationship_id = ${customer.relationshipId} and f.state = 'open'`)
        ).rows;
        if (!row) return null;
        if (row.status !== 'draft' || row.created_by !== auth.userId) {
          throw new ConflictException({ statusCode: 409, code: 'nicht_offen' });
        }
        const now = currentTime();
        if (decision.decision === 'spaeter') {
          await tx
            .update(schema.focusItem)
            .set({ state: 'snoozed', snoozedUntil: nextMorning(now) })
            .where(eq(schema.focusItem.id, id));
          return { state: 'snoozed' as const };
        }
        const accepted = decision.decision === 'uebernehmen';
        if (accepted && row.kind === 'self_assessment') {
          const content = selfAssessmentDraftContentSchema.parse(JSON.parse(row.content));
          const actor = await actorOf(tx, auth, orgId);
          await tx.execute(sql`
            insert into self_assessment_response (relationship_id, owner_org_id, visibility,
              self_assessment_id, answers, sent_by, sent_by_name, sent_at, author_kind)
            values (${customer.relationshipId}, ${orgId}, 'shared', ${row.object_id},
              ${JSON.stringify(content.answers)}::jsonb, ${auth.userId}, ${actor.name},
              ${now.toISOString()}::timestamptz, 'mit_reziproq')`);
        }
        await tx
          .update(schema.aiDraft)
          .set({
            status: accepted ? 'accepted' : 'discarded',
            dismissReason: decision.decision === 'verwerfen' ? decision.reason : null,
            decidedBy: auth.userId,
            decidedAt: now,
          })
          .where(eq(schema.aiDraft.id, row.draft_id));
        await tx
          .update(schema.focusItem)
          .set({ state: 'decided', snoozedUntil: null })
          .where(eq(schema.focusItem.id, id));
        return { state: accepted ? ('accepted' as const) : ('discarded' as const) };
      });
      if (result) return result;
    }
    throw notFound();
  }

  /**
   * Entscheidung über einen Entwurf: Übernehmen (optional angepasst), Verwerfen mit Grund oder
   * Später (bis zum nächsten Morgen 07:00). Danach ist das Fokus-Thema erledigt.
   */
  async decide(auth: AuthContext, id: string, decision: ReviewDecision): Promise<ReviewResult> {
    const session = this.session(auth);
    if (!session || auth.supportOrganization) throw notFound();
    if (!auth.organization?.buyer) return this.supplierDecide(auth, id, decision);
    const record = await this.tenant.run(session, (tx) => this.record(tx, auth, id), {
      readOnly: true,
    });
    if (decision.decision === 'spaeter') {
      await this.tenant.run(session, (tx) =>
        tx
          .update(schema.focusItem)
          .set({ state: 'snoozed', snoozedUntil: nextMorning(currentTime()) })
          .where(eq(schema.focusItem.id, record.focusId)),
      );
      return { state: 'snoozed' };
    }
    let href: string | undefined;
    if (record.sourceType === 'inbound') {
      await this.decideInbound(auth, record, decision);
    } else {
      if (record.status !== 'draft') {
        throw new ConflictException({ statusCode: 409, code: 'nicht_offen' });
      }
      if (neverHere.has(record.kind)) {
        throw new ConflictException({ statusCode: 409, code: 'nicht_in_kurz_pruefen' });
      }
      href = await this.decideDraft(auth, record, decision);
    }
    await this.tenant.run(session, (tx) =>
      tx
        .update(schema.focusItem)
        .set({ state: 'decided', snoozedUntil: null })
        .where(eq(schema.focusItem.id, record.focusId)),
    );
    return {
      state: decision.decision === 'uebernehmen' ? 'accepted' : 'discarded',
      ...(href ? { href } : {}),
    };
  }

  /**
   * Eigenes, offenes Fokus-Thema der Stufe review mit seinem Entwurf oder Eingang; dazu ein
   * Vorschlag zum Zuordnen der Stufe focus (Aufgabe Postfach auf Vorschlagen, MA-01)
   */
  private async record(tx: TenantTransaction, auth: AuthContext, id: string): Promise<DraftRecord> {
    const [focus] = await tx
      .select()
      .from(schema.focusItem)
      .where(
        and(
          eq(schema.focusItem.id, id),
          eq(schema.focusItem.userId, auth.userId),
          or(
            eq(schema.focusItem.level, 'review'),
            and(eq(schema.focusItem.level, 'focus'), eq(schema.focusItem.sourceType, 'inbound')),
          ),
          eq(schema.focusItem.state, 'open'),
        ),
      );
    if (!focus) throw notFound();
    if (focus.sourceType === 'inbound') {
      return {
        focusId: focus.id,
        sourceType: 'inbound',
        sourceId: focus.sourceId,
        kind: 'inbound',
        objectType: 'inbound_item',
        objectId: focus.sourceId,
        relationshipId: focus.relationshipId,
        content: '',
        status: 'draft',
      };
    }
    if (focus.sourceType !== 'ai_draft') throw notFound();
    const [draft] = await tx
      .select()
      .from(schema.aiDraft)
      .where(and(eq(schema.aiDraft.id, focus.sourceId), eq(schema.aiDraft.createdBy, auth.userId)));
    if (!draft) throw notFound();
    return {
      focusId: focus.id,
      sourceType: 'ai_draft',
      sourceId: draft.id,
      kind: draft.kind,
      objectType: draft.objectType,
      objectId: draft.objectId,
      relationshipId: draft.relationshipId,
      content: draft.content,
      status: draft.status,
    };
  }

  /** Eingang zuordnen: Übernehmen nimmt den Vorschlag, Verwerfen ignoriert den Termin */
  private async decideInbound(auth: AuthContext, record: DraftRecord, decision: ReviewDecision) {
    if (decision.decision === 'verwerfen') {
      await this.intake.decide(auth, record.sourceId, { action: 'ignore' });
      return;
    }
    const inbox = await this.intake.inbox(auth);
    const item = inbox.open.find((entry) => entry.id === record.sourceId);
    if (!item) throw notFound();
    // Die Wahl der Person geht vor den Vorschlag (mehrere oder kein Vorschlag).
    if (decision.decision === 'uebernehmen' && decision.asEvent) {
      await this.intake.decide(auth, item.id, { action: 'event' });
      return;
    }
    if (decision.decision === 'uebernehmen' && decision.relationshipIds) {
      await this.intake.decide(auth, item.id, {
        action: 'assign',
        relationshipIds: decision.relationshipIds,
        type: item.suggestedType,
      });
      return;
    }
    if (item.suggestionKind === 'event') {
      await this.intake.decide(auth, item.id, { action: 'event' });
      return;
    }
    const [only] = item.suggestions;
    if (item.suggestionKind !== 'supplier' || item.suggestions.length !== 1 || !only) {
      // Mehrere oder kein Vorschlag: die Wahl trifft die Person in Neu eingegangen.
      throw unprocessable('auswahl_noetig');
    }
    await this.intake.decide(auth, item.id, {
      action: 'assign',
      relationshipIds: [only.relationshipId],
      type: item.suggestedType,
    });
  }

  /** Entwurf über den Dienst seines Moduls übernehmen oder verwerfen */
  private async decideDraft(
    auth: AuthContext,
    record: DraftRecord,
    decision: ReviewDecision,
  ): Promise<string | undefined> {
    const accepted = decision.decision === 'uebernehmen';
    const reason = decision.decision === 'verwerfen' ? decision.reason : undefined;
    const text = decision.decision === 'uebernehmen' ? decision.text : undefined;
    // K2-e.4c (E-K2-28): Übernehmen startet die Runde, Anpassen legt sie als Entwurf an
    if (record.kind === 'round_proposal' && decision.decision === 'uebernehmen') {
      return this.acceptRound(auth, record, decision.asDraft === true);
    }
    // K2-f.2 (E-K2-35, E-K2-41): Übernehmen legt die Welle bereit; Anpassen öffnet den Ablauf
    if (record.kind === 'feedback_wave' && decision.decision === 'uebernehmen') {
      return this.acceptWave(auth, record, decision.asDraft === true);
    }
    // K5-f.3 (AU-01 KN-53): Senden geht sofort hinaus, gekennzeichnet „vorbereitet mit Reziproq“
    if (routineKinds.has(record.kind) && decision.decision === 'uebernehmen') {
      const session = this.session(auth);
      const orgId = auth.organization?.id;
      if (!session || !orgId) throw notFound();
      await this.tenant.run(session, (tx) =>
        sendPreparedRoutineReply(tx, {
          orgId,
          userId: auth.userId,
          draftId: record.sourceId,
          text: decision.text,
        }),
      );
      return undefined;
    }
    // K2-f.4 (E-K2-47): Übernehmen legt die Einladung bereit; gesendet wird im Profil-Blatt
    if (record.kind === 'invitation' && decision.decision === 'uebernehmen') {
      await this.acceptInvitation(auth, record, decision.text);
      return undefined;
    }
    // K8-c.3 (SZ-01 Weitergabe): Übernehmen legt an, was die Folge vorschlägt, und führt dorthin
    if (record.kind === cascadeDraftKind) {
      if (decision.decision !== 'uebernehmen') {
        await this.decideOwn(auth, record.sourceId, false, reason);
        return undefined;
      }
      const session = this.session(auth);
      const orgId = auth.organization?.id;
      if (!session || !orgId) throw notFound();
      return this.tenant.run(session, (tx) =>
        acceptCascadeDraft(tx, {
          orgId,
          userId: auth.userId,
          draftId: record.sourceId,
          text: decision.text,
        }),
      );
    }
    // K2-f.3 (E-K2-43): Übernehmen gibt die Spielregeln intern frei; geteilt wird im Blatt
    if (record.kind === 'rules_share' && decision.decision === 'uebernehmen') {
      if (!record.relationshipId) throw notFound();
      await this.ruleSets.approveFromDraft(auth, record.relationshipId, record.sourceId);
      return undefined;
    }
    const relationshipId = record.relationshipId;
    if (!relationshipId) {
      if (record.kind === 'round_proposal') {
        await this.decideOwn(auth, record.sourceId, false, reason);
        return undefined;
      }
      throw notFound();
    }
    const { kind, objectId: objectIdOf, sourceId: draftId } = record;
    if (kind.startsWith('brief_')) {
      await this.brief.decide(
        auth,
        relationshipId,
        objectIdOf,
        draftId,
        accepted ? { status: 'accepted' } : { status: 'discarded', reason: reason ?? null },
      );
      return;
    }
    if (kind.startsWith('capture_')) {
      if (!accepted) {
        await this.capture.discard(auth, relationshipId, objectIdOf, draftId, reason ?? null);
        return;
      }
      if (text) {
        // Dieselben Grenzen wie beim Ändern am Termin
        const edit = editCaptureItemSchema.safeParse({ title: text });
        if (!edit.success) throw unprocessable('text_ungueltig');
        await this.capture.edit(auth, relationshipId, objectIdOf, draftId, edit.data);
      }
      await this.capture.accept(auth, relationshipId, objectIdOf, [draftId]);
      return;
    }
    switch (kind) {
      case 'pre_read': {
        // Dieselben Grenzen wie am Termin (Wortzahl des Pre-Reads)
        const input = acceptPreReadSchema.safeParse({ content: text ?? record.content });
        if (accepted && !input.success) throw unprocessable('text_ungueltig');
        await this.preRead.decide(
          'buyer',
          auth,
          relationshipId,
          objectIdOf,
          draftId,
          accepted && input.success
            ? { status: 'accepted', input: input.data }
            : { status: 'discarded', reason },
        );
        return;
      }
      case 'plan_summary':
        await this.planSummary.decide(
          auth,
          relationshipId,
          objectIdOf,
          draftId,
          accepted ? 'accepted' : 'discarded',
          reason,
          text,
        );
        return;
      case 'feedback_themes':
        await this.themes.decide(
          'buyer',
          auth,
          relationshipId,
          objectIdOf,
          draftId,
          accepted ? 'accepted' : 'discarded',
          reason,
          text,
        );
        return;
      case 'rating_prefill':
        // K2-e.1 (T2-10): Werte mit Herkunft reziproq; Anpassen braucht einen Grund
        await this.ratings.decidePrefill(auth, draftId, {
          accept: accepted,
          ratings: decision.decision === 'uebernehmen' ? decision.ratings : undefined,
          reason: decision.decision === 'uebernehmen' ? decision.reason : undefined,
          discardReason: reason,
        });
        return;
      case 'deviation_explanation':
        await this.deviations.decide(
          auth,
          relationshipId,
          draftId,
          accepted ? 'accepted' : 'discarded',
          reason,
          text,
        );
        return;
      default:
        await this.decideOwn(auth, draftId, accepted, reason);
    }
  }

  /**
   * K2-e.4c: Runde aus dem Vorschlag anlegen (gestartet oder als Entwurf), den Entwurf übernehmen
   * und die Vorschläge der anderen Admins schließen. Gibt beim Entwurf den Ort im Ablauf zurück.
   */
  private async acceptRound(
    auth: AuthContext,
    record: DraftRecord,
    asDraft: boolean,
  ): Promise<string | undefined> {
    const session = this.session(auth);
    const organization = auth.organization;
    if (!session || !organization) throw notFound();
    const content = roundProposalContentSchema.parse(JSON.parse(record.content));
    return this.tenant.run(session, async (tx) => {
      const roundId = await this.rounds.createProposedIn(
        tx,
        auth,
        organization.id,
        content,
        !asDraft,
      );
      const now = currentTime();
      const changed = await tx
        .update(schema.aiDraft)
        .set({ status: 'accepted', edited: asDraft, decidedBy: auth.userId, decidedAt: now })
        .where(
          and(
            eq(schema.aiDraft.id, record.sourceId),
            eq(schema.aiDraft.createdBy, auth.userId),
            eq(schema.aiDraft.status, 'draft'),
          ),
        )
        .returning({ id: schema.aiDraft.id });
      if (changed.length === 0) {
        throw new ConflictException({ statusCode: 409, code: 'nicht_offen' });
      }
      // Ein Vorschlag je Organisation: die gleichen Entwürfe anderer Admins sind damit erledigt
      await tx
        .update(schema.aiDraft)
        .set({ status: 'discarded', dismissReason: 'Runde angelegt', decidedAt: now })
        .where(
          and(
            eq(schema.aiDraft.orgId, organization.id),
            eq(schema.aiDraft.kind, 'round_proposal'),
            eq(schema.aiDraft.status, 'draft'),
          ),
        );
      return asDraft ? `/portfolio/runden/${roundId}` : undefined;
    });
  }

  /**
   * K2-f.2: Die Welle liegt danach bereit; die Einladungen gehen erst mit „Freigeben“ auf der
   * Feedback-Seite hinaus (E-K2-40). Die gleichen Entwürfe anderer SROs sind damit erledigt.
   */
  private async acceptWave(
    auth: AuthContext,
    record: DraftRecord,
    asDraft: boolean,
  ): Promise<string | undefined> {
    const session = this.session(auth);
    const organization = auth.organization;
    if (!session || !organization || !record.relationshipId) throw notFound();
    const relationshipId = record.relationshipId;
    await this.tenant.run(session, async (tx) => {
      const now = currentTime();
      const changed = await tx
        .update(schema.aiDraft)
        .set({ status: 'accepted', edited: asDraft, decidedBy: auth.userId, decidedAt: now })
        .where(
          and(
            eq(schema.aiDraft.id, record.sourceId),
            eq(schema.aiDraft.createdBy, auth.userId),
            eq(schema.aiDraft.status, 'draft'),
          ),
        )
        .returning({ id: schema.aiDraft.id });
      if (changed.length === 0) {
        throw new ConflictException({ statusCode: 409, code: 'nicht_offen' });
      }
      await tx
        .update(schema.aiDraft)
        .set({ status: 'discarded', dismissReason: 'Welle bereit', decidedAt: now })
        .where(
          and(
            eq(schema.aiDraft.orgId, organization.id),
            eq(schema.aiDraft.relationshipId, relationshipId),
            eq(schema.aiDraft.kind, 'feedback_wave'),
            eq(schema.aiDraft.status, 'draft'),
          ),
        );
    });
    return asDraft
      ? `/lieferanten/${relationshipId}/beziehung/feedback/neu?entwurf=${record.sourceId}`
      : undefined;
  }

  /**
   * K2-f.4 (E-K2-47, E-K2-48): Die Einladung liegt danach bereit; sie geht erst mit „Senden“ im
   * Profil-Blatt hinaus. Angepasst wird die persönliche Nachricht. Die Entwürfe anderer SROs zur
   * selben Person sind damit erledigt.
   */
  private async acceptInvitation(auth: AuthContext, record: DraftRecord, text?: string) {
    const session = this.session(auth);
    const organization = auth.organization;
    if (!session || !organization || !record.relationshipId) throw notFound();
    const relationshipId = record.relationshipId;
    const content = invitationContent(record.content);
    if (!content) throw notFound();
    const message = text?.trim();
    if (message !== undefined && message.length > 500) throw unprocessable('text_ungueltig');
    const edited = message !== undefined && message !== content.message;
    await this.tenant.run(session, async (tx) => {
      const now = currentTime();
      const changed = await tx
        .update(schema.aiDraft)
        .set({
          status: 'accepted',
          edited,
          decidedBy: auth.userId,
          decidedAt: now,
          ...(edited ? { content: JSON.stringify({ ...content, message }) } : {}),
        })
        .where(
          and(
            eq(schema.aiDraft.id, record.sourceId),
            eq(schema.aiDraft.createdBy, auth.userId),
            eq(schema.aiDraft.status, 'draft'),
          ),
        )
        .returning({ id: schema.aiDraft.id });
      if (changed.length === 0) {
        throw new ConflictException({ statusCode: 409, code: 'nicht_offen' });
      }
      await tx
        .update(schema.aiDraft)
        .set({ status: 'discarded', dismissReason: 'Einladung bereit', decidedAt: now })
        .where(
          and(
            eq(schema.aiDraft.orgId, organization.id),
            eq(schema.aiDraft.relationshipId, relationshipId),
            eq(schema.aiDraft.kind, 'invitation'),
            eq(schema.aiDraft.status, 'draft'),
            sql`${schema.aiDraft.content}::jsonb->>'contactId' = ${content.contactId}`,
          ),
        );
    });
  }

  /**
   * Entwürfe ohne eigenen Dienst (z. B. die frühere QBR-Vorbereitung): nur der Stand, mit Person,
   * Zeit und Grund. Nur eigene, offene Entwürfe.
   */
  private async decideOwn(
    auth: AuthContext,
    draftId: string,
    accepted: boolean,
    reason: string | undefined,
  ) {
    const session = this.session(auth);
    if (!session) throw notFound();
    const changed = await this.tenant.run(session, (tx) =>
      tx
        .update(schema.aiDraft)
        .set({
          status: accepted ? 'accepted' : 'discarded',
          dismissReason: accepted ? null : (reason ?? null),
          decidedBy: auth.userId,
          decidedAt: currentTime(),
        })
        .where(
          and(
            eq(schema.aiDraft.id, draftId),
            eq(schema.aiDraft.createdBy, auth.userId),
            eq(schema.aiDraft.status, 'draft'),
          ),
        )
        .returning({ id: schema.aiDraft.id }),
    );
    if (changed.length === 0) throw new ConflictException({ statusCode: 409, code: 'nicht_offen' });
  }
}
