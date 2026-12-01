import { and, asc, eq, inArray, schema, sql, type TenantTransaction } from '@reziproq/db';
import { fiscalYearOf, fiscalYearRange } from '@reziproq/shared';

// DK-01 Schritt 1 (K3-d.3, E-K3-3, E-K3-24, Vorlage J-Deck): Folien aus Termin, Agenda, Beiträgen
// und Unterlagen, im Code. Regeln:
// - Einstieg und Agenda vorne.
// - Je Punkt mit Personen, Beiträgen oder Unterlagen eine Folie je Seite, die Seite der ersten
//   Person, die führt, zuerst. Pausen (ohne Personen und Beiträge) bekommen keine Folie.
// - Eine Unterlage der Seite wird eine Folie mit ihren Seiten als Text; sonst füllt der Beitrag die
//   Folie: automatisch (Kennzahl als Säulen mit Ziellinie, Rückblick als Zahlen), beantwortet (die
//   Werte), gefunden (Titel, die private Fundstelle nur in der Sprechernotiz) oder offen als Lücke
//   mit der Person. Eine eingehaltene Zusage belegt nur und bekommt keine eigene Folie.
// - Ein Punkt ohne Folie bekommt eine Folie mit seinem Titel (etwa „Zusagen und nächste Schritte“).
// Ziele des Punkts und private Fundstellen stehen nur in der Sprechernotiz.

export interface SlideDraft {
  kind: 'title' | 'agenda' | 'point' | 'chart' | 'found' | 'answer' | 'upload' | 'gap';
  side: 'buyer' | 'supplier' | null;
  agendaItemId: string | null;
  agendaPosition: number | null;
  title: string;
  claim: string | null;
  lines: string[];
  sources: { objectType: string; objectId: string; title: string; date: string | null }[];
  chart: {
    type: 'columns';
    unit: string;
    axisFrom: number;
    target: number | null;
    points: { label: string; value: number }[];
  } | null;
  gap: boolean;
  gapPerson: string | null;
  documentId: string | null;
  uploadPages: { page: number; title: string | null; text: string; fontsReplaced: string[] }[];
  speakerNote: string | null;
}

export interface DeckDraft {
  slides: SlideDraft[];
  uploadPages: number;
  gaps: number;
  contributions: number;
}

const months = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const monthNames = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];
const dayMonth = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const number = (value: number) =>
  new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(value);
const thousands = (cents: number) =>
  new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(Math.round(cents / 100_000));
/** 4,8 Mio. € oder 740 T€ */
const money = (cents: number, currency: string) => {
  const sign = currency === 'EUR' ? '€' : currency;
  return cents >= 100_000_000
    ? `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(cents / 100_000_000)} Mio. ${sign}`
    : `${thousands(cents)} T${sign}`;
};
const berlin = (at: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('de-DE', { ...options, timeZone: 'Europe/Berlin' }).format(at);

const empty = {
  side: null,
  agendaItemId: null,
  agendaPosition: null,
  claim: null,
  lines: [],
  sources: [],
  chart: null,
  gap: false,
  gapPerson: null,
  documentId: null,
  uploadPages: [],
  speakerNote: null,
} satisfies Partial<SlideDraft>;

/** Folien für einen Termin aus der Sicht des Käufers (Mandanten-Session) */
export async function draftDeck(
  tx: TenantTransaction,
  input: { meetingId: string; relationshipId: string; orgId: string; supplier: string; now: Date },
): Promise<DeckDraft> {
  const [meeting] = await tx
    .select()
    .from(schema.meeting)
    .where(eq(schema.meeting.id, input.meetingId));
  if (!meeting) throw new Error('Termin fehlt');
  const items = await tx
    .select()
    .from(schema.meetingAgendaItem)
    .where(eq(schema.meetingAgendaItem.meetingId, input.meetingId))
    .orderBy(asc(schema.meetingAgendaItem.position));
  const contributions = await tx
    .select()
    .from(schema.contribution)
    .where(eq(schema.contribution.meetingId, input.meetingId));
  const documents = await tx
    .select()
    .from(schema.document)
    .where(eq(schema.document.meetingId, input.meetingId))
    .orderBy(asc(schema.document.createdAt));
  const pages =
    documents.length === 0
      ? []
      : await tx
          .select()
          .from(schema.documentPage)
          .where(
            inArray(
              schema.documentPage.documentId,
              documents.map((entry) => entry.id),
            ),
          )
          .orderBy(asc(schema.documentPage.page));
  const participants = await tx
    .select({
      name: schema.meetingParticipant.name,
      ownerOrgId: schema.meetingParticipant.ownerOrgId,
    })
    .from(schema.meetingParticipant)
    .where(eq(schema.meetingParticipant.meetingId, input.meetingId))
    .orderBy(asc(schema.meetingParticipant.position));
  const goals = await tx
    .select({
      agendaItemId: schema.meetingAgendaGoal.agendaItemId,
      position: schema.meetingGoal.position,
      title: schema.meetingGoal.title,
    })
    .from(schema.meetingAgendaGoal)
    .innerJoin(schema.meetingGoal, eq(schema.meetingGoal.id, schema.meetingAgendaGoal.goalId))
    .where(eq(schema.meetingGoal.meetingId, input.meetingId));
  const kpis = await scorecard(tx, input.relationshipId);

  const slides: SlideDraft[] = [];
  const startsAt = meeting.startsAt;
  const own = participants.filter((entry) => entry.ownerOrgId === input.orgId).map((p) => p.name);
  const theirs = participants
    .filter((entry) => entry.ownerOrgId !== input.orgId)
    .map((p) => p.name);
  slides.push({
    ...empty,
    kind: 'title',
    title: meeting.title,
    claim: [
      `${berlin(startsAt, { weekday: 'short' }).replace('.', '')} ${berlin(startsAt, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })}`,
      `${berlin(startsAt, { hour: '2-digit', minute: '2-digit' })} Uhr`,
      meeting.location,
    ]
      .filter(Boolean)
      .join(' · '),
    lines: [
      own.length > 0 ? own.join(', ') : null,
      theirs.length > 0 ? `${input.supplier}: ${theirs.join(', ')}` : null,
    ].filter((line): line is string => Boolean(line)),
  });
  const shown = items.filter((item) => isTopic(item, contributions, documents));
  slides.push({
    ...empty,
    kind: 'agenda',
    title: 'Agenda',
    lines: items.map((item) =>
      [
        item.startsAt ? item.startsAt.slice(0, 5) : null,
        item.title,
        item.minutes ? `${item.minutes} Min.` : null,
      ]
        .filter(Boolean)
        .join(' · '),
    ),
  });

  let gaps = 0;
  let uploadPages = 0;
  let used = 0;
  for (const item of shown) {
    const goal = goals.filter((entry) => entry.agendaItemId === item.id);
    const notes: string[] = goal.map((entry) => `Ziel ${entry.position} · ${entry.title}`);
    const first = item.leads[0]?.side ?? 'buyer';
    const sides =
      first === 'supplier' ? (['supplier', 'buyer'] as const) : (['buyer', 'supplier'] as const);
    const before = slides.length;
    for (const side of sides) {
      const base = { ...empty, side, agendaItemId: item.id, agendaPosition: item.position };
      const docs = documents.filter(
        (entry) =>
          entry.agendaItemId === item.id &&
          entry.uploadedBySide === side &&
          entry.status === 'ready',
      );
      const contribution = contributions.find(
        (entry) => entry.agendaItemId === item.id && entry.side === side,
      );
      // „aus 7 Beiträgen“ (J-Deck): was vorliegt, ohne Lücken
      if (
        contribution &&
        (contribution.status === 'automatisch' || contribution.status === 'liegt_vor')
      ) {
        used += 1;
      }
      if (docs.length > 0) {
        for (const doc of docs) {
          const own = pages.filter((entry) => entry.documentId === doc.id && !entry.hidden);
          uploadPages += own.length;
          slides.push({
            ...base,
            kind: 'upload',
            title: doc.title,
            claim: `${doc.kind === 'pptx' ? 'PowerPoint' : 'PDF'} von ${doc.uploadedByName}, ${
              own.length
            } ${doc.kind === 'pptx' ? 'Folien' : 'Seiten'}`,
            sources: [
              {
                objectType: 'document',
                objectId: doc.id,
                title: doc.fileName,
                date: doc.createdAt.toISOString().slice(0, 10),
              },
            ],
            documentId: doc.id,
            uploadPages: own.map((entry) => ({
              page: entry.page,
              title: entry.title,
              text: entry.text,
              fontsReplaced: entry.fontsReplaced,
            })),
            speakerNote: notesOf(notes, contribution),
          });
        }
        continue;
      }
      if (!contribution) continue;
      const note = notesOf(notes, contribution);
      if (contribution.status === 'automatisch') {
        const kpiName = contribution.title.replace(/ aus der Scorecard$/, '');
        const kpi = kpis.find((entry) => entry.name === kpiName);
        if (kpi && kpi.values.length > 0) {
          slides.push({ ...base, ...chartSlide(kpi, input.supplier), speakerNote: note });
        } else {
          slides.push({
            ...base,
            kind: 'point',
            title: item.title,
            claim: item.detail,
            lines: await reviewLines(tx, input, kpis),
            sources: [
              {
                objectType: 'impact',
                objectId: input.relationshipId,
                title: 'Impact-Ledger',
                date: null,
              },
              {
                objectType: 'scorecard',
                objectId: input.relationshipId,
                title: `Scorecard ${input.supplier}`,
                date: null,
              },
            ],
            speakerNote: note,
          });
        }
        continue;
      }
      if (
        contribution.status === 'liegt_vor' &&
        contribution.answer &&
        Object.keys(contribution.answer).length > 0
      ) {
        const answer = contribution.answer;
        const values = contribution.formSchema.flatMap((field) => {
          const value = answer[field.key];
          return value
            ? [{ label: field.label, value: field.unit ? `${value} ${field.unit}` : value }]
            : [];
        });
        slides.push({
          ...base,
          kind: 'answer',
          title: contribution.title,
          claim: values.map((entry) => entry.value).join(', '),
          lines: values.map((entry) => `${entry.label}: ${entry.value}`),
          sources: [
            {
              objectType: 'contribution',
              objectId: contribution.id,
              title: `Beitrag ${side === 'supplier' ? input.supplier : 'eurer Seite'}${
                contribution.personName ? ` · ${contribution.personName}` : ''
              }`,
              date: contribution.answeredAt?.toISOString().slice(0, 10) ?? null,
            },
          ],
          speakerNote: note,
        });
        continue;
      }
      if (contribution.status === 'liegt_vor') {
        // Eine eingehaltene Zusage belegt nur (Sprechernotiz der anderen Folien)
        if (contribution.foundRef?.objectType === 'commitment') continue;
        slides.push({
          ...base,
          kind: 'found',
          title: contribution.title,
          claim: item.detail,
          lines: [item.title],
          sources: [
            {
              objectType: 'contribution',
              objectId: contribution.id,
              title: side === 'supplier' ? input.supplier : 'eure Seite',
              date: contribution.foundAt ?? null,
            },
          ],
          speakerNote: note,
        });
        continue;
      }
      // offen, angefragt oder fehlt: Lücke mit der Person
      gaps += 1;
      slides.push({
        ...base,
        kind: 'gap',
        title: contribution.title,
        claim: `Beitrag fehlt · ${contribution.personName ?? (side === 'supplier' ? input.supplier : 'eure Seite')}`,
        lines: contribution.question ? [contribution.question] : [],
        gap: true,
        gapPerson: contribution.personName,
        speakerNote: note,
      });
    }
    if (slides.length === before) {
      slides.push({
        ...empty,
        kind: 'point',
        agendaItemId: item.id,
        agendaPosition: item.position,
        title: item.title,
        claim: item.detail,
        lines:
          item.leads.length > 0
            ? [`führt ${item.leads.map((lead) => lead.name).join(' und ')}`]
            : [],
        speakerNote: notes.length > 0 ? notes.join('\n') : null,
      });
    }
  }
  return { slides, uploadPages, gaps, contributions: used };
}

/** Punkt mit Inhalt: Personen, Beiträge oder Unterlagen (die Pause hat nichts davon) */
function isTopic(
  item: typeof schema.meetingAgendaItem.$inferSelect,
  contributions: (typeof schema.contribution.$inferSelect)[],
  documents: (typeof schema.document.$inferSelect)[],
) {
  return (
    item.leads.length > 0 ||
    contributions.some((entry) => entry.agendaItemId === item.id) ||
    documents.some((entry) => entry.agendaItemId === item.id)
  );
}

/** Sprechernotiz: Ziel des Punkts und private Fundstellen, nur für die eigene Seite */
function notesOf(goals: string[], contribution?: typeof schema.contribution.$inferSelect) {
  const lines = [...goals];
  if (contribution?.foundRef && contribution.foundAt) {
    lines.push(`Fundstelle: ${contribution.foundRef.title} vom ${dayMonth(contribution.foundAt)}`);
  }
  return lines.length > 0 ? lines.join('\n') : null;
}

interface Kpi {
  id: string;
  name: string;
  unit: string;
  target: number | null;
  values: { period: string; value: number }[];
}

async function scorecard(tx: TenantTransaction, relationshipId: string): Promise<Kpi[]> {
  const rows = await tx
    .select({
      id: schema.scorecardKpi.id,
      name: schema.scorecardKpi.name,
      unit: schema.scorecardKpi.unit,
      target: schema.scorecardKpi.target,
    })
    .from(schema.scorecardKpi)
    .where(eq(schema.scorecardKpi.relationshipId, relationshipId));
  if (rows.length === 0) return [];
  const values = await tx
    .select({
      kpiId: schema.kpiValue.kpiId,
      period: schema.kpiValue.period,
      value: schema.kpiValue.value,
    })
    .from(schema.kpiValue)
    .where(
      and(
        inArray(
          schema.kpiValue.kpiId,
          rows.map((row) => row.id),
        ),
        sql`${schema.kpiValue.confirmState} = 'both_confirmed'`,
      ),
    )
    .orderBy(asc(schema.kpiValue.period));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    unit: row.unit ?? '',
    target: row.target === null ? null : Number(row.target),
    values: values
      .filter((value) => value.kpiId === row.id)
      .map((value) => ({ period: String(value.period).slice(0, 10), value: Number(value.value) })),
  }));
}

/** Kennzahl als Säulen je Monat mit Ziellinie (nur Standarddiagramme) */
function chartSlide(
  kpi: Kpi,
  supplier: string,
): Pick<SlideDraft, 'kind' | 'title' | 'claim' | 'chart' | 'sources' | 'lines'> {
  const last = kpi.values[kpi.values.length - 1] as { period: string; value: number };
  const unit = kpi.unit === '%' ? ' %' : ` ${kpi.unit}`;
  const lowest = Math.min(...kpi.values.map((value) => value.value), kpi.target ?? Infinity);
  const axisFrom = kpi.unit === '%' ? Math.max(0, Math.floor((lowest - 10) / 10) * 10) : 0;
  const month = monthNames[Number(last.period.slice(5, 7)) - 1] ?? '';
  return {
    kind: 'chart',
    title: kpi.name,
    claim: `${kpi.name} im ${month} ${number(last.value)}${unit}${
      kpi.target !== null ? `, Ziel ${number(kpi.target)}${unit}` : ''
    }.`,
    lines: [],
    chart: {
      type: 'columns',
      unit: kpi.unit,
      axisFrom,
      target: kpi.target,
      points: kpi.values.map((value) => ({
        label: months[Number(value.period.slice(5, 7)) - 1] ?? value.period,
        value: value.value,
      })),
    },
    sources: [
      {
        objectType: 'scorecard_kpi',
        objectId: kpi.id,
        title: `Scorecard ${supplier} · ${kpi.name}`,
        date: last.period,
      },
    ],
  };
}

/**
 * Rückblick in Zahlen aus eigenen Daten: Kennzahlen der Scorecard, gesichertes EBIT im
 * Geschäftsjahr gegen das Ziel und die Zusagen. Euro-Werte sind privat; die Prüfung vor dem Teilen
 * (K3-d.4) findet sie.
 */
async function reviewLines(
  tx: TenantTransaction,
  input: { relationshipId: string; orgId: string; now: Date },
  kpis: Kpi[],
): Promise<string[]> {
  const lines: string[] = [];
  // Spend mit dem Lieferanten im laufenden Jahr, sonst im letzten mit Daten (privat, die Prüfung
  // vor dem Teilen findet ihn)
  const spend = await tx.execute<{ year: number; cents: string | number; currency: string }>(sql`
    select year, sum(amount_cents) as cents, min(currency) as currency
    from relationship_spend where relationship_id = ${input.relationshipId}
      and year <= ${input.now.getUTCFullYear()}
    group by year order by year desc limit 1`);
  const latest = spend.rows[0];
  if (latest && Number(latest.cents) > 0) {
    lines.push(`Spend ${latest.year}: ${money(Number(latest.cents), latest.currency)}`);
  }
  for (const kpi of kpis) {
    const last = kpi.values[kpi.values.length - 1];
    if (!last) continue;
    const month = monthNames[Number(last.period.slice(5, 7)) - 1] ?? '';
    lines.push(
      `${kpi.name} ${month}: ${number(last.value)}${kpi.unit === '%' ? ' %' : ` ${kpi.unit}`}`,
    );
    if (lines.length >= 2) break;
  }
  const [setting] = await tx
    .select({ value: schema.orgSetting.value })
    .from(schema.orgSetting)
    .where(
      and(
        eq(schema.orgSetting.orgId, input.orgId),
        eq(schema.orgSetting.key, 'fiscal_year_start_month'),
      ),
    );
  const startMonth = typeof setting?.value === 'number' ? setting.value : 1;
  const today = input.now.toISOString().slice(0, 10);
  const year = fiscalYearOf(today, startMonth);
  const [from, to] = fiscalYearRange(year, startMonth);
  // E-K4-9 (K4-b.5): gesichert zählt im Geschäftsjahr der Bestätigung durch das Controlling, wie in
  // Ergebnisse und Wertkonto; Initiativen mit Savings-Referenz zählen nirgends (PNL-10)
  const [row] = (
    await tx.execute<{ cents: string | number | null }>(sql`select sum(b.value_cents) as cents
      from value_booking b
      where b.relationship_id = ${input.relationshipId} and b.value_type = 'ebit'
        and b.state = 'bestaetigt'
        and (b.confirmed_at at time zone 'Europe/Berlin')::date >= ${from}::date
        and (b.confirmed_at at time zone 'Europe/Berlin')::date < ${to}::date
        and not exists (select 1 from savings_reference s where s.initiative_id = b.initiative_id)`)
  ).rows;
  const secured = Number(row?.cents ?? 0);
  const [target] = await tx
    .select({
      cents: schema.relationshipEbitTarget.ebitTargetCents,
      approvedAt: schema.relationshipEbitTarget.approvedAt,
    })
    .from(schema.relationshipEbitTarget)
    .where(
      and(
        eq(schema.relationshipEbitTarget.relationshipId, input.relationshipId),
        eq(schema.relationshipEbitTarget.year, year),
      ),
    );
  if (secured > 0 || target?.approvedAt) {
    lines.push(
      target?.approvedAt
        ? `EBIT gesichert ${year}: ${thousands(secured)} von ${thousands(target.cents)} T€`
        : `EBIT gesichert ${year}: ${thousands(secured)} T€`,
    );
  }
  const commitments = await tx
    .select({ status: schema.commitment.status })
    .from(schema.commitment)
    .where(
      and(
        eq(schema.commitment.relationshipId, input.relationshipId),
        sql`${schema.commitment.dueOn} >= ${from}::date`,
        sql`${schema.commitment.dueOn} <= ${today}::date`,
      ),
    );
  if (commitments.length > 0) {
    const kept = commitments.filter((entry) => entry.status === 'kept').length;
    lines.push(`Zusagen ${year}: ${kept} von ${commitments.length} eingehalten`);
  }
  return lines;
}
