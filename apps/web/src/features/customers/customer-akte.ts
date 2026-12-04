import type {
  AkteShared,
  CustomerAkteHead,
  CustomerRating,
  JbpApprovalView,
} from '@reziproq/shared';
import { isNear } from '@/features/akte/akte-view';

// LP-01 (K5-b.2): Rechnungen der Akte beim Lieferanten ohne Oberfläche, damit sie sich einzeln
// prüfen lassen. Alles hier liest nur, was die Akte ohnehin zeigt (G-6: Sätze aus belegten Zahlen).

/** Bisherige Seiten unter /kunden/<id>, bis ihr Paket sie ersetzt (wie E-K2-12 beim Käufer) */
export const customerPage = (relationshipId: string, path = '') =>
  `/kunden/${relationshipId}${path}`;

/**
 * „Als Nächstes“ in der Akte (T5-07, „je nach Zeitpunkt“): der dringendste Schritt, den die
 * eigene Seite in der Mitte tun kann. Zuerst eine Freigabe des Plans, die auf euch wartet, dann
 * eine fehlende Unterschrift unter der Scorecard, sonst der nächste wichtige Termin in den
 * nächsten 14 Tagen. Zusagen bestätigen kommt mit Heute beim Lieferanten (K5-b.3, T5-01).
 */
export type CustomerNextStep =
  | { kind: 'plan'; year: number | null; version: number; href: string }
  | { kind: 'scorecard'; year: number | null; href: string }
  | { kind: 'meeting'; title: string; startsAt: string; href: string };

export function customerNextStep({
  relationshipId,
  akte,
  head,
  approval,
  today,
}: {
  relationshipId: string;
  akte: AkteShared;
  head: CustomerAkteHead;
  approval: JbpApprovalView | null | undefined;
  today: string;
}): CustomerNextStep | null {
  if (approval?.hasPlan && approval.step === 'supplier' && approval.canDecide) {
    return {
      kind: 'plan',
      year: akte.plan?.year ?? null,
      version: approval.version,
      href: customerPage(relationshipId, '/plan/freigabe'),
    };
  }
  const card = akte.scorecard;
  if (card?.signed.counterpart && !card.signed.own) {
    return {
      kind: 'scorecard',
      year: akte.plan?.year ?? null,
      href: customerPage(relationshipId, '/plan/scorecard/unterschreiben'),
    };
  }
  const meeting = head.nextMeeting;
  if (meeting && isNear(berlinDay(meeting.startsAt), today)) {
    return {
      kind: 'meeting',
      title: meeting.title,
      startsAt: meeting.startsAt,
      href: customerPage(relationshipId, `/umsetzung/termine/${meeting.id}`),
    };
  }
  return null;
}

/** Teile der Zeile Kundenwert: „A-Kunde · 4,2 Mio. € Umsatz 2026 · 38 % eures Umsatzes in Leiterplatten“ */
export function ratingParts(
  rating: CustomerRating,
  money: (cents: number, currency: string) => string,
  locale: 'de' | 'en',
): string[] {
  const de = locale === 'de';
  return [
    de ? `${rating.rating}-Kunde` : `${rating.rating} customer`,
    rating.revenue && rating.year
      ? de
        ? `${money(rating.revenue.amountCents, rating.revenue.currency)} Umsatz ${rating.year}`
        : `${money(rating.revenue.amountCents, rating.revenue.currency)} revenue ${rating.year}`
      : null,
    rating.sharePercent !== null
      ? de
        ? `${rating.sharePercent} % eures Umsatzes${rating.productLine ? ` in ${rating.productLine}` : ''}`
        : `${rating.sharePercent} % of your revenue${rating.productLine ? ` in ${rating.productLine}` : ''}`
      : null,
  ].filter((part): part is string => part !== null);
}

/** Tag eines Zeitpunkts in Berlin (JJJJ-MM-TT) */
export function berlinDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}
