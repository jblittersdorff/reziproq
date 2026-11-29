import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { currentTime, eq, schema, sql, type TenantTransaction } from '@reziproq/db';
import {
  type CallPoint,
  type CallPoints,
  callPointsSchema,
  type DueItem,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { ownRelationship } from '../suppliers/team.service.js';
import { berlinDate } from '../today/berlin.js';
import { recordDone } from '../today/erledigt.js';
import { commitmentQuote } from './commitment-rules.js';

// E-K2-16 (K2-d.7): „Ruf <Person> an“. Eine Zusage des Lieferanten ist seit mehr als 7 Tagen
// überfällig, und mindestens zwei Erinnerungen von Reziproq (ZQ-01 Regel 5) blieben ohne neuen
// Termin: Dann ist ein Gespräch der nächste Schritt, keine dritte Mail. Das Fokus-Thema gehört der
// Person, in deren Namen erinnert wurde. Bekommt die Zusage einen neuen Termin (Ersatz, etwa aus einer
// Mail), verschwindet es und steht mit dem Grund in Erledigt (T2-09).

/** Mehr als so viele Tage überfällig */
export const callAfterDays = 7;
/** So viele Erinnerungen zur selben Frist */
export const callAfterReminders = 2;

interface Candidate {
  id: string;
  title: string;
  owner_name: string;
  due_on: string;
  relationship_id: string;
  counterpart: string;
  reminders: number;
}

/** Zusagen, zu denen Reziproq dieser Person ein Gespräch vorschlägt */
async function candidates(
  tx: TenantTransaction,
  orgId: string,
  userId: string | null,
  today: string,
  commitmentId?: string,
): Promise<(Candidate & { acting_user_id: string })[]> {
  const rows = await tx.execute<Candidate & { acting_user_id: string } & Record<string, unknown>>(sql`
    select c.id, c.title, c.owner_name, c.due_on::text as due_on, c.relationship_id,
      coalesce(rs.display_name, o.name) as counterpart, r.acting_user_id,
      count(r.id)::int as reminders
    from commitment c
    join relationship rel on rel.id = c.relationship_id and rel.buyer_org_id = ${orgId}
    join organization o on o.id = rel.supplier_org_id
    left join relationship_side rs on rs.relationship_id = rel.id and rs.org_id = ${orgId}
    join agent_run r on r.org_id = ${orgId} and r.status = 'done'
      and r.undo_payload->>'kind' = 'commitment_remind'
      and r.undo_payload->>'commitmentId' = c.id::text
      and r.undo_payload->>'dueOn' = c.due_on::text
    where c.side = 'supplier' and c.status = 'open' and c.visibility = 'shared'
      and c.due_on < ${today}::date - ${callAfterDays}::int
      ${userId ? sql`and r.acting_user_id = ${userId}` : sql``}
      ${commitmentId ? sql`and c.id = ${commitmentId}` : sql``}
    group by c.id, c.title, c.owner_name, c.due_on, c.relationship_id, rs.display_name, o.name,
      r.acting_user_id
    having count(r.id) >= ${callAfterReminders}::int
    order by c.due_on, c.title`);
  return rows.rows;
}

/**
 * T2-09: Die Zusage bekommt einen neuen Termin (sie wird ersetzt). Stand ein Gespräch an, steht der
 * erledigte Vorschlag mit dem neuen Termin in Erledigt der Person, die ihn hatte. Aufrufen, bevor die
 * alte Zusage ihren Status verliert.
 */
export async function resolveCallSuggestion(
  tx: TenantTransaction,
  input: { orgId: string; commitmentId: string; newDueOn: string; workerKey: string },
): Promise<number> {
  const today = berlinDate(currentTime());
  const open = await candidates(tx, input.orgId, null, today, input.commitmentId);
  for (const entry of open) {
    await recordDone(tx, {
      orgId: input.orgId,
      userId: entry.acting_user_id,
      workerKey: input.workerKey,
      relationshipId: entry.relationship_id,
      contextType: 'commitment',
      contextId: entry.id,
      undo: {
        kind: 'call_resolved',
        commitmentId: entry.id,
        title: entry.title,
        person: entry.owner_name,
        relationshipId: entry.relationship_id,
        newDueOn: input.newDueOn,
      },
    });
  }
  return open.length;
}

@Injectable()
export class CallSuggestionService {
  constructor(@Inject(TenantDatabase) private readonly tenant: TenantDatabase) {}

  /** Fokus-Themen „Ruf <Person> an“ der Person (HE-01, Art gespraech) */
  async dueItems(auth: AuthContext): Promise<DueItem[]> {
    const organization = auth.organization;
    if (!organization?.buyer) return [];
    const today = berlinDate(currentTime());
    const rows = await this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      (tx) => candidates(tx, organization.id, auth.userId, today),
      { readOnly: true },
    );
    return rows.map((row) => ({
      id: row.id,
      kind: 'call' as const,
      supplier: row.counterpart,
      detail: row.title,
      person: row.owner_name,
      reminders: row.reminders,
      dueDate: row.due_on,
      // Blatt „Gesprächspunkte“ über der Akte (K2-d.7b)
      href: `/beziehungen/${row.relationship_id}/gespraech/${row.id}`,
      relationshipId: row.relationship_id,
    }));
  }

  /**
   * K2-d.7b: Blatt „Gesprächspunkte“. Warum ein Gespräch, mit wem, und drei Punkte als Entwurf von
   * Reziproq. Die Punkte rechnet der Code aus Zusage, Erinnerungen und Quote (G-6), wie der Entwurf
   * in „Schreiben“; ein Modell formuliert hier nichts.
   */
  async points(auth: AuthContext, relationshipId: string, commitmentId: string): Promise<CallPoints> {
    const organization = auth.organization;
    if (!organization?.buyer) {
      throw new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
    }
    const today = berlinDate(currentTime());
    return this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) => {
        await ownRelationship(tx, organization, relationshipId);
        const [entry] = (
          await tx.execute<{
            id: string;
            title: string;
            owner_name: string;
            due_on: string;
            status: string;
            name: string;
          }>(sql`
            select c.id, c.title, c.owner_name, c.due_on::text as due_on, c.status,
              coalesce(rs.display_name, o.name) as name
            from commitment c
            join relationship r on r.id = c.relationship_id
            join organization o on o.id = r.supplier_org_id
            left join relationship_side rs
              on rs.relationship_id = r.id and rs.org_id = ${organization.id}
            where c.id = ${commitmentId} and c.relationship_id = ${relationshipId}
              and c.side = 'supplier' and c.visibility = 'shared'`)
        ).rows;
        if (!entry) throw new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
        const locale = await localeOf(tx, auth.userId);
        const person = await contactOf(tx, relationshipId, entry.owner_name);
        const reminders = (
          await tx.execute<{ day: string }>(sql`
            select (coalesce(r.started_at, r.created_at) at time zone 'Europe/Berlin')::date::text as day
            from agent_run r
            where r.org_id = ${organization.id} and r.status = 'done'
              and r.undo_payload->>'kind' = 'commitment_remind'
              and r.undo_payload->>'commitmentId' = ${entry.id}
              and r.undo_payload->>'dueOn' = ${entry.due_on}
            order by 1`)
        ).rows.map((row) => row.day);
        const open =
          (await candidates(tx, organization.id, auth.userId, today, entry.id)).length > 0;
        const commitment = { id: entry.id, title: entry.title, dueOn: entry.due_on };
        const base = {
          relationship: { id: relationshipId, name: entry.name },
          commitment,
          person,
          open,
          reminders,
        };
        if (!open) {
          const [successor] = (
            await tx.execute<{ due_on: string }>(sql`
              select due_on::text as due_on from commitment
              where supersedes_id = ${entry.id} and status = 'open' order by created_at desc limit 1`)
          ).rows;
          return callPointsSchema.parse({
            ...base,
            why: closedWhy(locale, entry.title, entry.status, successor?.due_on ?? null),
            points: [],
          });
        }
        const year = Number(today.slice(0, 4));
        const quote = await commitmentQuote(tx, relationshipId, year);
        return callPointsSchema.parse({
          ...base,
          why: openWhy(locale, entry.due_on, reminders.length, person),
          points: callPoints(locale, {
            name: entry.name,
            commitment,
            reminders,
            year,
            own: quote.buyer.percent,
            theirs: quote.supplier.percent,
          }),
        });
      },
      { readOnly: true },
    );
  }
}

async function localeOf(tx: TenantTransaction, userId: string): Promise<'de' | 'en'> {
  const [row] = await tx
    .select({ locale: schema.appUser.locale })
    .from(schema.appUser)
    .where(eq(schema.appUser.id, userId));
  return row?.locale === 'en' ? 'en' : 'de';
}

/** Ansprechpartner mit dem Namen der Zusage; Gesprächspaar im Beziehungsnetz (BZ-02) */
async function contactOf(
  tx: TenantTransaction,
  relationshipId: string,
  name: string,
): Promise<CallPoints['person']> {
  const [contact] = (
    await tx.execute<{ id: string; email: string; function: string | null }>(sql`
      select id, email, function from supplier_contact
      where relationship_id = ${relationshipId} and lower(name) = lower(${name})
      order by email limit 1`)
  ).rows;
  const [pair] = (
    await tx.execute<{ id: string }>(sql`
      select id from touchpoint
      where relationship_id = ${relationshipId}
        and (${contact ? sql`supplier_contact_id = ${contact.id} or ` : sql``}lower(supplier_name) = lower(${name}))
      limit 1`)
  ).rows;
  return {
    name,
    function: contact?.function?.trim() || null,
    email: contact?.email ?? null,
    direct: Boolean(pair),
  };
}

/** „05.11.“ bzw. „05/11“ */
function dayMonth(locale: 'de' | 'en', iso: string): string {
  const day = iso.slice(8, 10);
  const month = iso.slice(5, 7);
  return locale === 'de' ? `${day}.${month}.` : `${day}/${month}`;
}

function listOf(locale: 'de' | 'en', values: string[]): string {
  if (values.length <= 1) return values.join('');
  const and = locale === 'de' ? ' und ' : ' and ';
  return `${values.slice(0, -1).join(', ')}${and}${values.at(-1)}`;
}

/** Warum ein Gespräch: Frist, Erinnerungen, und ob ihr schon direkt sprecht */
function openWhy(
  locale: 'de' | 'en',
  dueOn: string,
  reminders: number,
  person: CallPoints['person'],
): CallPoints['why'] {
  const de = locale === 'de';
  const due = dayMonth(locale, dueOn);
  const who = person.function ? `${person.name} (${person.function})` : person.name;
  const first = de
    ? `Seit ${due} überfällig, ${reminders} ${reminders === 1 ? 'Erinnerung' : 'Erinnerungen'} ohne neuen Termin.`
    : `Overdue since ${due}, ${reminders} ${reminders === 1 ? 'reminder' : 'reminders'} without a new date.`;
  const second = person.direct
    ? ''
    : de
      ? ` Mit ${who} habt ihr noch nie direkt gesprochen.`
      : ` You have never spoken to ${who} directly.`;
  return {
    sentence: `${first}${second}`,
    facts: [
      { key: 'due_on', value: due, source: { objectType: 'commitment', label: de ? 'Frist' : 'Deadline' } },
      {
        key: 'reminders',
        value: reminders,
        source: { objectType: 'commitment', label: de ? 'Erinnerungen' : 'Reminders' },
      },
    ],
  };
}

/** T2-09: Warum kein Gespräch mehr ansteht */
function closedWhy(
  locale: 'de' | 'en',
  title: string,
  status: string,
  successorDue: string | null,
): CallPoints['why'] {
  const de = locale === 'de';
  if (successorDue) {
    const due = dayMonth(locale, successorDue);
    return {
      // „27.11.“ endet schon mit Punkt; englisch „27/11.“
      sentence: de
        ? `„${title}“ hat einen neuen Termin: ${due} Ein Gespräch ist nicht mehr nötig.`
        : `“${title}” has a new date: ${due}. A conversation is no longer needed.`,
      facts: [
        {
          key: 'new_due_on',
          value: due,
          source: { objectType: 'commitment', label: de ? 'Neuer Termin' : 'New date' },
        },
      ],
    };
  }
  return {
    sentence:
      status === 'open'
        ? de
          ? 'Reziproq schlägt dir zu dieser Zusage gerade kein Gespräch vor.'
          : 'Reziproq is not suggesting a conversation about this commitment for you right now.'
        : de
          ? `„${title}“ ist nicht mehr offen. Ein Gespräch ist nicht mehr nötig.`
          : `“${title}” is no longer open. A conversation is no longer needed.`,
    facts: [],
  };
}

/** Drei Punkte: Stand klären, Termin, der hält, Quote beider Seiten */
export function callPoints(
  locale: 'de' | 'en',
  input: {
    name: string;
    commitment: { id: string; title: string; dueOn: string };
    reminders: string[];
    year: number;
    own: number | null;
    theirs: number | null;
  },
): CallPoint[] {
  const de = locale === 'de';
  const { name, commitment } = input;
  const due = dayMonth(locale, commitment.dueOn);
  const dates = listOf(
    locale,
    input.reminders.map((day) => dayMonth(locale, day)),
  );
  const source = { key: commitment.id, label: commitment.title };
  const reminderSource = {
    key: 'erinnerungen',
    label: de ? 'Erinnerungen von Reziproq' : 'Reminders by Reziproq',
  };
  const quoteSource = { key: 'quote', label: de ? `Zusagen ${input.year}` : `Commitments ${input.year}` };
  const status: CallPoint = {
    key: 'stand',
    text: de
      ? `Stand klären: „${commitment.title}“ war am ${due} fällig. Reziproq hat am ${dates} erinnert, ohne neuen Termin.`
      : `Clarify the status: “${commitment.title}” was due on ${due}. Reziproq sent reminders on ${dates}, without a new date.`,
    sources: [source, reminderSource],
  };
  const date: CallPoint = {
    key: 'termin',
    text: de
      ? `Einen neuen Termin vereinbaren, der hält, und fragen, was ${name} dafür von euch braucht.`
      : `Agree on a new date that holds, and ask what ${name} needs from you for it.`,
    sources: [source],
  };
  const rate: CallPoint =
    input.own !== null && input.theirs !== null
      ? {
          key: 'quote',
          text: de
            ? `Gehaltene Zusagen ${input.year}: ihr ${input.own} %, ${name} ${input.theirs} %. Bleibt „${commitment.title}“ aus, sinkt die Quote von ${name}.`
            : `Commitments kept in ${input.year}: you ${input.own} %, ${name} ${input.theirs} %. If “${commitment.title}” does not come, ${name}'s rate drops.`,
          sources: [quoteSource],
        }
      : {
          key: 'quote',
          text: de
            ? `Die übrigen offenen Zusagen von ${name} kurz durchgehen.`
            : `Briefly go through the other open commitments of ${name}.`,
          sources: [],
        };
  return [status, date, rate];
}

