import { createHash, randomUUID } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  auditedChange,
  auditedObject,
  currentTime,
  eq,
  inArray,
  schema,
  sql,
} from '@reziproq/db';
import {
  type MeetingDocument,
  type MeetingDocuments,
  maxDocumentBytes,
  meetingDocumentsSchema,
  meetingHref,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import { FILE_STORE, type FileStore } from '../../common/file-store.js';
import { actorOf } from '../audit/actor.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { type MeetingScope, MeetingsService } from '../meetings/meetings.service.js';
import { prefixQuery } from '../search/search.js';
import { berlinDate } from '../today/berlin.js';
import { bestAgendaItem } from './assign-open.js';
import { type DocumentText, DocumentTooLarge, documentText } from './document-text.js';

// KI-18 schlank (K3-d.1, E-K3-23): Unterlagen zu einem Termin hochladen, lesen, einem Punkt
// zuordnen und durchsuchen. Die Datei bleibt unverändert in der Ablage; ihr Text steht je Seite oder
// Folie mit Fundstelle in document_page. Lesen und Schreiben laufen in der Mandanten-Session der
// Person; ob sie die Datei sehen darf, entscheidet die Zeilensicherheit des Termins.

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const conflict = (code: string) => new ConflictException({ statusCode: 409, code });

/** Verlauf: welche Unterlage, welcher Punkt; ohne Inhalt */
export const documentAudit = auditedObject({
  type: 'document',
  visibility: 'internal',
  fields: ['title', 'agenda_position'],
});

export interface UploadedFile {
  originalname: string;
  buffer: Buffer;
}

/** Wer hochlädt und wie die Datei zugeordnet wird */
interface StoreInput {
  scope: MeetingScope;
  meetingId: string;
  fileName: string;
  bytes: Buffer;
  parsed: DocumentText;
  /** Punkt von Hand oder aus der Anfrage; ohne ordnet Reziproq zu */
  agendaItemId: string | null;
  contributionId: string | null;
}

/** Eine Fundstelle aus Unterlagen für Frag Reziproq */
export interface DocumentHit {
  titel: string;
  datei: string;
  fundstelle: string;
  auszug: string;
  termin: string;
  punkt: string | null;
  link: string;
}

/** Dateiname ohne Pfad und Steuerzeichen, höchstens 200 Zeichen */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  // biome-ignore lint/suspicious/noControlCharactersInRegex: Steuerzeichen gezielt entfernen
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return (cleaned || 'Unterlage').slice(0, 200);
}

/** Titel aus der ersten Seite, sonst aus dem Dateinamen */
export function titleOf(fileName: string, parsed: DocumentText): string {
  const first = parsed.pages.find((page) => !page.hidden && page.title)?.title;
  const fromName = fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');
  return (first ?? fromName).trim().slice(0, 200) || 'Unterlage';
}

@Injectable()
export class DocumentsService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(MeetingsService) private readonly meetings: MeetingsService,
    @Inject(FILE_STORE) private readonly files: FileStore,
  ) {}

  /** Unterlagen eines Termins mit Punkt, Seiten und ersetzten Schriften */
  list(auth: AuthContext, relationshipId: string, meetingId: string): Promise<MeetingDocuments> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      await this.meetingIn(scope, meetingId);
      return this.state(scope, meetingId);
    });
  }

  /** Hochladen (Käufer): lesen, zuordnen, ablegen */
  async upload(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    file: UploadedFile | undefined,
    agendaItemId: string | null,
  ): Promise<MeetingDocuments> {
    const parsed = await readUpload(file);
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      if (!scope.canEdit || !can(auth, 'termine.bearbeiten')) throw forbidden();
      await this.meetingIn(scope, meetingId);
      await this.store({
        scope,
        meetingId,
        fileName: safeFileName(file?.originalname ?? ''),
        bytes: file?.buffer ?? Buffer.alloc(0),
        parsed,
        agendaItemId,
        contributionId: null,
      });
      return this.state(scope, meetingId);
    });
  }

  /**
   * Lieferant (E-K3-26): die geteilten Unterlagen des Termins auf seiner Terminseite. Die
   * Zeilensicherheit zeigt ihm nur Geteiltes; interne Unterlagen des Käufers sieht er nie.
   */
  listForSupplier(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
  ): Promise<MeetingDocuments> {
    return this.meetings.supplier(auth, relationshipId, async (scope) => {
      await this.meetingIn(scope, meetingId);
      return this.state(scope, meetingId);
    });
  }

  /**
   * Lieferant mit Konto lädt hoch (E-K3-26, Drehbuch K3 Schritt 4): geteilt, im Besitz seiner
   * Organisation; Reziproq ordnet zu und setzt seinen Beitrag zum Punkt auf „liegt vor“.
   */
  async uploadForSupplier(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    file: UploadedFile | undefined,
  ): Promise<MeetingDocuments> {
    const parsed = await readUpload(file);
    return this.meetings.supplier(auth, relationshipId, async (scope) => {
      if (!scope.canEdit) throw forbidden();
      await this.meetingIn(scope, meetingId);
      await this.store({
        scope,
        meetingId,
        fileName: safeFileName(file?.originalname ?? ''),
        bytes: file?.buffer ?? Buffer.alloc(0),
        parsed,
        agendaItemId: null,
        contributionId: null,
      });
      return this.state(scope, meetingId);
    });
  }

  /** Umhängen: anderer Punkt oder keiner; danach gilt die Wahl der Person */
  assign(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    documentId: string,
    agendaItemId: string | null,
  ): Promise<MeetingDocuments> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      if (!scope.canEdit || !can(auth, 'termine.bearbeiten')) throw forbidden();
      await this.meetingIn(scope, meetingId);
      const row = await this.documentIn(scope, meetingId, documentId);
      const position = agendaItemId ? await this.positionOf(scope, meetingId, agendaItemId) : null;
      const before = await this.positionOf(scope, meetingId, row.agendaItemId);
      const actor = await actorOf(scope.tx, auth, scope.orgId);
      await auditedChange(scope.tx, actor, documentAudit, async () => {
        await scope.tx
          .update(schema.document)
          .set({ agendaItemId, assignedBy: agendaItemId ? 'human' : null })
          .where(eq(schema.document.id, documentId));
        return {
          objectId: documentId,
          relationshipId: scope.relationshipId,
          action: 'updated' as const,
          before: { agenda_position: before },
          after: { agenda_position: position },
          result: undefined,
        };
      });
      await this.linkContribution(scope, documentId, agendaItemId, row.title);
      return this.state(scope, meetingId);
    });
  }

  /** Entfernen: Zeile, Seiten und Datei; Beiträge des Lieferanten bleiben (geteilt) */
  remove(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    documentId: string,
  ): Promise<MeetingDocuments> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      if (!scope.canEdit || !can(auth, 'termine.bearbeiten')) throw forbidden();
      await this.meetingIn(scope, meetingId);
      const row = await this.documentIn(scope, meetingId, documentId);
      if (row.visibility === 'shared') throw conflict('geteilt');
      const actor = await actorOf(scope.tx, auth, scope.orgId);
      await auditedChange(scope.tx, actor, documentAudit, async () => {
        await scope.tx.delete(schema.document).where(eq(schema.document.id, documentId));
        return {
          objectId: documentId,
          relationshipId: scope.relationshipId,
          action: 'ended' as const,
          before: { title: row.title },
          after: null,
          result: undefined,
        };
      });
      if (row.fileKey) await this.files.remove(row.fileKey);
      return this.state(scope, meetingId);
    });
  }

  /**
   * Legt eine gelesene Datei im Termin ab: Zeile, Seiten, Verlauf und die Datei selbst. Ohne Punkt
   * ordnet Reziproq zu (Code). Gibt die ID zurück.
   */
  async store(input: StoreInput): Promise<string> {
    const { scope, meetingId, parsed } = input;
    const id = randomUUID();
    const chosen = input.agendaItemId
      ? await this.positionOf(scope, meetingId, input.agendaItemId).then(() => input.agendaItemId)
      : null;
    const title = titleOf(input.fileName, parsed);
    const assigned = chosen ?? (await bestAgendaItem(scope.tx, meetingId, title, parsed.pages));
    const readable = parsed.pages.some((page) => page.text.trim() !== '' || page.title);
    // Der Lieferant teilt, was er hochlädt (E-K3-26); beim Käufer bleibt es intern
    const visibility = scope.side === 'supplier' ? ('shared' as const) : ('internal' as const);
    const actor = await actorOf(scope.tx, scope.auth, scope.orgId);
    const fileKey = `${scope.orgId}/unterlagen/${id}`;
    await auditedChange(scope.tx, actor, documentAudit, async () => {
      await scope.tx.insert(schema.document).values({
        id,
        relationshipId: scope.relationshipId,
        ownerOrgId: scope.orgId,
        visibility,
        meetingId,
        agendaItemId: assigned,
        contributionId: input.contributionId,
        assignedBy: chosen ? 'human' : assigned ? 'reziproq' : null,
        kind: parsed.kind,
        title,
        fileName: input.fileName,
        mime:
          parsed.kind === 'pdf'
            ? 'application/pdf'
            : 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        size: input.bytes.length,
        fileKey,
        fileHash: createHash('sha256').update(input.bytes).digest('hex'),
        pages: parsed.pages.length,
        status: readable ? 'ready' : 'unreadable',
        uploadedBy: scope.auth.userId,
        uploadedByName: actor.name,
        uploadedBySide: scope.side,
      });
      if (parsed.pages.length > 0) {
        await scope.tx.insert(schema.documentPage).values(
          parsed.pages.map((page) => ({
            relationshipId: scope.relationshipId,
            ownerOrgId: scope.orgId,
            visibility,
            documentId: id,
            page: page.page,
            title: page.title,
            text: page.text,
            hidden: page.hidden,
            fontsReplaced: page.fontsReplaced,
          })),
        );
      }
      return {
        objectId: id,
        relationshipId: scope.relationshipId,
        action: 'created' as const,
        before: null,
        after: {
          title,
          agenda_position: await this.positionOf(scope, meetingId, assigned),
        },
        result: undefined,
      };
    });
    if (!input.contributionId) await this.linkContribution(scope, id, assigned, title);
    // Zuletzt die Datei: Scheitert sie, rollt die Transaktion zurück
    await this.files.put(fileKey, input.bytes);
    return id;
  }

  /**
   * Beitrag aus einer Unterlage (BE-01 Schritt 1, E-K3-5, E-K3-26). Beim Lieferanten setzt die
   * Datenbank seinen Beitrag zum Punkt auf „liegt vor“ und ersetzt einen gefundenen; der Beitrag
   * gehört dem Käufer (app_beitrag_unterlage). Beim Käufer gilt eine Datei nur für die eigene
   * offene Anfrage der Person, die hochlädt (Jonas Feld lädt den Bedarf 2028 hoch).
   */
  private async linkContribution(
    scope: MeetingScope,
    documentId: string,
    agendaItemId: string | null,
    title: string,
  ) {
    if (!agendaItemId) return;
    let contributionId: string | null = null;
    if (scope.side === 'supplier') {
      const [row] = (
        await scope.tx.execute<{ id: string | null }>(
          sql`select app_beitrag_unterlage(${documentId}::uuid) as id`,
        )
      ).rows;
      contributionId = row?.id ?? null;
    } else {
      const actor = await actorOf(scope.tx, scope.auth, scope.orgId);
      const now = currentTime();
      const [row] = await scope.tx
        .update(schema.contribution)
        .set({
          status: 'liegt_vor',
          foundRef: {
            objectType: 'document',
            objectId: documentId,
            title: `${title.slice(0, 160)} von ${actor.name}`,
          },
          foundAt: berlinDate(now),
          answeredAt: now,
        })
        .where(
          and(
            eq(schema.contribution.agendaItemId, agendaItemId),
            eq(schema.contribution.side, 'buyer'),
            eq(schema.contribution.personUserId, scope.auth.userId),
            inArray(schema.contribution.status, ['offen', 'angefragt', 'fehlt']),
          ),
        )
        .returning({ id: schema.contribution.id });
      contributionId = row?.id ?? null;
    }
    if (contributionId) {
      await scope.tx
        .update(schema.document)
        .set({ contributionId })
        .where(eq(schema.document.id, documentId));
    }
  }

  /** Was die Liste zeigt */
  async state(scope: MeetingScope, meetingId: string): Promise<MeetingDocuments> {
    const rows = await scope.tx.execute<{
      id: string;
      title: string;
      file_name: string;
      kind: 'pdf' | 'pptx';
      pages: number;
      shown: number;
      status: 'ready' | 'unreadable';
      uploaded_by_name: string;
      uploaded_by_side: 'buyer' | 'supplier';
      created_at: Date | string;
      visibility: string;
      agenda_item_id: string | null;
      position: number | null;
      agenda_title: string | null;
      assigned_by: 'reziproq' | 'human' | null;
      font_pages: number[];
    }>(sql`
      select d.id, d.title, d.file_name, d.kind, d.pages, d.status, d.uploaded_by_name,
        d.uploaded_by_side, d.created_at, d.visibility, d.agenda_item_id, a.position,
        a.title as agenda_title, d.assigned_by,
        (select count(*)::int from document_page p where p.document_id = d.id and not p.hidden)
          as shown,
        (select coalesce(array_agg(p.page order by p.page), '{}') from document_page p
          where p.document_id = d.id and not p.hidden and cardinality(p.fonts_replaced) > 0)
          as font_pages
      from document d
      left join meeting_agenda_item a on a.id = d.agenda_item_id
      where d.meeting_id = ${meetingId}
      order by d.created_at, d.id`);
    const agenda = await scope.tx
      .select({
        id: schema.meetingAgendaItem.id,
        position: schema.meetingAgendaItem.position,
        title: schema.meetingAgendaItem.title,
      })
      .from(schema.meetingAgendaItem)
      .where(eq(schema.meetingAgendaItem.meetingId, meetingId))
      .orderBy(asc(schema.meetingAgendaItem.position));
    return meetingDocumentsSchema.parse({
      canUpload: scope.canEdit && can(scope.auth, 'termine.bearbeiten'),
      documents: rows.rows.map(
        (row): MeetingDocument => ({
          id: row.id,
          title: row.title,
          fileName: row.file_name,
          kind: row.kind,
          pages: row.pages,
          shownPages: row.shown,
          status: row.status,
          uploadedByName: row.uploaded_by_name,
          uploadedBySide: row.uploaded_by_side,
          uploadedAt: new Date(row.created_at).toISOString(),
          shared: row.visibility === 'shared',
          agendaItemId: row.agenda_item_id,
          agendaPosition: row.position,
          agendaTitle: row.agenda_title,
          assignedBy: row.assigned_by,
          fontPages: row.font_pages,
        }),
      ),
      agenda,
    });
  }

  /**
   * Frag Reziproq (T3-07): Fundstellen in Unterlagen, die die Person sehen darf, mit Seite oder
   * Folie und einem Auszug. Nur auf der Käuferseite; die Zeilensicherheit filtert je Beziehung.
   */
  async search(auth: AuthContext, query: string): Promise<DocumentHit[]> {
    const organization = auth.organization;
    const words = prefixQuery(query);
    if (!organization?.buyer || !words || !can(auth, 'termine.sehen')) return [];
    return this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) => {
        const rows = await tx.execute<{
          page: number;
          kind: 'pdf' | 'pptx';
          title: string;
          file_name: string;
          meeting_id: string;
          meeting_title: string;
          position: number | null;
          agenda_title: string | null;
          excerpt: string;
        }>(sql`
          select p.page, d.kind, d.title, d.file_name, d.meeting_id, m.title as meeting_title,
            a.position, a.title as agenda_title,
            ts_headline('german', coalesce(p.title, '') || ' ' || p.text,
              to_tsquery('german', ${words}),
              'StartSel=«, StopSel=», MaxWords=30, MinWords=12, MaxFragments=1') as excerpt
          from document_page p
          join document d on d.id = p.document_id
          join meeting m on m.id = d.meeting_id
          left join meeting_agenda_item a on a.id = d.agenda_item_id
          where not p.hidden and d.status = 'ready'
            and to_tsvector('german', coalesce(p.title, '') || ' ' || p.text)
              @@ to_tsquery('german', ${words})
          order by ts_rank(to_tsvector('german', coalesce(p.title, '') || ' ' || p.text),
            to_tsquery('german', ${words})) desc, d.created_at desc, p.page
          limit 10`);
        return rows.rows.map((row) => ({
          titel: row.title,
          datei: row.file_name,
          fundstelle: `${row.kind === 'pptx' ? 'Folie' : 'Seite'} ${row.page}`,
          auszug: row.excerpt.slice(0, 400),
          termin: row.meeting_title,
          punkt: row.position ? `Punkt ${row.position} · ${row.agenda_title ?? ''}`.trim() : null,
          link: meetingHref(row.meeting_id, 'vorbereiten'),
        }));
      },
      { readOnly: true },
    );
  }

  private async meetingIn(scope: MeetingScope, meetingId: string) {
    const [row] = await scope.tx
      .select({ id: schema.meeting.id })
      .from(schema.meeting)
      .where(
        and(
          eq(schema.meeting.id, meetingId),
          eq(schema.meeting.relationshipId, scope.relationshipId),
        ),
      );
    if (!row) throw notFound();
  }

  private async documentIn(scope: MeetingScope, meetingId: string, documentId: string) {
    const [row] = await scope.tx
      .select()
      .from(schema.document)
      .where(and(eq(schema.document.id, documentId), eq(schema.document.meetingId, meetingId)));
    if (!row) throw notFound();
    return row;
  }

  /** Position eines Punktes dieses Termins; 404, wenn er nicht zum Termin gehört */
  private async positionOf(
    scope: MeetingScope,
    meetingId: string,
    agendaItemId: string | null,
  ): Promise<number | null> {
    if (!agendaItemId) return null;
    const [row] = await scope.tx
      .select({ position: schema.meetingAgendaItem.position })
      .from(schema.meetingAgendaItem)
      .where(
        and(
          eq(schema.meetingAgendaItem.id, agendaItemId),
          eq(schema.meetingAgendaItem.meetingId, meetingId),
        ),
      );
    if (!row) throw notFound();
    return row.position;
  }
}

/** Prüft und liest eine hochgeladene Datei; Fehler mit Code für die Oberfläche */
export async function readUpload(file: UploadedFile | undefined): Promise<DocumentText> {
  if (!file || file.buffer.length === 0) throw conflict('datei_fehlt');
  if (file.buffer.length > maxDocumentBytes) throw conflict('datei_zu_gross');
  let parsed: DocumentText | null;
  try {
    parsed = await documentText(file.buffer);
  } catch (error) {
    if (error instanceof DocumentTooLarge) throw conflict('datei_zu_gross');
    throw conflict('datei_unlesbar');
  }
  if (!parsed) throw conflict('format_nicht_unterstuetzt');
  return parsed;
}
