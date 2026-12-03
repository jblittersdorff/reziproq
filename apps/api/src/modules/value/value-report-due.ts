import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import { type DueItem, reportPeriodOn, reportSlug } from '@reziproq/shared';
import { berlinDate } from '../today/berlin.js';

// WB-01 (K4-f.2, E-K4-32): Wer den Wertbericht senden darf und die Frist in Heute.

/** Senden dürfen Admin und Lead einer aktiven Warengruppe (wie die Kostensätze, E-K4-3) */
export async function maySendReport(
  tx: TenantTransaction,
  user: { userId: string; admin: boolean },
): Promise<boolean> {
  if (user.admin) return true;
  const [row] = (
    await tx.execute<{ lead: boolean }>(sql`select exists (select 1 from material_group
      where lead_user_id = ${user.userId} and active) as lead`)
  ).rows;
  return row?.lead === true;
}

/** Empfänger aus den Einstellungen „Wert“: eine Person der Organisation mit Mail */
export async function reportRecipientOf(
  tx: TenantTransaction,
  orgId: string,
): Promise<{ userId: string; name: string; email: string; locale: string | null } | null> {
  const [row] = (
    await tx.execute<{ id: string; name: string; email: string | null; locale: string | null }>(sql`
      select u.id, u.name, u.email, u.locale from org_setting s
      join app_user u on u.id = s.value->>'userId' and u.organization_id = s.org_id
      where s.org_id = ${orgId} and s.key = 'value_report_recipient'`)
  ).rows;
  return row?.email
    ? { userId: row.id, name: row.name, email: row.email, locale: row.locale }
    : null;
}

/**
 * „Wertbericht <Monat> prüfen und an <Empfängerin> senden“ bei den Admins, für den Entwurf des
 * laufenden Berichtsmonats, bis er gesendet ist. Frist: vier Wochen nach dem Entwurf (E-K4-31).
 */
export async function valueReportDueItems(
  tx: TenantTransaction,
  input: { orgId: string; userId: string; admin: boolean },
): Promise<DueItem[]> {
  // E-K4-32: Die Frist hat, wer den Bericht verantwortet (Admin); senden dürfen auch Leads
  if (!input.admin) return [];
  const period = reportPeriodOn(berlinDate(currentTime()));
  const [row] = (
    await tx.execute<{ id: string; due_on: Date | string }>(sql`select id, due_on
      from value_report where org_id = ${input.orgId} and period = ${period}
        and status = 'entwurf'`)
  ).rows;
  if (!row) return [];
  const recipient = await reportRecipientOf(tx, input.orgId);
  const dueOn =
    row.due_on instanceof Date ? row.due_on.toISOString().slice(0, 10) : String(row.due_on);
  return [
    {
      id: row.id,
      kind: 'value_report',
      supplier: '',
      // Berichtsmonat als Datum; die Oberfläche schreibt den Monat in ihrer Sprache
      detail: period,
      dueDate: dueOn.slice(0, 10),
      href: `/wert/bericht/${reportSlug(period)}`,
      ...(recipient ? { person: recipient.name } : {}),
    },
  ];
}
