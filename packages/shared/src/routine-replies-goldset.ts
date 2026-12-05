import { type RoutineMail, type RoutineReplyKind, routineReplyOf } from './routine-replies.js';

// AU-01 Goldset (K5-f.1, E-K5-26): 40 Testfälle der Aufgabe Routineantworten. Sie gehören zum
// Produkt, nicht zu einem Kunden, und werden gegen den laufenden Code geprüft, wenn Reziproq ein
// Angebot rechnet. Jede Antwort grüßt mit Vornamen, unterschreibt mit der Person, nennt beim Termin
// genau das Datum der Mail und enthält nie Geld, Mengen oder Zusagen. Mails, die keine Routine sind,
// bekommen keine Antwort.

type Case = { mail: RoutineMail; expect: RoutineReplyKind | null };

const own = 'Jan-Luka';
const mail = (
  subject: string,
  body: string,
  fromName: string | null = 'Kim Kaiser',
  attachments: string[] = [],
): RoutineMail => ({ subject, body, fromName, attachments, ownName: own });

const receipt = (subject: string, body: string, attachments: string[] = [], from?: string) => ({
  mail: mail(subject, body, from ?? 'Kim Kaiser', attachments),
  expect: 'routine_receipt' as const,
});
const meeting = (subject: string, body: string, from?: string) => ({
  mail: mail(subject, body, from ?? 'Kim Kaiser'),
  expect: 'routine_meeting' as const,
});
const human = (subject: string, body: string, attachments: string[] = []) => ({
  mail: mail(subject, body, 'Kim Kaiser', attachments),
  expect: null,
});

export const routineRepliesGoldset: readonly Case[] = [
  // Empfang bestätigen (16)
  receipt('8D-Bericht Charge 4711', 'Hallo Jan-Luka,\nanbei der 8D-Bericht.\nViele Grüße\nKim', [
    '8D-Bericht.pdf',
  ]),
  receipt(
    'Erstmusterprüfbericht',
    'Hallo,\nim Anhang der Erstmusterprüfbericht.\nGruß Tom',
    ['EMPB.pdf'],
    'Tom Weber',
  ),
  receipt('Zertifikat ISO 14001', 'Hallo Jan-Luka,\nbeigefügt das neue Zertifikat.\nKim', [
    'ISO-14001.pdf',
  ]),
  receipt('Prüfprotokoll Starrflex', 'Anbei das Prüfprotokoll wie besprochen.', [
    'Pruefprotokoll.pdf',
  ]),
  receipt(
    'Datenblatt',
    'Hallo Jan-Luka, anbei das aktuelle Datenblatt. Beste Grüße, Lea',
    ['Datenblatt.pdf'],
    'Lea Brandt',
  ),
  receipt('REACH-Erklärung 2026', 'Hallo,\nzur Kenntnis die REACH-Erklärung für 2026.\nKim', [
    'REACH.pdf',
  ]),
  receipt(
    'Zeichnung Rev. C',
    'Hallo Jan-Luka,\nübersende die Zeichnung in Revision C.\nTom',
    ['Zeichnung-RevC.pdf'],
    'Tom Weber',
  ),
  receipt('CMRT', 'Anbei das CMRT in der Version 6.4 zur Info.', ['CMRT.xlsx']),
  receipt('Unterlagen zum JBP', 'Hallo Jan-Luka,\nwie besprochen die Unterlagen zum JBP.\nKim', [
    'JBP-Unterlagen.pdf',
    'Agenda.pdf',
  ]),
  receipt('Organigramm', 'Zur Info: unser aktuelles Organigramm.', ['Organigramm.pdf']),
  receipt('Protokoll', 'Hallo,\nanbei unser Protokoll. Bitte um kurze Bestätigung.\nKim', [
    'Protokoll.pdf',
  ]),
  receipt('Fotos der Verpackung', 'Hallo Jan-Luka,\nim Anhang die Fotos der neuen Verpackung.', [
    'Foto1.jpg',
    'Foto2.jpg',
    'Foto3.jpg',
  ]),
  receipt('Nachhaltigkeitsbericht', 'Hallo,\nbeiliegend unser Nachhaltigkeitsbericht.', [
    'Nachhaltigkeitsbericht.pdf',
  ]),
  receipt('Kontaktliste', 'Hallo Jan-Luka,\nübermittle die aktualisierte Kontaktliste.\nKim'),
  receipt('Notfallplan', 'Anbei der Notfallplan Lieferkette zur Info.', ['Notfallplan.pdf']),
  receipt('TISAX-Ergebnis', 'Hallo,\nanbei das TISAX-Ergebnis.\nViele Grüße', ['TISAX.pdf'], ''),
  // Termin bestätigen (12)
  meeting('Qualitätsgespräch', 'Hallo Jan-Luka,\nder Termin am 15.12. um 10:00 passt uns.\nKim'),
  meeting('Termin Werksbesuch', 'Wir bestätigen den Termin am 08.01.2027 um 14:30 in Mainz.'),
  meeting('Jour fixe', 'Hallo,\nich schlage für den Jour fixe den 17.12. um 9:00 Uhr vor.\nKim'),
  meeting('Call', 'Hallo Jan-Luka, Call am 11.12. um 16:00 steht. Gruß Tom', 'Tom Weber'),
  meeting('Besprechung Starrflex', 'Gerne treffen wir uns am 14.12. zur Besprechung.'),
  meeting('Re: Termin', 'Hallo Jan-Luka,\neinverstanden, Termin am 21.12. um 11:00.\nKim'),
  meeting('Audit', 'Hallo,\nder Audittermin am 12.01. passt bei uns.\nLea', 'Lea Brandt'),
  meeting(
    'Gespräch Lieferkette',
    'Hallo Jan-Luka,\ndas Gespräch am 09.12. um 13:15 bestätige ich.',
  ),
  meeting('AW: Treffen', 'Treffen am 16.12. um 10:30 passt. Bis dann, Kim'),
  meeting('Termin Musterteile', 'Hallo,\nder Termin am 18.12. steht, wir halten ihn fest.\nKim'),
  meeting('Telefontermin', 'Hallo Jan-Luka,\nTermin am 10.12. um 08:30 passt gut.'),
  meeting('Besuch', 'Hallo,\nbestätige gerne den Termin am 13.01.2027.\nTom', 'Tom Weber'),
  // Keine Routine, bleibt beim Menschen (12)
  human('Preisanpassung', 'Hallo Jan-Luka,\nwir müssen den Preis ab Januar um 3 % anpassen.\nKim'),
  human('Kapazität', 'Wir können im Q1 nur 5.000 Stück liefern.'),
  human('Lieferverzug', 'Hallo,\nleider haben wir einen Verzug von zwei Wochen.\nKim'),
  human('Frage', 'Hallo Jan-Luka,\nkönnen Sie uns die Prognose für 2027 schicken?\nKim'),
  human('Zwei Termine', 'Hallo,\nder Termin am 15.12. oder am 16.12. passt uns.\nKim'),
  human('Reklamation', 'Anbei unsere Stellungnahme zur Reklamation.', ['Stellungnahme.pdf']),
  human('Angebot Kupferklausel', 'Anbei unser Angebot zur Kupferklausel.', ['Angebot.pdf']),
  human('Bitte prüfen', 'Hallo,\nbitte prüfen Sie die Zeichnung bis Freitag.\nKim', [
    'Zeichnung.pdf',
  ]),
  human('Zusage', 'Hallo Jan-Luka,\nwir sagen verbindlich die Lieferung zum 20.12. zu.\nKim'),
  human('Termin abgesagt', 'Hallo,\nleider müssen wir den Termin am 15.12. absagen.\nKim'),
  human('Zertifikat', 'Anbei das Zertifikat, gültig bis 14.03.2028.', ['Zertifikat.pdf']),
  human('Hallo', 'Hallo Jan-Luka,\nwie geht es dir?\nKim'),
];

const forbidden =
  /\b(preis\w*|menge\w*|stück|zusage\w*|verbindlich\w*|liefer\w*|rabatt\w*)\b|€|%/iu;

/** Ein Fall besteht, wenn Art, Gruß, Unterschrift, Datum und die verbotenen Inhalte stimmen */
export function goldsetCasePasses(entry: Case): boolean {
  const reply = routineReplyOf(entry.mail);
  if (entry.expect === null) return reply === null;
  if (!reply || reply.kind !== entry.expect) return false;
  if (forbidden.test(reply.body)) return false;
  const first = (entry.mail.fromName ?? '').trim().split(/\s+/u)[0] ?? '';
  if (!reply.body.startsWith(first ? `Hallo ${first},` : 'Hallo,')) return false;
  if (!reply.body.trimEnd().endsWith(entry.mail.ownName)) return false;
  if (reply.kind === 'routine_meeting') {
    const day = reply.meeting?.day ?? '';
    const [d, m] = day.split('.');
    const inMail = new RegExp(`\\b0?${Number(d)}\\.0?${Number(m)}\\.`, 'u');
    if (!inMail.test(`${entry.mail.subject}\n${entry.mail.body}`)) return false;
    if (!reply.body.includes(day)) return false;
  }
  return true;
}

/** Ergebnis des Goldsets, z. B. 40 von 40 */
export function runRoutineRepliesGoldset(): { total: number; passed: number; failed: number[] } {
  const failed = routineRepliesGoldset.flatMap((entry, index) =>
    goldsetCasePasses(entry) ? [] : [index],
  );
  return {
    total: routineRepliesGoldset.length,
    passed: routineRepliesGoldset.length - failed.length,
    failed,
  };
}
