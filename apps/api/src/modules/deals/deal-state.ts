import type { DealOfferKind, DealStatus, DealTerm } from '@reziproq/shared';

// DL-01 (K5-c): reine Regeln des Deals, ohne Datenbank; genutzt vom Dienst und von den Folgen.

/** Stand eines Deals aus seinen Fassungen (E-K5-14): die jüngste entscheidet */
export function dealStatus(offers: { kind: DealOfferKind; secondPending: boolean }[]): DealStatus {
  const latest = offers.at(-1);
  if (!latest) return 'vorgeschlagen';
  if (latest.secondPending) return 'wartet_auf_zweite_person';
  switch (latest.kind) {
    case 'vorschlag':
      return 'vorgeschlagen';
    case 'gegenvorschlag':
    case 'annahme_mit_bedingung':
      return 'beantwortet';
    case 'annahme':
    case 'bestaetigung':
      return 'gilt';
    case 'ablehnung':
      return 'abgelehnt';
    case 'zurueckgezogen':
      return 'zurueckgezogen';
  }
}

/** Vereinbart: die Bedingungen der Fassung, die angenommen oder bestätigt wurde */
export function agreedTerms(offers: { kind: DealOfferKind; terms: DealTerm[] }[]): DealTerm[] {
  const latest = offers.at(-1);
  if (!latest || (latest.kind !== 'annahme' && latest.kind !== 'bestaetigung')) return [];
  const accepted = [...offers]
    .reverse()
    .find((offer) => offer.kind !== 'annahme' && offer.kind !== 'bestaetigung');
  return accepted?.terms ?? [];
}

const months: Record<string, number> = {
  januar: 1,
  january: 1,
  februar: 2,
  february: 2,
  märz: 3,
  maerz: 3,
  march: 3,
  april: 4,
  mai: 5,
  may: 5,
  juni: 6,
  june: 6,
  juli: 7,
  july: 7,
  august: 8,
  september: 9,
  oktober: 10,
  october: 10,
  november: 11,
  dezember: 12,
  december: 12,
};

const iso = (year: number, month: number, day: number): string | null => {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? date.toISOString().slice(0, 10)
    : null;
};

/** Ohne Datum in der Bedingung: so viele Tage nach dem Tag, an dem der Deal gilt */
export const followupDays = 14;

/** Datum aus „ab“ einer Bedingung: „ab 01.04.2027“, sonst der Monatserste („ab Januar 2027“) */
export function dateOf(from: string | null): string | null {
  const text = (from ?? '').toLowerCase();
  const day = /(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(text);
  if (day) {
    const date = iso(Number(day[3]), Number(day[2]), Number(day[1]));
    if (date) return date;
  }
  const month = /([a-zä]+)\s+(\d{4})/.exec(text);
  const number = month ? months[month[1] ?? ''] : undefined;
  return month && number ? iso(Number(month[2]), number, 1) : null;
}

/**
 * Frist der Zusage zu einer Bedingung (K5-c.3): das Datum aus „ab“, sonst 14 Tage nach heute.
 * `today` als JJJJ-MM-TT in Berlin.
 */
export function dueOf(from: string | null, today: string): string {
  const date = dateOf(from);
  if (date) return date;
  const next = new Date(`${today}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + followupDays);
  return next.toISOString().slice(0, 10);
}
