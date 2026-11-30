import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, schema, sql, type TenantTransaction } from '@reziproq/db';
import {
  type FeedbackObject,
  type FeedbackObjectQuery,
  type FeedbackOutcome,
  feedbackObjectSchema,
  feedbackThemeOf,
  feedbackThemesOf,
  feedbackThreshold,
  minFreeTextsForThemes,
  type SurveyDimension,
  sortByGap,
  surveyDimensions,
  surveyGap,
} from '@reziproq/shared';
import { workRows } from '../actions/action-rows.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { sourceIdOf } from '../today/triage.js';
import { FeedbackReleaseService } from './feedback-release.js';
import { type WaveScope, WavesService } from './waves.service.js';

// AK-01 (K2-f.1, Vorlage K2-Feedback, T2-13, T2-I29): Feedback als Objekt der Beziehung für die
// Käuferseite. Liest Wellen, Rücklauf, Ergebnisse, was daraus geworden ist, die übernommene
// Zusammenfassung der Freitexte (nie den Wortlaut) und die eigenen Eingeladenen. Aufgedeckt wird
// wie bisher beim Lesen, sobald eine Welle fällig ist (PUL-03, app_survey_reveal).

type WaveRow = typeof schema.surveyWave.$inferSelect;
type ResultRow = typeof schema.surveyResult.$inferSelect;

const mean = (value: string | null) => (value === null ? null : Number(value));

/** Tag nach der Frist als JJJJ-MM-TT: ab dann ist die Welle geschlossen und wird aufgedeckt */
const dayAfter = (date: string) => {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
};

@Injectable()
export class FeedbackObjectService {
  constructor(
    @Inject(WavesService) private readonly waves: WavesService,
    @Inject(FeedbackReleaseService) private readonly releases: FeedbackReleaseService,
  ) {}

  read(auth: AuthContext, relationshipId: string, query: FeedbackObjectQuery) {
    return this.waves.buyer(auth, relationshipId, (scope) => this.readIn(scope, query));
  }

  private async readIn(scope: WaveScope, query: FeedbackObjectQuery): Promise<FeedbackObject> {
    const { tx, relationshipId } = scope;
    const rows = await tx
      .select()
      .from(schema.surveyWave)
      .where(eq(schema.surveyWave.relationshipId, relationshipId))
      .orderBy(desc(schema.surveyWave.createdAt));
    const waves: WaveRow[] = [];
    for (const row of rows) waves.push(await this.waves.withReveal(tx, row));
    const current =
      waves.find((row) => !row.revealedAt && this.waves.statusOf(row) === 'open') ?? null;
    const revealed = waves
      .filter((row): row is WaveRow & { revealedAt: Date } => row.revealedAt !== null)
      .sort((a, b) => b.revealedAt.getTime() - a.revealedAt.getTime());
    const shown = revealed.find((row) => row.id === query.welle) ?? revealed[0] ?? null;
    const base = `/lieferanten/${relationshipId}/beziehung/feedback`;
    // K2-f.2 (E-K2-39 bis E-K2-41): vorbereitete Welle, nächste nach Regel, „Welle vorbereiten“
    const prepared = await this.releases.prepared(scope);
    const running = waves.some((row) => !row.revealedAt && this.waves.statusOf(row) === 'open');
    return feedbackObjectSchema.parse({
      relationship: { id: relationshipId, name: scope.names.supplier },
      current: current ? await this.currentOf(scope, current, base) : null,
      shown: shown ? await this.shownOf(scope, shown, query.thema) : null,
      earlier: await this.earlierOf(
        scope,
        waves.filter((row) => row.id !== current?.id),
      ),
      invited: await this.invitedOf(scope, current ?? waves[0] ?? null),
      start: this.waves.canLead(scope) ? `${base}/neu` : null,
      prepared,
      nextWave: !prepared && !current ? await this.releases.nextWave(scope) : null,
      canPrepare: this.waves.canLead(scope) && !prepared && !running,
    });
  }

  /** Laufende Welle: Rücklauf je Seite, Schwelle, eigene Einladung und was SRO oder Admin tun */
  private async currentOf(scope: WaveScope, row: WaveRow, base: string) {
    const wave = await this.waves.toWave(scope.tx, row);
    const ownClosed = row.buyerClosedAt;
    const manage = this.waves.canManage(scope) && ownClosed === null;
    return {
      id: row.id,
      kind: row.kind,
      createdAt: row.createdAt.toISOString(),
      dueDate: row.dueDate,
      revealOn: dayAfter(row.dueDate),
      turnout: wave.turnout,
      threshold: feedbackThreshold,
      mine: await this.mineOf(scope, row.id),
      manage: {
        invite: manage ? `${base}/${row.id}/einladen` : null,
        extend: this.waves.canLead(scope) ? `${base}/${row.id}/frist` : null,
        canClose: manage,
      },
    };
  }

  /**
   * Eigene offene Einladung zur Welle (app_umfrage_meine, wie Start und Heute): Antworten in der App
   * unter /feedback/<Einladung>; „Morgen erinnern“ stellt das Fokus-Thema in Heute zurück.
   */
  private async mineOf(scope: WaveScope, waveId: string) {
    const mine = await scope.tx.execute<{ participant_id: string }>(sql`
      select participant_id from app_umfrage_meine()
      where wave_id = ${waveId} and status = 'open' limit 1`);
    const participantId = mine.rows[0]?.participant_id;
    if (!participantId) return null;
    const [focus] = await scope.tx
      .select({ id: schema.focusItem.id })
      .from(schema.focusItem)
      .where(
        and(
          eq(schema.focusItem.orgId, scope.orgId),
          eq(schema.focusItem.userId, scope.auth.userId),
          eq(schema.focusItem.sourceType, 'due'),
          eq(schema.focusItem.sourceId, sourceIdOf('due', `feedback:${participantId}`)),
          eq(schema.focusItem.level, 'focus'),
          eq(schema.focusItem.state, 'open'),
        ),
      );
    return { href: `/feedback/${participantId}`, focusId: focus?.id ?? null };
  }

  /** Gezeigte aufgedeckte Welle: Themen, Fragen des gezeigten Themas, Ergebnis daraus, Freitext */
  private async shownOf(
    scope: WaveScope,
    row: WaveRow & { revealedAt: Date },
    thema: SurveyDimension | undefined,
  ) {
    const { tx, relationshipId } = scope;
    const results = await tx
      .select()
      .from(schema.surveyResult)
      .where(
        and(eq(schema.surveyResult.waveId, row.id), sql`${schema.surveyResult.function} is null`),
      );
    const overall = results.filter((entry) => entry.questionKey === null);
    const pick = (list: ResultRow[], side: 'buyer' | 'supplier') =>
      mean(list.find((entry) => entry.side === side)?.istMean ?? null);
    const dimensions = sortByGap(
      surveyDimensions
        .filter((dimension) => overall.some((entry) => entry.dimension === dimension))
        .map((dimension) => {
          const own = overall.filter((entry) => entry.dimension === dimension);
          const buyer = pick(own, 'buyer');
          const supplier = pick(own, 'supplier');
          return { dimension, buyer, supplier, delta: surveyGap(buyer, supplier) };
        }),
    );
    const dimension =
      (thema && dimensions.find((entry) => entry.dimension === thema)?.dimension) ??
      dimensions[0]?.dimension ??
      null;
    const questionRows = results.filter(
      (entry) => entry.questionKey !== null && entry.dimension === dimension,
    );
    const questions = sortByGap(
      [...new Set(questionRows.map((entry) => entry.questionKey as string))].map((key) => {
        const own = questionRows.filter((entry) => entry.questionKey === key);
        const any = own[0];
        const buyer = pick(own, 'buyer');
        const supplier = pick(own, 'supplier');
        return {
          key,
          labelDe: any?.labelDe ?? key,
          labelEn: any?.labelEn ?? key,
          buyer,
          supplier,
          delta: surveyGap(buyer, supplier),
        };
      }),
    );
    const count = (side: 'buyer' | 'supplier') =>
      Math.max(0, ...overall.filter((entry) => entry.side === side).map((entry) => entry.n));
    // PUL-06: Ergebniszeile einer Dimension als Quelle (gesamt, Käuferseite sonst Lieferantenseite)
    const gapRow = (name: SurveyDimension | null) =>
      overall.find((entry) => entry.dimension === name && entry.side === 'buyer') ??
      overall.find((entry) => entry.dimension === name);
    const gap = gapRow(dimension);
    return {
      id: row.id,
      kind: row.kind,
      createdAt: row.createdAt.toISOString(),
      revealedAt: row.revealedAt.toISOString(),
      responses: { buyer: count('buyer'), supplier: count('supplier') },
      dimension,
      dimensions,
      questions,
      outcomes: await this.outcomesOf(
        tx,
        relationshipId,
        row.id,
        overall.map((entry) => entry.id),
      ),
      newCommitment:
        this.waves.canAct(scope) && gap && dimension
          ? `/lieferanten/${relationshipId}/umsetzung/massnahmen/neu?luecke=${gap.id}&dimension=${dimension}`
          : null,
      freeText: await this.freeTextOf(scope, row.id),
      pdf: `/suppliers/${relationshipId}/feedback/${row.id}/pdf`,
    };
  }

  /**
   * Daraus geworden (E-K2-37): Zusagen und eigene Aufgaben aus Lücken der Welle (PUL-06) und Themen im
   * Gemeinsamen Plan, die aus der Welle stammen. RLS zeigt geteilte beider Seiten und eigene interne.
   */
  private async outcomesOf(
    tx: TenantTransaction,
    relationshipId: string,
    waveId: string,
    resultIds: string[],
  ): Promise<FeedbackOutcome[]> {
    const work = await workRows(tx, {
      relationshipIds: [relationshipId],
      source: { type: 'feedback_gap', ids: resultIds },
    });
    const topics = await tx
      .select({
        id: schema.jbpTopic.id,
        title: schema.jbpTopic.title,
        side: schema.jbpTopic.side,
        createdByName: schema.jbpTopic.createdByName,
        status: schema.jbpTopic.status,
      })
      .from(schema.jbpTopic)
      .where(
        and(
          eq(schema.jbpTopic.relationshipId, relationshipId),
          eq(schema.jbpTopic.surveyWaveId, waveId),
        ),
      )
      .orderBy(asc(schema.jbpTopic.priority));
    // Das Thema führt zum nächsten JBP-Termin, dort wird es zur Zusage (Vorlage K2-Feedback)
    const [jbp] = topics.length
      ? await tx
          .select({ id: schema.meeting.id })
          .from(schema.meeting)
          .where(
            and(
              eq(schema.meeting.relationshipId, relationshipId),
              eq(schema.meeting.type, 'jbp'),
              sql`${schema.meeting.startsAt} >= app_now()`,
            ),
          )
          .orderBy(asc(schema.meeting.startsAt))
          .limit(1)
      : [];
    return [
      ...work.map((entry) => ({
        id: entry.id,
        kind: entry.kind,
        title: entry.title,
        side: entry.ownerSide,
        ownerName: entry.ownerName,
        dueDate: entry.dueDate,
        status: entry.status,
        visibility: entry.visibility,
        href:
          entry.kind === 'commitment'
            ? `/beziehungen/${relationshipId}#zusagen`
            : `/beziehungen/${relationshipId}?sicht=privat`,
      })),
      ...topics.map((topic) => ({
        id: topic.id,
        kind: 'topic' as const,
        title: topic.title,
        side: topic.side,
        ownerName: topic.createdByName,
        dueDate: null,
        status: topic.status,
        visibility: 'shared' as const,
        href: jbp ? `/lieferanten/${relationshipId}/umsetzung/termine/${jbp.id}` : null,
      })),
    ];
  }

  /**
   * Freitext des Gegenübers (T2-13): nur die Anzahl und die übernommene Zusammenfassung der eigenen
   * Seite (PUL-08); ein offener Entwurf liegt in Kurz prüfen. Den Wortlaut liest nur der Server.
   */
  private async freeTextOf(scope: WaveScope, waveId: string) {
    const [texts] = await scope.tx
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.surveyFreeText)
      .where(
        and(eq(schema.surveyFreeText.waveId, waveId), eq(schema.surveyFreeText.side, 'supplier')),
      );
    const drafts = await scope.tx
      .select({
        id: schema.aiDraft.id,
        status: schema.aiDraft.status,
        content: schema.aiDraft.content,
      })
      .from(schema.aiDraft)
      .where(
        and(
          eq(schema.aiDraft.orgId, scope.orgId),
          eq(schema.aiDraft.relationshipId, scope.relationshipId),
          eq(schema.aiDraft.kind, 'feedback_themes'),
          eq(schema.aiDraft.objectId, waveId),
          inArray(schema.aiDraft.status, ['draft', 'accepted']),
        ),
      )
      .orderBy(desc(schema.aiDraft.createdAt));
    const accepted = drafts.find((entry) => entry.status === 'accepted');
    const draft = drafts.find((entry) => entry.status === 'draft');
    const lead = scope.auth.orgRole === 'admin' || scope.teamRole === 'sro';
    const withText = texts?.count ?? 0;
    return {
      withText,
      themes: accepted ? feedbackThemesOf(accepted.content).map(feedbackThemeOf) : [],
      draft: lead && draft ? `/kurz-pruefen?entwurf=${draft.id}` : null,
      canSummarize: lead && !accepted && !draft && withText >= minFreeTextsForThemes,
    };
  }

  /** Frühere Wellen, neueste zuerst; Antworten aus dem Ergebnis bzw. dem Rücklauf */
  private async earlierOf(scope: WaveScope, rows: WaveRow[]) {
    const earlier = [];
    for (const row of rows) {
      let responses = { buyer: 0, supplier: 0 };
      if (row.revealedAt) {
        const counts = await scope.tx
          .select({
            side: schema.surveyResult.side,
            n: sql<number>`max(${schema.surveyResult.n})::int`,
          })
          .from(schema.surveyResult)
          .where(
            and(
              eq(schema.surveyResult.waveId, row.id),
              sql`${schema.surveyResult.function} is null`,
            ),
          )
          .groupBy(schema.surveyResult.side);
        for (const entry of counts) responses[entry.side] = entry.n;
      } else {
        const wave = await this.waves.toWave(scope.tx, row);
        responses = {
          buyer: wave.turnout.buyer.completed,
          supplier: wave.turnout.supplier.completed,
        };
      }
      earlier.push({
        id: row.id,
        kind: row.kind,
        createdAt: row.createdAt.toISOString(),
        state: row.revealedAt ? ('revealed' as const) : ('hidden' as const),
        responses,
      });
    }
    return earlier;
  }

  /** Eingeladene der eigenen Seite (survey_participant ist intern): Anzahl und Namen beider Seiten */
  private async invitedOf(scope: WaveScope, row: WaveRow | null) {
    if (!row) return null;
    const people = await scope.tx
      .select({ side: schema.surveyParticipant.side, name: schema.surveyParticipant.name })
      .from(schema.surveyParticipant)
      .where(
        and(
          eq(schema.surveyParticipant.waveId, row.id),
          eq(schema.surveyParticipant.ownerOrgId, scope.orgId),
        ),
      )
      .orderBy(asc(schema.surveyParticipant.side), asc(schema.surveyParticipant.invitedAt));
    if (people.length === 0) return null;
    // Vorlage: je Seite die ersten zwei mit Namen, dann „und N weitere“
    const named = (side: 'buyer' | 'supplier') =>
      people
        .filter((entry) => entry.side === side && entry.name)
        .slice(0, 2)
        .map((entry) => entry.name as string);
    return { count: people.length, names: [...named('buyer'), ...named('supplier')] };
  }
}
