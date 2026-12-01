import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  auditedChange,
  auditedObject,
  currentTime,
  desc,
  eq,
  schema,
  sql,
  type TenantTransaction,
} from '@reziproq/db';
import {
  type DeckSharePreview,
  type DeckView,
  deckSharePreviewSchema,
  deckViewSchema,
  type ShareDeck,
  type SupplierDeckView,
  supplierDeckViewSchema,
  type UndoPayload,
} from '@reziproq/shared';
import { AccountStore, ActionDueStore, TenantDatabase } from '../../common/database.module.js';
import { inOrgClock } from '../../common/org-clock.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import { workerEnabled } from '../agents/worker-levels.js';
import { actorOf } from '../audit/actor.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { workerLevelForRelationship } from '../mandates/mandates.service.js';
import { type MeetingScope, MeetingsService } from '../meetings/meetings.service.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { recordDone } from '../today/erledigt.js';
import { draftDeck } from './deck-builder.js';
import { checkSlides, withoutHit } from './deck-check.js';

// DK-01 (K3-d.3, E-K3-3): Deck je Termin. Nach der Frist der Beiträge baut die Aufgabe „Deck bauen“
// auf Stufe Erledigen für die Person, die die Agenda freigegeben hat, einen Entwurf und hält ihn in
// Erledigt fest (rücknehmbar, solange niemand ihn geteilt hat). Von Hand baut eine Person neu; ein
// Entwurf wird dabei ersetzt, eine geteilte Fassung bleibt und es entsteht die nächste.

const systemUser = 'system:deck-build';
/** Werkzeug der Aufgabe „Deck bauen“, das gegenüber bindet (MA-01): Teilen nur mit Token */
export const deckShareTool = 'deck.share';
/** Verlauf: welche Fassung geteilt wurde, ohne Inhalt */
const deckAudit = auditedObject({
  type: 'deck',
  visibility: 'shared',
  fields: ['version', 'slide_count'],
});
const workerKey = 'deck_build';
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });

type DeckPayload = Extract<UndoPayload, { kind: 'deck_built' }>;

@Injectable()
export class DeckService {
  private readonly logger = new Logger(DeckService.name);

  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(MeetingsService) private readonly meetings: MeetingsService,
    @Inject(ActionDueStore) private readonly store: ActionDueStore,
    @Inject(AccountStore) private readonly accounts: AccountStore,
  ) {}

  /** Die jüngste eigene Fassung mit Folien; vor dem Bauen nur Termin und Frist */
  view(auth: AuthContext, relationshipId: string, meetingId: string): Promise<DeckView> {
    return this.meetings.buyer(auth, relationshipId, (scope) => this.viewIn(scope, meetingId));
  }

  /** Von Hand bauen oder neu bauen (Termine bearbeiten) */
  build(auth: AuthContext, relationshipId: string, meetingId: string): Promise<DeckView> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      if (!scope.canEdit || !can(auth, 'termine.bearbeiten')) throw forbidden();
      const meeting = await this.meetingIn(scope.tx, scope.relationshipId, meetingId);
      if (!meeting.agendaSharedAt) {
        throw new ConflictException({ statusCode: 409, code: 'agenda_nicht_geteilt' });
      }
      await this.buildIn(scope.tx, {
        meetingId,
        relationshipId: scope.relationshipId,
        orgId: scope.orgId,
        builtBy: auth.userId,
      });
      return this.viewIn(scope, meetingId);
    });
  }

  async viewIn(scope: MeetingScope, meetingId: string): Promise<DeckView> {
    const meeting = await this.meetingIn(scope.tx, scope.relationshipId, meetingId);
    const supplier = await supplierName(scope.tx, scope.relationshipId, scope.orgId);
    const [deck] = await scope.tx
      .select()
      .from(schema.deck)
      .where(and(eq(schema.deck.meetingId, meetingId), eq(schema.deck.visibility, 'internal')))
      .orderBy(desc(schema.deck.version))
      .limit(1);
    const slides = deck
      ? await scope.tx
          .select()
          .from(schema.slide)
          .where(eq(schema.slide.deckId, deck.id))
          .orderBy(asc(schema.slide.position))
      : [];
    const agenda = new Map(
      (
        await scope.tx
          .select({ id: schema.meetingAgendaItem.id, title: schema.meetingAgendaItem.title })
          .from(schema.meetingAgendaItem)
          .where(eq(schema.meetingAgendaItem.meetingId, meetingId))
      ).map((row) => [row.id, row.title]),
    );
    const documents = deck
      ? new Map(
          (
            await scope.tx
              .select({
                id: schema.document.id,
                fileName: schema.document.fileName,
                kind: schema.document.kind,
                pages: schema.document.pages,
                by: schema.document.uploadedByName,
              })
              .from(schema.document)
              .where(eq(schema.document.meetingId, meetingId))
          ).map((row) => [row.id, row]),
        )
      : new Map();
    return deckViewSchema.parse({
      meeting: {
        id: meeting.id,
        title: meeting.title,
        startsAt: meeting.startsAt.toISOString(),
        contributionsDue: meeting.contributionsDue?.toISOString() ?? null,
        supplier,
        relationshipId: scope.relationshipId,
      },
      canBuild:
        scope.canEdit && can(scope.auth, 'termine.bearbeiten') && meeting.agendaSharedAt !== null,
      deck: deck
        ? {
            id: deck.id,
            version: deck.version,
            status: deck.status,
            builtAt: deck.builtAt.toISOString(),
            builtByReziproq: deck.builtBy === systemUser,
            slideCount: deck.slideCount,
            uploadPages: deck.uploadPages,
            gaps: deck.gaps,
            contributions: deck.contributionCount,
            sharedAt: deck.sharedAt?.toISOString() ?? null,
            sharedBy: deck.sharedBy,
            slides: slideViews(slides, agenda, documents, true),
            // K3-d.4: beim Entwurf die Prüfung jetzt, beim Geteilten der Stand beim Teilen
            check:
              deck.status === 'draft'
                ? await checkSlides(scope.tx, {
                    meetingId,
                    relationshipId: scope.relationshipId,
                    slides,
                  })
                : deck.checkResult
                  ? {
                      ...(await checkSlides(scope.tx, {
                        meetingId,
                        relationshipId: scope.relationshipId,
                        slides,
                      })),
                      released: deck.checkResult.released,
                    }
                  : null,
          }
        : null,
    });
  }

  /**
   * Baut die Folien und legt die Fassung an. Ein Entwurf wird ersetzt (gleiche Fassung), nach einer
   * geteilten Fassung entsteht die nächste. Gibt die ID und die Zahlen zurück.
   */
  async buildIn(
    tx: TenantTransaction,
    input: { meetingId: string; relationshipId: string; orgId: string; builtBy: string },
  ) {
    const now = currentTime();
    const supplier = await supplierName(tx, input.relationshipId, input.orgId);
    const draft = await draftDeck(tx, { ...input, supplier, now });
    const decks = await tx
      .select({ id: schema.deck.id, version: schema.deck.version, status: schema.deck.status })
      .from(schema.deck)
      .where(
        and(eq(schema.deck.meetingId, input.meetingId), eq(schema.deck.visibility, 'internal')),
      )
      .orderBy(desc(schema.deck.version));
    const latest = decks[0];
    let version = 1;
    if (latest?.status === 'draft') {
      version = latest.version;
      await tx.delete(schema.deck).where(eq(schema.deck.id, latest.id));
    } else if (latest) {
      version = latest.version + 1;
    }
    const [deck] = await tx
      .insert(schema.deck)
      .values({
        relationshipId: input.relationshipId,
        ownerOrgId: input.orgId,
        visibility: 'internal',
        meetingId: input.meetingId,
        version,
        status: 'draft',
        builtAt: now,
        builtBy: input.builtBy,
        slideCount: draft.slides.length,
        uploadPages: draft.uploadPages,
        gaps: draft.gaps,
        contributionCount: draft.contributions,
      })
      .returning({ id: schema.deck.id });
    if (!deck) throw new Error('Deck nicht angelegt');
    await tx.insert(schema.slide).values(
      draft.slides.map((slide, index) => ({
        relationshipId: input.relationshipId,
        ownerOrgId: input.orgId,
        visibility: 'internal' as const,
        deckId: deck.id,
        position: index + 1,
        ...slide,
      })),
    );
    return { id: deck.id, slides: draft.slides.length, gaps: draft.gaps };
  }

  /**
   * Aufgabe „Deck bauen“ (DK-01 Schritt 1): Termine nach der Frist der Beiträge mit geteilter Agenda
   * und ohne Deck. Im Betrieb alle 15 Minuten, in der Demo an jedem Haltepunkt der Uhr (wie das
   * Briefing). Gibt die Zahl gebauter Decks zurück.
   */
  async runDue(organizationIds?: string[], now?: Date): Promise<number> {
    const organizations = organizationIds ?? (await this.store.hintOrganizations());
    let built = 0;
    for (const orgId of organizations) {
      built += await inOrgClock(this.accounts, orgId, async () => {
        const at = now ?? currentTime();
        const due = await this.tenant.run(
          { userId: systemUser, organizationId: orgId },
          async (tx) => {
            if (!(await workerEnabled(tx, orgId, workerKey))) return [];
            return (
              await tx.execute<{
                id: string;
                relationship_id: string;
                title: string;
                person: string | null;
              }>(sql`
                select m.id, m.relationship_id, m.title,
                  coalesce(
                    (select c.requested_by from contribution c
                      where c.meeting_id = m.id and c.requested_by is not null
                      order by c.requested_at limit 1),
                    (select u.id from app_user u where u.id = m.created_by)) as person
                from meeting m
                join relationship r on r.id = m.relationship_id
                  and r.buyer_org_id = ${orgId} and r.status = 'active'
                where m.status = 'planned' and m.agenda_shared_at is not null
                  and m.contributions_due is not null
                  and m.contributions_due <= ${at.toISOString()}::timestamptz
                  and m.starts_at > ${at.toISOString()}::timestamptz
                  and not exists (select 1 from deck d where d.meeting_id = m.id)
                order by m.starts_at`)
            ).rows;
          },
          { readOnly: true },
        );
        let count = 0;
        for (const meeting of due) {
          if (!meeting.person) continue;
          const person = meeting.person;
          try {
            const level = await this.tenant.run(
              { userId: person, organizationId: orgId },
              (tx) =>
                workerLevelForRelationship(
                  tx,
                  { orgId, userId: person },
                  workerKey,
                  meeting.relationship_id,
                ),
              { readOnly: true },
            );
            if (level !== 'do') continue;
            await this.tenant.run({ userId: person, organizationId: orgId }, async (tx) => {
              const deck = await this.buildIn(tx, {
                meetingId: meeting.id,
                relationshipId: meeting.relationship_id,
                orgId,
                builtBy: systemUser,
              });
              await recordDone(tx, {
                orgId,
                userId: person,
                workerKey,
                relationshipId: meeting.relationship_id,
                contextType: 'meeting',
                contextId: meeting.id,
                undo: {
                  kind: 'deck_built',
                  deckId: deck.id,
                  meetingId: meeting.id,
                  meetingTitle: meeting.title,
                  relationshipId: meeting.relationship_id,
                  slides: deck.slides,
                  gaps: deck.gaps,
                },
              });
            });
            count += 1;
          } catch (error) {
            this.logger.warn(
              `Deck bauen ${meeting.id}: ${error instanceof Error ? error.message : 'Fehler'}`,
            );
          }
        }
        return count;
      });
    }
    return built;
  }

  /** K3-d.4: Treffer entfernen, im Entwurf; die Folie verliert die Zeile, Aussage oder Quelle */
  removeHits(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    keys: string[],
  ): Promise<DeckView> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      if (!scope.canEdit || !can(auth, 'termine.bearbeiten')) throw forbidden();
      const deck = await this.draftIn(scope.tx, meetingId);
      const slides = await this.slidesOf(scope.tx, deck.id);
      // Von hinten nach vorne, damit die Stellen der übrigen Treffer gleich bleiben
      const parsed = keys
        .map((key) => key.split(':'))
        .filter((parts) => parts.length === 4)
        .sort((a, b) => Number(b[2]) - Number(a[2]));
      for (const [slideId, field, index] of parsed) {
        const slide = slides.find((entry) => entry.id === slideId);
        if (!slide) throw notFound();
        const change = withoutHit(slide, field ?? '', Number(index));
        Object.assign(slide, change);
        await scope.tx.update(schema.slide).set(change).where(eq(schema.slide.id, slide.id));
      }
      return this.viewIn(scope, meetingId);
    });
  }

  /** „So teilen“: Token, Fassung und Prüfung (DK-01 Schritt 3 und 4) */
  sharePreview(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
  ): Promise<DeckSharePreview> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      if (!scope.canEdit || !can(auth, 'termine.bearbeiten')) throw forbidden();
      const deck = await this.draftIn(scope.tx, meetingId);
      const slides = await this.slidesOf(scope.tx, deck.id);
      const token = await issueConfirmToken(scope.tx, {
        orgId: scope.orgId,
        userId: auth.userId,
        purpose: deckShareTool,
        objectType: 'deck',
        objectId: deck.id,
      });
      return deckSharePreviewSchema.parse({
        token,
        version: deck.version,
        slides: slides.length,
        check: await checkSlides(scope.tx, {
          meetingId,
          relationshipId: scope.relationshipId,
          slides,
        }),
      });
    });
  }

  /**
   * Teilen (DK-01 Schritt 4, T3-09): nur mit dem Token eines Menschen und wenn jeder Treffer entfernt
   * oder bewusst freigegeben ist. Geteilt wird eine Kopie der Fassung ohne Sprechernotizen; der
   * Entwurf wird zur geteilten Fassung, spätere Änderungen sind eine neue.
   */
  share(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    input: ShareDeck,
  ): Promise<DeckView> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      if (!scope.canEdit || !can(auth, 'termine.bearbeiten')) throw forbidden();
      const deck = await this.draftIn(scope.tx, meetingId);
      const used = await consumeConfirmToken(scope.tx, input.token, deckShareTool, 'deck', deck.id);
      if (!used) throw new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
      const slides = await this.slidesOf(scope.tx, deck.id);
      const check = await checkSlides(scope.tx, {
        meetingId,
        relationshipId: scope.relationshipId,
        slides,
      });
      const open = check.hits.filter((hit) => !input.released.includes(hit.key));
      if (open.length > 0) {
        throw new ConflictException({
          statusCode: 409,
          code: 'treffer_offen',
          hits: open.map((hit) => hit.key),
        });
      }
      const now = currentTime();
      const checkResult = {
        checkedAt: now.toISOString(),
        hits: check.hits.map((hit) => ({
          key: hit.key,
          position: hit.position,
          kind: hit.kind,
          text: hit.text,
        })),
        released: check.hits.map((hit) => hit.key),
      };
      const actor = await actorOf(scope.tx, auth, scope.orgId);
      await auditedChange(scope.tx, actor, deckAudit, async () => {
        const [copy] = await scope.tx
          .insert(schema.deck)
          .values({
            relationshipId: scope.relationshipId,
            ownerOrgId: scope.orgId,
            visibility: 'shared',
            meetingId,
            version: deck.version,
            status: 'shared',
            builtAt: deck.builtAt,
            builtBy: deck.builtBy,
            slideCount: deck.slideCount,
            uploadPages: deck.uploadPages,
            gaps: deck.gaps,
            contributionCount: deck.contributionCount,
            sharedAt: now,
            sharedBy: auth.userId,
          })
          .returning({ id: schema.deck.id });
        if (!copy) throw new Error('Geteilte Fassung nicht angelegt');
        await scope.tx.insert(schema.slide).values(
          slides.map((slide) => ({
            relationshipId: slide.relationshipId,
            ownerOrgId: slide.ownerOrgId,
            visibility: 'shared' as const,
            deckId: copy.id,
            position: slide.position,
            agendaItemId: slide.agendaItemId,
            agendaPosition: slide.agendaPosition,
            kind: slide.kind,
            side: slide.side,
            title: slide.title,
            claim: slide.claim,
            lines: slide.lines,
            sources: slide.sources,
            chart: slide.chart,
            gap: slide.gap,
            gapPerson: slide.gapPerson,
            documentId: slide.documentId,
            uploadPages: slide.uploadPages,
            // DK-01: Die geteilte Fassung hat keine Sprechernotizen
            speakerNote: null,
          })),
        );
        await scope.tx
          .update(schema.deck)
          .set({ status: 'shared', sharedAt: now, sharedBy: auth.userId, checkResult })
          .where(eq(schema.deck.id, deck.id));
        return {
          objectId: copy.id,
          relationshipId: scope.relationshipId,
          action: 'shared' as const,
          before: null,
          after: { version: deck.version, slide_count: deck.slideCount },
          result: undefined,
        };
      });
      return this.viewIn(scope, meetingId);
    });
  }

  /** E-K3-25: der Lieferant sieht die zuletzt geteilte Fassung, ohne Sprechernotizen */
  supplierView(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
  ): Promise<SupplierDeckView> {
    return this.meetings.supplier(auth, relationshipId, async (scope) => {
      await this.meetingIn(scope.tx, scope.relationshipId, meetingId);
      return supplierDeckViewSchema.parse({ deck: await this.sharedDeckIn(scope.tx, meetingId) });
    });
  }

  /**
   * Die zuletzt geteilte Fassung ohne Sprechernotizen: beim Lieferanten (E-K3-25) und auf dem
   * geteilten Bildschirm im Termin (K3-e.2, E-K3-28)
   */
  async sharedDeckIn(tx: TenantTransaction, meetingId: string) {
    const [deck] = await tx
      .select()
      .from(schema.deck)
      .where(and(eq(schema.deck.meetingId, meetingId), eq(schema.deck.visibility, 'shared')))
      .orderBy(desc(schema.deck.version))
      .limit(1);
    if (!deck) return null;
    const slides = await this.slidesOf(tx, deck.id);
    const agenda = new Map(
      (
        await tx
          .select({ id: schema.meetingAgendaItem.id, title: schema.meetingAgendaItem.title })
          .from(schema.meetingAgendaItem)
          .where(eq(schema.meetingAgendaItem.meetingId, meetingId))
      ).map((row) => [row.id, row.title]),
    );
    const documents = new Map(
      (
        await tx
          .select({
            id: schema.document.id,
            fileName: schema.document.fileName,
            kind: schema.document.kind,
            pages: schema.document.pages,
            by: schema.document.uploadedByName,
          })
          .from(schema.document)
          .where(eq(schema.document.meetingId, meetingId))
      ).map((row) => [row.id, row]),
    );
    return {
      version: deck.version,
      sharedAt: (deck.sharedAt ?? deck.builtAt).toISOString(),
      slides: slideViews(slides, agenda, documents, false),
    };
  }

  /** Der eigene Entwurf eines Termins; 409, wenn es keinen gibt (geteilt oder nie gebaut) */
  private async draftIn(tx: TenantTransaction, meetingId: string) {
    const [deck] = await tx
      .select()
      .from(schema.deck)
      .where(
        and(
          eq(schema.deck.meetingId, meetingId),
          eq(schema.deck.visibility, 'internal'),
          eq(schema.deck.status, 'draft'),
        ),
      )
      .orderBy(desc(schema.deck.version))
      .limit(1);
    if (!deck) throw new ConflictException({ statusCode: 409, code: 'kein_entwurf' });
    return deck;
  }

  private slidesOf(tx: TenantTransaction, deckId: string) {
    return tx
      .select()
      .from(schema.slide)
      .where(eq(schema.slide.deckId, deckId))
      .orderBy(asc(schema.slide.position));
  }

  private async meetingIn(tx: TenantTransaction, relationshipId: string, meetingId: string) {
    const [row] = await tx
      .select()
      .from(schema.meeting)
      .where(
        and(eq(schema.meeting.id, meetingId), eq(schema.meeting.relationshipId, relationshipId)),
      );
    if (!row) throw notFound();
    return row;
  }
}

/** Name des Lieferanten aus Sicht des Käufers (eigener Anzeigename, sonst Organisation) */
async function supplierName(tx: TenantTransaction, relationshipId: string, orgId: string) {
  const [row] = (
    await tx.execute<{ name: string }>(sql`
      select coalesce(s.display_name, o.name) as name
      from relationship r
      join organization o on o.id = r.supplier_org_id
      left join relationship_side s on s.relationship_id = r.id and s.org_id = ${orgId}
      where r.id = ${relationshipId}`)
  ).rows;
  return row?.name ?? '';
}

type SlideRow = typeof schema.slide.$inferSelect;
type DocumentInfo = { fileName: string; kind: 'pdf' | 'pptx'; pages: number; by: string };

/** Folien für die Ansicht; ohne Sprechernotiz für den Lieferanten (E-K3-25) */
function slideViews(
  slides: SlideRow[],
  agenda: Map<string, string>,
  documents: Map<string, DocumentInfo>,
  withNotes: boolean,
) {
  return slides.map((slide, index) => {
    const document = slide.documentId ? documents.get(slide.documentId) : undefined;
    return {
      id: slide.id,
      position: index + 1,
      kind: slide.kind,
      side: slide.side,
      agendaPosition: slide.agendaPosition,
      agendaItemId: slide.agendaItemId,
      agendaTitle: slide.agendaItemId ? (agenda.get(slide.agendaItemId) ?? null) : null,
      title: slide.title,
      claim: slide.claim,
      lines: slide.lines,
      sources: slide.sources.map((source) => ({ title: source.title, date: source.date })),
      chart: slide.chart,
      gap: slide.gap,
      gapPerson: slide.gapPerson,
      upload:
        slide.kind === 'upload'
          ? {
              fileName: document?.fileName ?? slide.sources[0]?.title ?? slide.title,
              kind: document?.kind ?? ('pdf' as const),
              by: document?.by ?? '',
              pages: slide.uploadPages,
              totalPages: document?.pages ?? slide.uploadPages.length,
            }
          : null,
      speakerNote: withNotes ? slide.speakerNote : null,
    };
  });
}

/** Erledigt (HE-01 Dienst 3): ein gebautes Deck ist rücknehmbar, solange es Entwurf ist */
export async function deckUnchanged(tx: TenantTransaction, payload: DeckPayload) {
  const [deck] = await tx
    .select({ status: schema.deck.status })
    .from(schema.deck)
    .where(eq(schema.deck.id, payload.deckId));
  return deck?.status === 'draft';
}

export async function undoDeckBuilt(tx: TenantTransaction, payload: DeckPayload) {
  await tx
    .delete(schema.deck)
    .where(and(eq(schema.deck.id, payload.deckId), eq(schema.deck.status, 'draft')));
}
