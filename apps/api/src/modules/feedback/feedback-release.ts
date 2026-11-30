import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  type DueItem,
  type FeedbackWaveDraftContent,
  type FeedbackWavePreview,
  feedbackWaveDraftContentSchema,
  feedbackWaveEarliestDays,
  feedbackWaveLatestDays,
  feedbackWaveName,
  feedbackWavePreviewSchema,
  type ReleaseFeedbackWave,
  type SurveyKind,
} from '@reziproq/shared';
import { AccountStore, TenantDatabase } from '../../common/database.module.js';
import { env } from '../../config/env.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { buildEmailLink, renderEmail } from '../email/templates.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { berlinDate } from '../today/berlin.js';
import { addDays, feedbackBlocked, laterDate } from './feedback-prepare.js';
import { type WaveScope, WavesService } from './waves.service.js';

// AK-01 (K2-f.2, E-K2-40, T2-I28): Eine in Kurz prüfen übernommene Welle liegt bereit. Die
// Feedback-Seite zeigt sie mit Art, Fragen, Personen beider Seiten, Frist und Mail-Vorschau;
// „Freigeben“ geht nur mit Token (Werkzeug feedback.release, bindend gegenüber dem Lieferanten) und
// legt die Welle mit den Einladungen an. Bis dahin steht ein Fokus-Thema in Heute.

export const releaseTool = 'feedback.release';

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });

type Locale = 'de' | 'en';

type DraftRow = {
  id: string;
  status: 'draft' | 'accepted';
  created_by: string;
  content: string;
};

/** Einladung, wie sie hinausgeht: Betreff und Text der Vorlage survey (QS-01) */
export function mailPreview(
  content: FeedbackWaveDraftContent,
  names: { buyer: string; supplier: string },
  locale: Locale,
): { subject: string; text: string } {
  const deadline = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'de-DE', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${content.dueDate}T00:00:00Z`));
  const supplier = content.participants.find((entry) => entry.side === 'supplier' && entry.name);
  // Jede Person bekommt einen eigenen Link; die Vorschau zeigt statt einer Adresse einen Platzhalter
  const path = '/umfrage/persoenlicher-link-je-person';
  const placeholder =
    locale === 'en' ? '‹personal link per person›' : '‹persönlicher Link je Person›';
  const rendered = renderEmail(
    {
      template: 'survey',
      locale,
      ...(supplier?.name ? { firstName: supplier.name.split(' ')[0] } : {}),
      title: `${names.buyer} · ${names.supplier}`,
      deadline,
      link: path,
    },
    env.WEB_APP_URL,
  );
  return {
    subject: rendered.subject,
    text: rendered.text.replace(buildEmailLink(env.WEB_APP_URL, path), placeholder),
  };
}

/** Vorschau eines Entwurfs für Kurz prüfen und die Feedback-Seite */
export function wavePreview(
  draft: { id: string; status: 'draft' | 'accepted' },
  content: FeedbackWaveDraftContent,
  names: { buyer: string; supplier: string },
  locale: Locale,
): FeedbackWavePreview {
  const label = (entry: { name: string | null; email: string }) => entry.name ?? entry.email;
  return feedbackWavePreviewSchema.parse({
    draftId: draft.id,
    kind: content.kind,
    name: content.name,
    dueDate: content.dueDate,
    sendBy: content.sendBy,
    occasion: content.occasion,
    questions: content.questions.map((question) => ({
      key: question.key,
      labelDe: question.textDe,
      labelEn: question.textEn,
    })),
    participants: {
      buyer: content.participants.filter((entry) => entry.side === 'buyer').map(label),
      supplier: content.participants.filter((entry) => entry.side === 'supplier').map(label),
    },
    mail: mailPreview(content, names, locale),
    ready: draft.status === 'accepted',
  });
}

@Injectable()
export class FeedbackReleaseService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(WavesService) private readonly waves: WavesService,
    @Inject(AccountStore) private readonly accounts: AccountStore,
  ) {}

  /** Offener (eigener) oder bereitliegender Entwurf einer Beziehung, der neueste */
  async current(tx: TenantTransaction, scope: WaveScope): Promise<DraftRow | null> {
    const [row] = (
      await tx.execute<DraftRow>(sql`
        select d.id, d.status, d.created_by, d.content from ai_draft d
        where d.org_id = ${scope.orgId} and d.relationship_id = ${scope.relationshipId}
          and d.kind = 'feedback_wave' and d.object_type <> 'survey_wave'
          and (d.status = 'accepted' or (d.status = 'draft' and d.created_by = ${scope.auth.userId}))
        order by (d.status = 'accepted') desc, d.created_at desc limit 1`)
    ).rows;
    return row ?? null;
  }

  /** Vorbereitete Welle für die Feedback-Seite (E-K2-40) */
  async prepared(scope: WaveScope) {
    const row = await this.current(scope.tx, scope);
    if (!row) return null;
    const content = feedbackWaveDraftContentSchema.parse(JSON.parse(row.content));
    const locale = await this.accounts.localeOf(scope.auth.userId);
    const lead = this.waves.canLead(scope);
    return {
      ...wavePreview(row, content, scope.names, locale === 'en' ? 'en' : 'de'),
      canRelease: lead && row.status === 'accepted',
      review: row.status === 'draft' ? `/kurz-pruefen?entwurf=${row.id}` : null,
      adjust: lead
        ? `/lieferanten/${scope.relationshipId}/beziehung/feedback/neu?entwurf=${row.id}`
        : null,
    };
  }

  /**
   * „Nächste Welle“ nach der Regel (E-K2-39): der nächste QBR bzw. JBP mehr als 3 Wochen entfernt,
   * vor dem Reziproq eine Welle vorbereiten würde; ab dem Tag 6 Wochen davor.
   */
  async nextWave(scope: WaveScope) {
    const today = berlinDate(currentTime());
    const meetings = (
      await scope.tx.execute<{
        id: string;
        title: string;
        starts_at: Date | string;
        type: 'quarterly_review' | 'jbp';
      }>(sql`
        select m.id, m.title, m.starts_at, m.type from meeting m
        where m.relationship_id = ${scope.relationshipId}
          and m.type in ('quarterly_review', 'jbp') and m.status = 'planned'
          and (m.starts_at at time zone 'Europe/Berlin')::date
            between ${addDays(today, feedbackWaveLatestDays)}::date and ${addDays(today, 400)}::date
        order by m.starts_at, m.id limit 5`)
    ).rows;
    for (const meeting of meetings) {
      const kind: SurveyKind = meeting.type === 'jbp' ? 'annual' : 'pulse';
      const day = berlinDate(new Date(meeting.starts_at));
      const blocked = await feedbackBlocked(scope.tx, {
        orgId: scope.orgId,
        relationshipId: scope.relationshipId,
        kind,
        reference: day,
        meetingId: meeting.id,
      });
      if (blocked) continue;
      const from = laterDate(addDays(day, -feedbackWaveEarliestDays), today);
      return {
        kind,
        name: feedbackWaveName(kind, from),
        occasion: { title: meeting.title, startsAt: new Date(meeting.starts_at).toISOString() },
        from,
      };
    }
    return null;
  }

  token(auth: AuthContext, relationshipId: string) {
    return this.waves.buyer(auth, relationshipId, async (scope) => {
      if (!this.waves.canLead(scope)) throw forbidden();
      return {
        release: await issueConfirmToken(scope.tx, {
          orgId: scope.orgId,
          userId: auth.userId,
          purpose: releaseTool,
          objectType: 'relationship',
          objectId: relationshipId,
        }),
      };
    });
  }

  /**
   * Freigeben (E-K2-40): nur mit Token. Legt die Welle aus dem bereitliegenden Entwurf an, schickt
   * die Einladungen an beide Seiten und hängt den Entwurf an die Welle.
   */
  release(auth: AuthContext, relationshipId: string, input: ReleaseFeedbackWave) {
    return this.waves.buyer(auth, relationshipId, async (scope) => {
      if (!this.waves.canLead(scope)) throw forbidden();
      const { tx } = scope;
      if (
        !(await consumeConfirmToken(tx, input.token, releaseTool, 'relationship', relationshipId))
      ) {
        throw new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
      }
      const [row] = (
        await tx.execute<DraftRow & { object_type: string }>(sql`
          select d.id, d.status, d.created_by, d.content, d.object_type from ai_draft d
          where d.id = ${input.draftId} and d.org_id = ${scope.orgId}
            and d.relationship_id = ${relationshipId} and d.kind = 'feedback_wave'`)
      ).rows;
      if (!row) throw new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
      if (row.status !== 'accepted' || row.object_type === 'survey_wave') {
        throw new ConflictException({ statusCode: 409, code: 'nicht_bereit' });
      }
      const content = feedbackWaveDraftContentSchema.parse(JSON.parse(row.content));
      if (content.dueDate < berlinDate(currentTime())) {
        throw new BadRequestException({ statusCode: 400, code: 'frist_vergangen' });
      }
      const detail = await this.waves.start(
        scope,
        {
          kind: content.kind,
          dueDate: content.dueDate,
          participants: content.participants.map(({ source: _source, ...entry }) => entry),
        },
        { preparedBy: 'reziproq' },
      );
      await this.waves.markReleased(scope, row.id, detail.wave.id, false);
      return { waveId: detail.wave.id };
    });
  }

  /**
   * Heute (E-K2-40): Wer eine Welle in Kurz prüfen übernommen hat, sieht „<Welle> freigeben“, bis sie
   * freigegeben ist. Frist ist der Tag, bis zu dem zwei Wochen zum Antworten bleiben.
   */
  async dueItems(auth: AuthContext): Promise<DueItem[]> {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'feedback.verwalten')) return [];
    const rows = await this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) =>
        (
          await tx.execute<{
            id: string;
            relationship_id: string;
            content: string;
            supplier: string;
          }>(sql`
            select d.id, d.relationship_id, d.content,
              coalesce(rs.display_name, o.name) as supplier
            from ai_draft d
            join relationship r on r.id = d.relationship_id
            join organization o on o.id = r.supplier_org_id
            left join relationship_side rs on rs.relationship_id = r.id
              and rs.org_id = ${organization.id}
            where d.org_id = ${organization.id} and d.kind = 'feedback_wave'
              and d.status = 'accepted' and d.object_type <> 'survey_wave'
              and d.decided_by = ${auth.userId} and r.status = 'active'
            order by d.created_at, d.id`)
        ).rows,
      { readOnly: true },
    );
    return rows.map((row) => {
      const content = feedbackWaveDraftContentSchema.parse(JSON.parse(row.content));
      return {
        id: row.id,
        kind: 'feedback_release' as const,
        supplier: row.supplier,
        detail: `${content.name} freigeben`,
        dueDate: content.sendBy,
        href: `/beziehungen/${row.relationship_id}/feedback`,
        relationshipId: row.relationship_id,
      };
    });
  }
}
