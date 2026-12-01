import { createHash } from 'node:crypto';
import { sql, type TenantTransaction } from '@reziproq/db';
import {
  defaultPnlLines,
  type ValueFolder,
  type ValueFolderAttention,
  type ValueFolderMonth,
  type ValueFolderState,
} from '@reziproq/shared';
import { calendarOf } from './value-data.js';
import { periodRange } from './value-figures.js';

// WK-01 (K4-c.2, Vorlage W-Pruefung): Mappe „Wirkung freigeben“. Eine Mappe sind die Monate einer
// Initiative in Prüfung oder freigegeben, Adresse ist die Buchung des ersten Monats. Jede Zahl kommt
// aus der Engine (value_booking, initiative_value); An das Controlling geben ist eine Anfrage nach
// PNL-06 mit Link an den Empfänger Controlling (E-K4-12), Zurückstellen hält die Monate in Prüfung
// (E-K4-13), Bestätigen mit Konto geht über die Freigabe aus PNL-06, R5 nur auf Angabe (E-K4-14).

const iso = (value: Date | string | null) =>
  value === null ? null : (value instanceof Date ? value : new Date(value)).toISOString();
const dateOf = (value: Date | string) =>
  value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
export type BookingRow = {
  id: string;
  relationship_id: string;
  initiative_id: string;
  month: string | Date;
  value_type: ValueFolder['valueType'];
  value_cents: string | number;
  currency: string;
  state: string;
  lever: ValueFolder['lever'];
  lever_template_version: number;
  baseline_version: number;
  inputs: Record<string, string>;
  released_by_name: string | null;
  released_at: Date | string | null;
  confirmed_by_name: string | null;
  confirmed_at: Date | string | null;
};

/** Monate einer Mappe: in Prüfung oder freigegeben; sonst die zuletzt bestätigten der Buchung */
export function folderMonths(all: BookingRow[], first: BookingRow): BookingRow[] {
  const open = all.filter((row) => row.state === 'in_pruefung' || row.state === 'freigegeben');
  if (open.some((row) => row.id === first.id)) return open;
  const stamp = iso(first.confirmed_at);
  return all.filter((row) => row.state === 'bestaetigt' && iso(row.confirmed_at) === stamp);
}

/** Achtung aus den Zahlen: Ersparnis je Stück sinkt (Preis), Monate unter Plan */
export function attentionOf(
  lever: string,
  baseline: Record<string, string>,
  months: ValueFolderMonth[],
): ValueFolderAttention[] {
  const hints: ValueFolderAttention[] = [];
  if (lever === 'price' && baseline.price_old) {
    const saving = (month: ValueFolderMonth) =>
      Number(baseline.price_old) - Number(month.inputs.price_new ?? baseline.price_old);
    const first = months[0];
    const last = months.at(-1);
    if (first && last && months.length > 1 && saving(last) < saving(first)) {
      hints.push({
        kind: 'saving_drops',
        fromCents: saving(first),
        toCents: saving(last),
        since: first.month,
      });
    }
  }
  for (const month of months) {
    if (month.planCents !== null && month.cents < month.planCents) {
      hints.push({ kind: 'below_plan', month: month.month });
    }
  }
  return hints;
}

/** Token für genau diesen Stand der Mappe: Monate, Beträge und Zustand */
export const folderToken = (months: { id: string; cents: number; state: string }[]) =>
  createHash('sha256')
    .update(JSON.stringify(months.map((row) => [row.id, row.cents, row.state])))
    .digest('base64url');

export type FolderCan = ValueFolder['can'];

/**
 * Die Mappe zu einer Buchung, gelesen in der Transaktion der Käuferseite (RLS). `null`, wenn es die
 * Buchung nicht gibt. Die Rechte setzt, wer liest: die App nach Person, der Link ohne Rechte.
 */
export async function loadFolder(
  tx: TenantTransaction,
  orgId: string,
  id: string,
  rights: (state: ValueFolderState) => FolderCan,
): Promise<ValueFolder | null> {
  const columns = sql`b.id, b.relationship_id, b.initiative_id, b.month, b.value_type,
    b.value_cents, b.currency, b.state, b.lever, b.lever_template_version, b.baseline_version,
    b.inputs, b.released_by_name, b.released_at, b.confirmed_by_name, b.confirmed_at`;
  const [first] = (
    await tx.execute<BookingRow>(sql`select ${columns} from value_booking b where b.id = ${id}`)
  ).rows;
  if (!first) return null;
  const all = (
    await tx.execute<BookingRow>(sql`select ${columns} from value_booking b
      where b.initiative_id = ${first.initiative_id} order by b.month`)
  ).rows;
  const rows = folderMonths(all, first);
  if (rows.length === 0) return null;
  const monthKeys = rows.map((row) => dateOf(row.month));
  const from = monthKeys[0] ?? '';
  const to = monthKeys.at(-1) ?? '';
  const initiative = (
    await tx.execute<{
      title: string;
      owner: string;
      relationship_name: string;
      pnl_line: string | null;
      pnl_key: string | null;
      level: number | null;
    }>(sql`select i.title, i.owner_buyer_name as owner,
        coalesce(side.display_name, o.name) as relationship_name,
        (select p.name from initiative_impact imp join pnl_line p
          on p.org_id = ${orgId} and p.key = imp.pnl_line_key
          where imp.initiative_id = i.id order by imp.updated_at desc limit 1) as pnl_line,
        (select imp.pnl_line_key from initiative_impact imp where imp.initiative_id = i.id
          order by imp.updated_at desc limit 1) as pnl_key,
        (select s.to_level from maturity_step s where s.initiative_id = i.id
          order by s.decided_at desc, s.to_level desc limit 1) as level
      from initiative i
      join relationship r on r.id = i.relationship_id
      join organization o on o.id = r.supplier_org_id
      left join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
      where i.id = ${first.initiative_id}`)
  ).rows[0];
  const plans = (
    await tx.execute<{ month: string | Date; value_cents: string | number }>(sql`
      select month, value_cents from initiative_value
      where initiative_id = ${first.initiative_id} and kind = 'plan'
        and month between ${from}::date and ${to}::date`)
  ).rows;
  const planOf = (month: string) => {
    const row = plans.find((entry) => dateOf(entry.month) === month);
    return row ? Number(row.value_cents) : null;
  };
  const months: ValueFolderMonth[] = rows.map((row) => ({
    month: dateOf(row.month),
    cents: Number(row.value_cents),
    planCents: planOf(dateOf(row.month)),
    inputs: Object.fromEntries(
      Object.entries(row.inputs ?? {}).map(([key, value]) => [key, String(value)]),
    ),
  }));
  const [baseline] = (
    await tx.execute<{ inputs: Record<string, unknown>; frozen_at: Date | string | null }>(sql`
      select inputs, frozen_at from initiative_baseline
      where initiative_id = ${first.initiative_id} and version = ${first.baseline_version}`)
  ).rows;
  const baselineInputs = Object.fromEntries(
    Object.entries(baseline?.inputs ?? {}).map(([key, value]) => [key, String(value)]),
  );
  const [evidence] = (
    await tx.execute<{ evidence: string; decided_by_name: string; decided_at: Date | string }>(sql`
      select evidence, decided_by_name, decided_at from maturity_step
      where initiative_id = ${first.initiative_id} and to_level = 4
      order by decided_at desc limit 1`)
  ).rows;
  const [computed] = (
    await tx.execute<{ at: Date | string | null }>(sql`select max(entered_at) as at
      from initiative_input_month where initiative_id = ${first.initiative_id} and kind = 'actual'
        and month between ${from}::date and ${to}::date`)
  ).rows;
  const deferrals = (
    await tx.execute<{ reason: string; deferred_by_name: string; deferred_at: Date | string }>(sql`
      select reason, deferred_by_name, deferred_at from value_deferral
      where initiative_id = ${first.initiative_id}
        and period_from <= ${to}::date and period_to >= ${from}::date
      order by deferred_at desc`)
  ).rows;
  const [validation] = (
    await tx.execute<{
      status: string;
      comment: string | null;
      decided_by_name: string | null;
      decided_at: Date | string | null;
    }>(sql`select status, comment, decided_by_name, decided_at from initiative_validation
      where initiative_id = ${first.initiative_id}
        and period_from <= ${to}::date and period_to >= ${from}::date
      order by requested_at desc, id desc limit 1`)
  ).rows;
  const calendar = await calendarOf(tx, orgId);
  const year = periodRange('jahr', calendar);
  const [secured] = (
    await tx.execute<{ cents: string | number | null }>(sql`select sum(b.value_cents) as cents
      from value_booking b join relationship r on r.id = b.relationship_id
      where r.buyer_org_id = ${orgId} and b.value_type = 'ebit' and b.state = 'bestaetigt'
        and (b.confirmed_at at time zone 'Europe/Berlin')::date >= ${year.from}::date
        and (b.confirmed_at at time zone 'Europe/Berlin')::date < ${year.to}::date
        and not exists (select 1 from savings_reference s where s.initiative_id = b.initiative_id)`)
  ).rows;
  const [controlling] = (
    await tx.execute<{ value: { name?: string } | null }>(sql`select value from org_setting
      where org_id = ${orgId} and key = 'controlling_contact'`)
  ).rows;
  const state: ValueFolderState = rows.every((row) => row.state === 'bestaetigt')
    ? 'bestaetigt'
    : rows.every((row) => row.state === 'freigegeben')
      ? 'freigegeben'
      : 'in_pruefung';
  const cents = months.reduce((sum, month) => sum + month.cents, 0);
  const planned = months.every((month) => month.planCents !== null)
    ? months.reduce((sum, month) => sum + (month.planCents ?? 0), 0)
    : null;
  const nowCents = Number(secured?.cents ?? 0);
  const last = rows.at(-1);
  return {
    id: first.id,
    relationshipId: first.relationship_id,
    relationshipName: initiative?.relationship_name ?? '',
    initiativeId: first.initiative_id,
    initiativeTitle: initiative?.title ?? '',
    valueType: first.value_type,
    lever: first.lever,
    // Eigene GuV-Zeilen legt die Organisation beim ersten Lesen an; bis dahin gelten die Standardnamen
    pnlLine:
      initiative?.pnl_line ??
      defaultPnlLines.find((line) => line.key === initiative?.pnl_key)?.name ??
      null,
    currency: first.currency,
    state,
    months,
    cents,
    planCents: planned,
    planDeviationPct: planned ? Math.round((cents / planned - 1) * 100) : null,
    rule: {
      templateVersion: first.lever_template_version,
      baselineVersion: first.baseline_version,
      baseline: baselineInputs,
      frozenAt: iso(baseline?.frozen_at ?? null),
    },
    evidence: evidence
      ? {
          text: evidence.evidence,
          byName: evidence.decided_by_name,
          at: iso(evidence.decided_at) ?? '',
        }
      : null,
    attention: attentionOf(first.lever, baselineInputs, months),
    computedAt: iso(computed?.at ?? null),
    release:
      last?.released_at && last.released_by_name
        ? { byName: last.released_by_name, at: iso(last.released_at) ?? '' }
        : null,
    confirmation:
      state === 'bestaetigt' && last?.confirmed_at
        ? {
            byName: last.confirmed_by_name ?? '',
            at: iso(last.confirmed_at) ?? '',
            realized: (initiative?.level ?? 1) >= 5,
          }
        : null,
    deferrals: deferrals.map((row) => ({
      reason: row.reason,
      byName: row.deferred_by_name,
      at: iso(row.deferred_at) ?? '',
    })),
    rejection:
      state === 'in_pruefung' && validation?.status === 'rejected'
        ? {
            reason: validation.comment ?? '',
            byName: validation.decided_by_name ?? '',
            at: iso(validation.decided_at) ?? '',
          }
        : null,
    securedNowCents: nowCents,
    securedAfterCents:
      first.value_type === 'ebit' && state !== 'bestaetigt' ? nowCents + cents : nowCents,
    owner: initiative?.owner ?? '',
    controlling: controlling?.value?.name ?? null,
    token: folderToken(
      rows.map((row) => ({ id: row.id, cents: Number(row.value_cents), state: row.state })),
    ),
    can: rights(state),
  };
}
