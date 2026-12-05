import { randomUUID } from 'node:crypto';
import { currentTime, schema, sql, systemTime, type TenantTransaction } from '@reziproq/db';
import {
  authorLine,
  displayNameOf,
  levelRank,
  type RoutineReplyContent,
  routineHoldMinutes,
  routineReplyContentSchema,
  routineReplyOf,
  type UndoPayload,
  type WorkerLevel,
} from '@reziproq/shared';
import { workerLevelFor } from '../agents/worker-levels.js';
import { createBuyerDraft, ownDraftSource } from '../ai-drafts/evidence.js';
import { EmailService } from '../email/email.service.js';
import { recordDone } from '../today/erledigt.js';
import { fileSentMail } from './mail-sent.js';

// MA-01 Routineantworten, AU-01 (K5-f.3, E-K5-27): Nach dem Ablegen einer Mail des Lieferanten ohne
// Zusagen und ohne Bedingungen bestätigt Reziproq Empfang oder Termin. Auf Vorbereiten liegt die
// Antwort in Kurz prüfen; gesendet wird nur mit dem Knopf, gekennzeichnet „<Name>, vorbereitet mit
// Reziproq“. Auf Erledigen sendet Reziproq selbst, gekennzeichnet „Von Reziproq für <Organisation>“,
// nach 15 Minuten in der Ausgangspost; so lange nimmt Erledigt die Antwort zurück.

const emails = new EmailService();
const routineKey = 'routine_replies';

type ReplyKind = 'routine_receipt' | 'routine_meeting';

export interface RoutineMailInput {
  orgId: string;
  userId: string;
  relationshipId: string;
  mailId: string;
  mail: {
    fromEmail: string;
    fromName: string | null;
    subject: string;
    bodyText: string;
    attachments: readonly { fileName: string }[];
  };
}

/** Stufe der Person für Routineantworten, höchstens so hoch wie das Mandat der Beziehung (MD-01) */
async function levelIn(
  tx: TenantTransaction,
  input: { orgId: string; userId: string; relationshipId: string },
): Promise<WorkerLevel | null> {
  const own = await workerLevelFor(tx, input, routineKey);
  if (!own) return null;
  const [mandate] = (
    await tx.execute<{ cap: WorkerLevel | null }>(sql`
      select autonomy_caps ->> ${routineKey} as cap from mandate
      where relationship_id = ${input.relationshipId} and status = 'confirmed'
      order by version desc limit 1`)
  ).rows;
  const cap = mandate?.cap ?? null;
  return cap && levelRank(cap) < levelRank(own) ? cap : own;
}

async function personOf(tx: TenantTransaction, orgId: string, userId: string) {
  const [person] = (
    await tx.execute<{ name: string; email: string }>(sql`
      select name, email from app_user where id = ${userId}`)
  ).rows;
  const [organization] = (
    await tx.execute<{ name: string }>(sql`select name from organization where id = ${orgId}`)
  ).rows;
  return {
    name: person?.name ?? userId,
    email: person?.email ?? '',
    organization: displayNameOf(organization?.name ?? '').name,
  };
}

/** Die Mail an das Gegenüber in die Ausgangspost, mit der Kennzeichnung als letzter Zeile */
async function enqueueReply(
  tx: TenantTransaction,
  input: {
    orgId: string;
    relationshipId: string;
    draftId: string;
    content: RoutineReplyContent;
    sender: { name: string; email: string; organization: string };
    authorKind: 'mit_reziproq' | 'reziproq';
    sendAfter: Date | null;
    /** Wer sendet: die Person oder Reziproq für sie */
    actorUserId: string;
  },
): Promise<{ outboxEventId: string; sentMailId: string }> {
  const line = authorLine(input.authorKind, {
    person: input.sender.name,
    organization: input.sender.organization,
  });
  const mail = emails.prepare({
    template: 'mail_reply',
    locale: 'de',
    recipient: input.content.to,
    title: input.content.subject.slice(0, 140),
    message: `${input.content.text}${line ? `\n\n${line}` : ''}`,
    sender: `${input.sender.name}, ${input.sender.organization}`.slice(0, 120),
    replyTo: input.sender.email,
  });
  const [audit] = await tx
    .insert(schema.auditEvent)
    .values({
      actorUserId: input.authorKind === 'reziproq' ? 'system:routine_replies' : input.actorUserId,
      actorName: input.authorKind === 'reziproq' ? 'Reziproq' : input.sender.name,
      ownerOrgId: input.orgId,
      visibility: 'internal',
      relationshipId: input.relationshipId,
      objectType: 'ai_draft',
      objectId: input.draftId,
      action: 'approved',
      changes: { status: { from: 'draft', to: 'accepted' } },
    })
    .returning({ id: schema.auditEvent.id });
  if (!audit) throw new Error('Verlaufseintrag der Antwort fehlt');
  // Die API darf die Ausgangspost nicht lesen (PLT-08): die ID entsteht hier
  const outboxEventId = randomUUID();
  await tx.insert(schema.outboxEvent).values({
    id: outboxEventId,
    eventType: 'email.mail_reply',
    objectType: 'ai_draft',
    objectId: input.draftId,
    auditEventId: audit.id,
    orgId: input.orgId,
    emailTemplate: mail.template,
    emailLocale: mail.locale,
    emailRecipient: mail.recipient,
    emailTitle: mail.title,
    emailSender: mail.sender ?? null,
    emailMessage: mail.message ?? null,
    emailReplyTo: mail.replyTo ?? null,
    sendAfter: input.sendAfter,
  });
  // AU-01 KN-53 (T5-18): Die Antwort steht im Verlauf der Akte mit derselben Zeile wie beim
  // Gegenüber (K2-d.6)
  const sentMailId = await fileSentMail(tx, {
    orgId: input.orgId,
    relationshipId: input.relationshipId,
    userId: input.actorUserId,
    fromName: input.sender.name,
    fromEmail: input.sender.email,
    to: input.content.to,
    subject: input.content.subject.slice(0, 140),
    text: mail.message ?? input.content.text,
    sentAt: input.sendAfter ?? currentTime(),
  });
  return { outboxEventId, sentMailId };
}

/**
 * Prüft eine eben abgelegte Mail ohne Zusagen. Gibt zurück, was geschah: vorbereitet (Kurz prüfen),
 * gesendet (Erledigen, mit Wartezeit) oder nichts, weil die Mail keine Routine ist, von der eigenen
 * Seite kommt oder die Aufgabe aus ist. Läuft in der Session der Person, die abgelegt hat.
 */
export async function considerRoutineReply(
  tx: TenantTransaction,
  input: RoutineMailInput,
): Promise<'prepared' | 'sent' | null> {
  const from = input.mail.fromEmail.toLowerCase();
  // Mails der eigenen Leute bekommen keine Bestätigung
  const [own] = (
    await tx.execute<{ id: string }>(sql`
      select id from app_user
      where organization_id = ${input.orgId} and lower(email) = ${from} limit 1`)
  ).rows;
  if (own) return null;
  const level = await levelIn(tx, input);
  if (level !== 'prepare' && level !== 'do') return null;
  const sender = await personOf(tx, input.orgId, input.userId);
  // Ohne Namen in der Mail (z. B. weitergeleitet): der Ansprechpartner der Beziehung (wie PO-01)
  const [contact] = (
    await tx.execute<{ name: string }>(sql`
      select name from supplier_contact
      where relationship_id = ${input.relationshipId} and lower(email) = ${from} limit 1`)
  ).rows;
  const fromName = input.mail.fromName?.trim() || contact?.name || null;
  const reply = routineReplyOf({
    subject: input.mail.subject,
    body: input.mail.bodyText,
    fromName,
    attachments: input.mail.attachments.map((attachment) => attachment.fileName),
    ownName: sender.name.trim().split(/\s+/u)[0] ?? sender.name,
  });
  if (!reply) return null;
  const content: RoutineReplyContent = {
    to: from,
    toName: fromName ?? from,
    subject: reply.subject,
    text: reply.body,
    mailId: input.mailId,
  };
  const now = currentTime();
  const draftId = await createBuyerDraft(
    tx,
    {
      orgId: input.orgId,
      relationshipId: input.relationshipId,
      kind: reply.kind,
      objectType: 'filed_mail',
      objectId: input.mailId,
      subject: reply.subject,
      content: JSON.stringify(content),
      model: 'none',
      createdBy: input.userId,
      createdAt: now,
      reviewSeconds: 15,
    },
    [
      {
        text:
          reply.kind === 'routine_receipt'
            ? `Empfang bestätigen: ${input.mail.subject}`
            : `Termin bestätigen: ${reply.meeting?.day ?? ''} ${reply.meeting?.time ?? ''}`.trim(),
        sources: [ownDraftSource('filed_mail', input.mailId, input.mail.subject || 'Mail')],
      },
    ],
  );
  if (level === 'prepare') return 'prepared';

  // Erledigen: Reziproq sendet selbst, nach der Wartezeit
  const { outboxEventId, sentMailId } = await enqueueReply(tx, {
    orgId: input.orgId,
    relationshipId: input.relationshipId,
    draftId,
    content,
    sender,
    authorKind: 'reziproq',
    sendAfter: new Date(systemTime().getTime() + routineHoldMinutes * 60_000),
    actorUserId: input.userId,
  });
  const undo: UndoPayload = {
    kind: 'routine_reply',
    draftId,
    outboxEventId,
    mailId: input.mailId,
    relationshipId: input.relationshipId,
    replyKind: reply.kind as ReplyKind,
    subject: input.mail.subject,
    recipient: content.toName,
    sentMailId,
  };
  const runId = await recordDone(tx, {
    orgId: input.orgId,
    userId: input.userId,
    workerKey: routineKey,
    relationshipId: input.relationshipId,
    contextType: 'filed_mail',
    contextId: input.mailId,
    undo,
  });
  // Gesendet von Reziproq: keine Entscheidung der Person, zählt nicht für ein neues Angebot
  await tx.execute(sql`
    update ai_draft set status = 'accepted', author_kind = 'reziproq', run_id = ${runId},
      decided_at = ${now.toISOString()}::timestamptz
    where id = ${draftId}`);
  return 'sent';
}

/**
 * Kurz prüfen (Vorbereiten): Die Person sendet die Antwort, unverändert oder angepasst. Sofort in die
 * Ausgangspost, gekennzeichnet „<Name>, vorbereitet mit Reziproq“ (AU-01 KN-53).
 */
export async function sendPreparedRoutineReply(
  tx: TenantTransaction,
  input: { orgId: string; userId: string; draftId: string; text?: string | undefined },
): Promise<void> {
  const [draft] = (
    await tx.execute<{ relationship_id: string; content: string; status: string }>(sql`
      select relationship_id, content, status from ai_draft
      where id = ${input.draftId} and org_id = ${input.orgId}
        and kind in ('routine_receipt', 'routine_meeting')`)
  ).rows;
  if (draft?.status !== 'draft') throw new Error('Routineantwort nicht offen');
  const stored = routineReplyContentSchema.parse(JSON.parse(draft.content));
  const text = input.text?.trim() || stored.text;
  const edited = text !== stored.text;
  const content = { ...stored, text };
  const sender = await personOf(tx, input.orgId, input.userId);
  await enqueueReply(tx, {
    orgId: input.orgId,
    relationshipId: draft.relationship_id,
    draftId: input.draftId,
    content,
    sender,
    authorKind: 'mit_reziproq',
    sendAfter: null,
    actorUserId: input.userId,
  });
  await tx.execute(sql`
    update ai_draft set status = 'accepted', author_kind = 'mit_reziproq', edited = ${edited},
      content = ${JSON.stringify(content)}, decided_by = ${input.userId},
      decided_at = ${currentTime().toISOString()}::timestamptz
    where id = ${input.draftId}`);
}

type RoutinePayload = Extract<UndoPayload, { kind: 'routine_reply' }>;

/** Wartet die Antwort noch in der Ausgangspost? */
export async function routineReplyWaiting(
  tx: TenantTransaction,
  payload: RoutinePayload,
): Promise<boolean> {
  const [row] = (
    await tx.execute<{ waiting: boolean }>(
      sql`select app_ausgang_wartet(${payload.outboxEventId}::uuid) as waiting`,
    )
  ).rows;
  return row?.waiting === true;
}

/**
 * Zurücknehmen in Erledigt: die Mail aus der Ausgangspost, der Entwurf gilt als zurückgenommen.
 * false, wenn sie schon gesendet ist. Das Rücksetzen der Stufe macht der Aufrufer (resetAutonomy).
 */
export async function takeBackRoutineReply(
  tx: TenantTransaction,
  payload: RoutinePayload,
): Promise<boolean> {
  const [row] = (
    await tx.execute<{ taken: boolean }>(
      sql`select app_ausgang_zuruecknehmen(${payload.outboxEventId}::uuid) as taken`,
    )
  ).rows;
  if (row?.taken !== true) return false;
  await tx.execute(sql`
    update ai_draft set status = 'discarded', dismiss_reason = 'zurueckgenommen'
    where id = ${payload.draftId}`);
  // Nicht gesendet: auch nicht im Verlauf der Akte
  if (payload.sentMailId) {
    await tx.execute(sql`delete from filed_mail where id = ${payload.sentMailId}`);
  }
  return true;
}
