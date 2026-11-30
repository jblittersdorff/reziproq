import { and, eq, isNull, schema, type TenantTransaction } from '@reziproq/db';
import { assignAgendaItem } from './document-assign.js';
import type { DocumentPageText } from './document-text.js';

// KI-18 schlank (K3-d.1, K3-d.2): Zuordnen im Code (DK-01 Schritt 2) mit den Punkten und Beiträgen,
// die die Session sieht. Die Agenda entsteht oft erst nach den Unterlagen (Übernehmen schreibt sie in
// den Termin, K3-b); dann ordnet Reziproq die noch offenen Unterlagen nach.

/** Bester Punkt der Agenda des Termins für eine Unterlage, sonst null */
export async function bestAgendaItem(
  tx: TenantTransaction,
  meetingId: string,
  title: string,
  pages: Pick<DocumentPageText, 'title' | 'text' | 'hidden'>[],
): Promise<string | null> {
  const items = await tx
    .select({
      id: schema.meetingAgendaItem.id,
      title: schema.meetingAgendaItem.title,
      detail: schema.meetingAgendaItem.detail,
    })
    .from(schema.meetingAgendaItem)
    .where(eq(schema.meetingAgendaItem.meetingId, meetingId));
  if (items.length === 0) return null;
  const contributions = await tx
    .select({
      agendaItemId: schema.contribution.agendaItemId,
      title: schema.contribution.title,
      question: schema.contribution.question,
    })
    .from(schema.contribution)
    .where(eq(schema.contribution.meetingId, meetingId));
  return assignAgendaItem(
    { title, pages },
    items.map((item) => ({
      ...item,
      contributions: contributions
        .filter((entry) => entry.agendaItemId === item.id)
        .flatMap((entry) => [entry.title, entry.question ?? '']),
    })),
  );
}

/**
 * Ordnet Unterlagen ohne Punkt und ohne Wahl einer Person zu, die die Session ändern darf (eigene
 * Organisation). Aufgerufen, wenn die Agenda in den Termin geschrieben wird.
 */
export async function assignOpenDocuments(
  tx: TenantTransaction,
  meetingId: string,
  orgId: string,
): Promise<number> {
  const open = await tx
    .select({ id: schema.document.id, title: schema.document.title })
    .from(schema.document)
    .where(
      and(
        eq(schema.document.meetingId, meetingId),
        eq(schema.document.ownerOrgId, orgId),
        isNull(schema.document.agendaItemId),
        isNull(schema.document.assignedBy),
      ),
    );
  let assigned = 0;
  for (const document of open) {
    const pages = await tx
      .select({
        title: schema.documentPage.title,
        text: schema.documentPage.text,
        hidden: schema.documentPage.hidden,
      })
      .from(schema.documentPage)
      .where(eq(schema.documentPage.documentId, document.id));
    const itemId = await bestAgendaItem(tx, meetingId, document.title, pages);
    if (!itemId) continue;
    await tx
      .update(schema.document)
      .set({ agendaItemId: itemId, assignedBy: 'reziproq' })
      .where(eq(schema.document.id, document.id));
    assigned += 1;
  }
  return assigned;
}
