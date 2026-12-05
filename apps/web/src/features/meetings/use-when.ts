import { useLocale } from '@/lib/i18n';

// TE-01 (K3-a.2): Tag, Uhrzeit und Datumskreis eines Termins in Berlin; für den Kopf des Termins
// beim Käufer und beim Lieferanten (L5-Termin)

const zone = 'Europe/Berlin';

export function useWhen() {
  const { locale } = useLocale();
  const tag = locale === 'de' ? 'de-DE' : 'en-GB';
  const weekday = new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: zone });
  const day = new Intl.DateTimeFormat(tag, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: zone,
  });
  const time = new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit', timeZone: zone });
  return {
    day: (value: Date) => `${weekday.format(value).replace('.', '')} ${day.format(value)}`,
    time: (value: Date) => time.format(value),
    /** Tag in Berlin als JJJJ-MM-TT für den Datumskreis */
    iso: (value: Date) =>
      new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: zone,
      }).format(value),
  };
}
