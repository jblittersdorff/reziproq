import { type DemoRunKey, demoRunKeys } from '@reziproq/shared';
import { berlinDate, berlinTime } from '../today/berlin.js';

// DM-01 (K1-g.1): Zeitplan der Demo-Uhr. Die Zeiten folgen dem Betrieb, in Berlin: Wertfinder am 1.
// des Monats um 05:00, Zusagen nachhalten und Triage um 06:00, Hinweise um 07:30. Briefing und Ergebnis-Aufgabe laufen im
// Betrieb alle 15 Minuten, hier an jedem Haltepunkt der Uhr. Andere Jobs (Erinnerungen,
// Benachrichtigungen, Warengruppen) kommen dazu, sobald ein Drehbuch sie braucht.

interface DailyRun {
  key: Exclude<DemoRunKey, 'briefing'>;
  hour: number;
  minute: number;
  /** nur am 1. des Monats */
  monthly?: boolean;
}

const dailyRuns: DailyRun[] = [
  { key: 'wertfinder', hour: 5, minute: 0, monthly: true },
  // K2-b.6: Zusagen nachhalten um 06:00 wie im Betrieb, vor der Triage (Reihenfolge demoRunKeys)
  { key: 'nachhalten', hour: 6, minute: 0 },
  // K2-e.2: Bewertung vorausfüllen um 06:00 wie im Betrieb, vor der Triage
  { key: 'bewertung', hour: 6, minute: 0 },
  // K2-f.2: Feedback vorbereiten um 06:00 wie im Betrieb, vor der Triage
  { key: 'feedback', hour: 6, minute: 0 },
  // K2-f.4: Einladen (Erinnern am Vortag, Entwürfe) um 06:00 wie im Betrieb, vor der Triage
  { key: 'einladung', hour: 6, minute: 0 },
  // K2-g.1b: Mandat ableiten um 06:00 wie im Betrieb, vor der Triage
  { key: 'mandat', hour: 6, minute: 0 },
  // K3-c.4 (BE-01): an offene Beiträge zwei Tage vor der Frist erinnern, 06:00 vor der Triage
  { key: 'beitraege', hour: 6, minute: 0 },
  // K3-e.4 (PR-01, T3-PR2): Rohtext nach der Aufbewahrung löschen, 06:00 wie im Betrieb
  { key: 'transkripte', hour: 6, minute: 0 },
  // K4-f.1 (WB-01): Wertbericht am ersten Montag entwerfen, sonst fortschreiben, 06:00 vor der Triage
  { key: 'wertbericht', hour: 6, minute: 0 },
  // K6-e (MS-01, E-K6-16, E-K6-18): Marktsignale prüfen, dann Strategien fortschreiben, 06:00
  { key: 'marktsignale', hour: 6, minute: 0 },
  { key: 'strategie', hour: 6, minute: 0 },
  // K8-b.1 (WZ-01): Soll-Kosten rechnen, danach Annahmen und Ziele, 06:00 vor der Triage
  { key: 'sollkosten', hour: 6, minute: 0 },
  // K8-a.2 (WT-01): Annahmen und Ziele der geltenden Strategien, 06:00 vor der Triage
  { key: 'hypothesen', hour: 6, minute: 0 },
  { key: 'triage', hour: 6, minute: 0 },
  { key: 'hinweise', hour: 7, minute: 30 },
];

function nextDay(date: string): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}

/** Der nächste 06:00-Lauf in Berlin nach from („Neuer Tag“) */
export function nextMorningRun(from: Date): Date {
  const today = berlinTime(berlinDate(from), 6);
  return today > from ? today : berlinTime(nextDay(berlinDate(from)), 6);
}

/**
 * Die Läufe zwischen from (ausschließlich) und to (einschließlich) in zeitlicher Reihenfolge (T1-DM5).
 * Zur selben Zeit gilt die Reihenfolge von demoRunKeys: Das Briefing läuft vor der Triage, damit
 * sie es schon sieht. Am Ziel läuft das Briefing immer.
 */
export function dueRuns(from: Date, to: Date): { key: DemoRunKey; at: Date }[] {
  const runs: { key: DemoRunKey; at: Date }[] = [];
  for (let day = berlinDate(from); day <= berlinDate(to); day = nextDay(day)) {
    for (const run of dailyRuns) {
      if (run.monthly && !day.endsWith('-01')) continue;
      const at = berlinTime(day, run.hour, run.minute);
      if (at > from && at <= to) runs.push({ key: run.key, at });
    }
  }
  const stops = new Set([...runs.map((run) => run.at.getTime()), to.getTime()]);
  for (const stop of stops) runs.push({ key: 'briefing', at: new Date(stop) });
  const order = (key: DemoRunKey) => demoRunKeys.indexOf(key);
  return runs.sort((a, b) => a.at.getTime() - b.at.getTime() || order(a.key) - order(b.key));
}
