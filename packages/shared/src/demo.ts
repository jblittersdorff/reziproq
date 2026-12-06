import { z } from 'zod';
import { aiModeValues } from './ai-gateway.js';
import { dealStatuses } from './deals.js';
import { orgRoles } from './permissions.js';

// DM-01, E-K0-05 (K1-b.2): Demo-Sitzung je Person im Demo-Mandanten, ohne Zitadel. Nur lokal mit
// DEMO_SESSIONS=true und nie im Betrieb; außerhalb antwortet die API mit 404.

export const demoPersonSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  orgId: z.uuid(),
  orgName: z.string(),
  orgRole: z.enum(orgRoles),
  /** Käuferseite (z. B. Hollmann) oder Lieferant (z. B. Rheintal) */
  buyer: z.boolean(),
});
export type DemoPerson = z.infer<typeof demoPersonSchema>;

export const demoPersonsSchema = z.object({ persons: z.array(demoPersonSchema) });
export type DemoPersons = z.infer<typeof demoPersonsSchema>;

export const startDemoSessionSchema = z.object({ userId: z.string().min(1).max(200) }).strict();
export type StartDemoSession = z.infer<typeof startDemoSessionSchema>;

export const demoSessionSchema = z.object({
  accessToken: z.string().min(1),
  expiresAt: z.iso.datetime({ offset: true }),
  person: demoPersonSchema,
});
export type DemoSession = z.infer<typeof demoSessionSchema>;

// DM-01 (K1-g): Demo-Regie. Die Uhr rückt nur vorwärts; „Auf Datum springen“ landet um 07:30 in
// Berlin und führt unterwegs alle fälligen Läufe aus (T1-DM5). Zurücksetzen lädt den Stand „start“.

/** Stationen der Demo-Uhr aus DM-01 (Abschnitt Uhr), Ziele für „Auf Datum springen“ */
export const demoStations = [
  '2026-12-03',
  '2026-12-04',
  '2026-12-09',
  '2026-12-10',
  '2026-12-11',
  '2026-12-14',
  '2026-12-17',
  '2026-12-21',
  // Demo-Folge K8 (E-K8-25): Rheintal bestätigt die Kupferklausel (Vorlage K8-Warengruppe)
  '2026-12-22',
  '2027-01-18',
  '2027-02-03',
  '2027-02-04',
  '2027-02-05',
  // Demo-Folge K8 (E-K8-25): Rheintal legt den Kapazitätsplan vor, vor der Frist von H3 (28.02.)
  '2027-02-26',
  '2027-03-03',
] as const;

/** Läufe, die die Regie beim Vorrücken der Uhr ausführt, in dieser Reihenfolge je Zeitpunkt */
// K2-b.6: nachhalten (Zusagen nachhalten, ZQ-01 Regel 5) läuft um 06:00 vor der Triage
export const demoRunKeys = [
  'wertfinder',
  'briefing',
  'nachhalten',
  // K2-e.2: Bewertung vorausfüllen um 06:00, vor der Triage
  'bewertung',
  // K2-f.2 (E-K2-39): Feedback vorbereiten um 06:00, vor der Triage
  'feedback',
  // K2-f.4 (E-K2-47, E-K2-50): Einladen vorbereiten und an ablaufende Einladungen erinnern, 06:00
  'einladung',
  // K2-g.1b (E-K2-52): Mandat ableiten um 06:00, vor der Triage
  'mandat',
  // K3-c.4 (BE-01): an offene Beiträge zwei Tage vor der Frist erinnern, 06:00
  'beitraege',
  // K3-e.4 (PR-01, T3-PR2): Rohtext von Transkripten nach der Aufbewahrung löschen, 06:00
  'transkripte',
  // K4-f.1 (WB-01, E-K4-31): Wertbericht entwerfen oder fortschreiben, 06:00 vor der Triage
  'wertbericht',
  // K6-e (MS-01, E-K6-16): Marktsignale prüfen, danach Strategien fortschreiben (E-K6-18), 06:00
  'marktsignale',
  'strategie',
  // K8-b.1 (WZ-01): Soll-Kosten rechnen, 06:00 vor den Hypothesen
  'sollkosten',
  // K8-a.2 (WT-01): Annahmen und Ziele prüfen, 06:00 vor der Triage
  'hypothesen',
  'triage',
  'hinweise',
] as const;
export type DemoRunKey = (typeof demoRunKeys)[number];

/**
 * DM-01 Drehbuch K3 (K3-f.1): Sprungmarken der JBP-Woche (Berlin, Winterzeit: Mi 25.11. 08:00, Fr
 * 27.11. 12:05, Mo 30.11. 07:30, Fr 04.12. 10:30). Unterwegs laufen die fälligen Läufe wie bei „Auf
 * Datum springen“. Die Marke Fr 04.12., 12:05 ist „Termin beenden (Transkript)“, weil sie mehr tut,
 * als die Uhr zu stellen.
 */
export const demoMarks = [
  { key: 'beitraege', at: '2026-11-25T07:00:00.000Z' },
  { key: 'frist', at: '2026-11-27T11:05:00.000Z' },
  { key: 'teilen', at: '2026-11-30T06:30:00.000Z' },
  { key: 'termin', at: '2026-12-04T09:30:00.000Z' },
] as const;
export const demoMarkKeys = ['beitraege', 'frist', 'teilen', 'termin'] as const;
export type DemoMarkKey = (typeof demoMarkKeys)[number];

export const demoTimeRequestSchema = z.discriminatedUnion('aktion', [
  z.object({ aktion: z.literal('neuer_tag') }).strict(),
  z.object({ aktion: z.literal('stunde') }).strict(),
  z.object({ aktion: z.literal('datum'), datum: z.iso.date() }).strict(),
  z.object({ aktion: z.literal('marke'), marke: z.enum(demoMarkKeys) }).strict(),
]);
export type DemoTimeRequest = z.infer<typeof demoTimeRequestSchema>;

export const demoRunSchema = z.object({
  key: z.enum(demoRunKeys),
  at: z.iso.datetime({ offset: true }),
});
export type DemoRun = z.infer<typeof demoRunSchema>;

/**
 * K3-f.2 (E-K3-37): offener Link einer Person des Gegenübers, den die Regie im zweiten Fenster öffnen
 * kann; je Person der neueste (Beitrag oder Bestätigen)
 */
export const demoOpenLinkSchema = z.object({
  /** ID der Demo-Person, wie in /demo/als/<Person> */
  person: z.string().min(1),
  name: z.string(),
  /** Zusagen oder Anfragen auf dem Link */
  count: z.number().int().min(1),
  /** K4-c.5: value_confirmation für das Controlling der eigenen Seite (E-K4-12) */
  purpose: z.enum(['commitment', 'contribution', 'value_confirmation']),
});
export type DemoOpenLink = z.infer<typeof demoOpenLinkSchema>;

export const demoRegieSchema = z.object({
  demoNow: z.iso.datetime({ offset: true }),
  mode: z.enum(aiModeValues),
  /** Läufe der letzten Zeit-Aktion, für die Rückmeldung in der Regie */
  runs: z.array(demoRunSchema),
  /** K3-f.2: offene Links von Personen des Gegenübers */
  links: z.array(demoOpenLinkSchema).default([]),
});
export type DemoRegie = z.infer<typeof demoRegieSchema>;

/** DM-01 (K3-e.3): Regie „Termin beenden (Transkript)“; blockiert nennt, warum kein Transkript kam */
export const demoMeetingEndedSchema = demoRegieSchema.extend({
  transcriptBlocked: z.string().nullable(),
});
export type DemoMeetingEnded = z.infer<typeof demoMeetingEndedSchema>;

/**
 * DM-01 Drehbuch K4 Schritt 4 (K4-f.4, E-K4-35): „Monat vorspulen“ bis Mo 21.12., 07:30. Was
 * eingespielt wurde: abgeschlossene Monate aus dem ERP, Eilabrufe, und ob das Controlling Q3
 * bestätigt hat (nur nach der Freigabe in Schritt 2).
 */
export const demoMonthForwardEnd = '2026-12-21T06:30:00.000Z';
export const demoMonthForwardSchema = demoRegieSchema.extend({
  monthForward: z.object({
    closedMonths: z.array(z.string()),
    rushOrders: z.number().int(),
    controlling: z.enum(['bestaetigt', 'nicht_freigegeben', 'schon_bestaetigt']),
  }),
});
export type DemoMonthForward = z.infer<typeof demoMonthForwardSchema>;

/**
 * DM-01 „Stand laden“ (K4-f.5, E-K4-36): Zwischenstände der Drehbücher. K4 „21.12.“ entsteht beim
 * ersten Laden aus den Schritten 2 bis 4 und wird danach als Schnappschuss eingespielt.
 */
// SI-01 (K5-g.4, T5-SI3): Drehbuch „Deal Rheintal“, Stand vor Schritt 5
// K6-e.3 (DM-01 Drehbuch K6): „nach Freigabe“ mit fertigen Mandat-Vorschlägen
// K8-g (DM-01 Drehbuch K8): „nach Runde 2“ mit bestätigtem Angebot von Saar (Notfall im Drehbuch)
export const demoStands = ['k4_2112', 'k5_vor5', 'k6_freigabe', 'k8_runde2'] as const;
export type DemoStandKey = (typeof demoStands)[number];
export const demoStandRequestSchema = z.object({ stand: z.enum(demoStands) }).strict();
export type DemoStandRequest = z.infer<typeof demoStandRequestSchema>;
export const demoStandLoadedSchema = demoRegieSchema.extend({
  stand: z.object({ key: z.enum(demoStands), built: z.boolean() }),
});
export type DemoStandLoaded = z.infer<typeof demoStandLoadedSchema>;

/**
 * Signale der Regie (DM-01), die schon laufen; jedes geht durch dieselben Dienste wie das echte
 * Ereignis im Betrieb (T1-DM4). Die übrigen kommen mit den Kapiteln, die sie brauchen.
 */
// K2-g.3 (E-K2-53): „Mail mit Preis −4 %“ von Tom Weber, Zusatzfall „Mandat“ im Drehbuch K2.
// K4-d.4c (E-K4-25): „Eilabruf Rheintal“ als Abruf aus dem ERP (Drehbuch K1, Schritt 7)
export const demoSignalKeys = [
  'mail_kim_kaiser',
  'mail_preis_rheintal',
  'eilabruf_rheintal',
  // AU-01 (K5-f.4, DM-01 „Autonomie wird verdient“): Quote für das Angebot und eine Routine-Mail
  'annahmequote_setzen',
  'mail_8d_bericht',
  // SI-01 (K5-g.1): Drehbuch „Deal Rheintal“, Schritt 2; der Simulator sendet als Kim Kaiser
  'rheintal_schlaegt_deal_vor',
  // MS-01 (K6-e.3): Drehbuch K6, Schritt 2; Novemberwert der Kupferkurve, dann der 06:00-Lauf
  'kupferpreis_plus_8',
  // PO-01 Ablauf 7 (K7-b.1): Drehbuch K7, Schritt 4; Angebot von Lea Brandt mit Basis November
  'mail_kupferangebot',
  // WT-01 (K8-a.2): Drehbuch K8, Schritt 1; Moldau verschiebt die Erstmusterprüfung auf 31.05.
  'erstmuster_moldau',
  // VG-01 (K8-d.2): Drehbuch K8, Schritt 5; Anfragen vom 20.01., vier Angebote Mehrlagen
  'angebote_mehrlagen',
  // SI-01 (K8-g): Drehbuch K8, Schritt 6; der Simulator spielt Lena Schuster bei Saar und bestätigt
  // das Angebot, das die Agenten ausgehandelt haben (mit Token, wie ein Mensch)
  'saar_bestaetigt',
  // Demo-Folge K8 (E-K8-25): Rheintal bucht die Zusagen aus dem JBP als gehalten, an denen H5 und
  // H3 hängen: Kupferklausel mit Basis Oktober (Di 22.12.), Kapazitätsplan 2028 (vor dem 28.02.)
  'kupferklausel_bestaetigt',
  'kapazitaetsplan_rheintal',
] as const;
export type DemoSignalKey = (typeof demoSignalKeys)[number];

export const demoSignalRequestSchema = z.object({ key: z.enum(demoSignalKeys) }).strict();
export type DemoSignalRequest = z.infer<typeof demoSignalRequestSchema>;

/** Ergebnis eines Signals: was der Dienst daraus gemacht hat */
export const demoSignalResultSchema = z.object({
  key: z.enum(demoSignalKeys),
  status: z.enum(['applied', 'ignored', 'rejected', 'failed']),
  objectType: z.string().nullable(),
});
export type DemoSignalResult = z.infer<typeof demoSignalResultSchema>;

/**
 * SI-01 (K5-g.1, E-K5-29): ein Zug des Simulators als Kim Kaiser im Drehbuch „Deal Rheintal“;
 * action null, wenn sie nicht am Zug ist
 */
export const demoSimulatorStepSchema = z.object({
  action: z.enum(['vorschlag', 'bestaetigung']).nullable(),
  dealId: z.uuid().nullable(),
  status: z.enum(dealStatuses).nullable(),
});
export type DemoSimulatorStep = z.infer<typeof demoSimulatorStepSchema>;

/**
 * Drehbücher im Zwei-Fenster-Modus: „Deal Rheintal“ (SI-01, K5-g.2) und die Verhandlung mit Saar im
 * Drehbuch K8 (DM-01 Schritt 6, SI-01 ab Kapitel 8)
 */
export const demoScripts = ['deal_rheintal', 'k8_verhandlung'] as const;
export type DemoScriptKey = (typeof demoScripts)[number];

/** Ein Fenster: Person der Demo (wie in /demo/als/<Person>) und die Seite, auf der es beginnt */
export const demoPaneSchema = z.object({ person: z.string().min(1), path: z.string() });
export type DemoPane = z.infer<typeof demoPaneSchema>;

/**
 * SI-01 (K5-g.2): Stand des Drehbuchs für die Regie-Leiste und die Prüfpunkte im Zwei-Fenster-Modus.
 * Abgeleitet aus dem, was in der Mitte steht (Deal, Status, Zusagen daraus; in K8 Angebote, Rahmen,
 * Runden und Bestätigung von Saar).
 */
export const demoScriptSchema = z.object({
  script: z.enum(demoScripts),
  steps: z.array(z.object({ step: z.number().int().min(1).max(6), done: z.boolean() })),
  /** Erster offener Schritt, sonst der letzte */
  current: z.number().int().min(1).max(6),
  dealId: z.uuid().nullable(),
  status: z.enum(dealStatuses).nullable(),
  /** Uhr des Demo-Mandanten */
  demoNow: z.iso.datetime({ offset: true }),
  /** Käuferfenster links, Lieferantenfenster rechts, je mit eigener Sitzung */
  panes: z.object({ buyer: demoPaneSchema, supplier: demoPaneSchema }),
});
export type DemoScript = z.infer<typeof demoScriptSchema>;

/** Antworten der KI für alle Organisationen der Demo (Regie) */
export const demoModeRequestSchema = z.object({ mode: z.enum(aiModeValues) }).strict();
export type DemoModeRequest = z.infer<typeof demoModeRequestSchema>;

/**
 * Rollen der Regie (DM-01): Personen der Geschichte, je mit eigener Demo-Sitzung. K3-f.2: Tom Weber
 * und Mia Kuhn von Rheintal für Kapitel 3 (Beiträge per Link, Unterlagen, Protokoll)
 */
export const demoRoles = [
  { id: 'hollmann-jan-luka', key: 'janLuka' },
  { id: 'hollmann-sara-ost', key: 'saraOst' },
  { id: 'rheintal-kim-kaiser', key: 'kimKaiser' },
  { id: 'rheintal-tom-weber', key: 'tomWeber' },
  { id: 'rheintal-mia-kuhn', key: 'miaKuhn' },
  // E-K4-12 (K4-c.5): Nina Graf, Controlling bei Hollmann; mit Konto oder über ihren Link
  { id: 'hollmann-nina-graf', key: 'ninaGraf' },
  // Z-b (Lückensuche S20): weitere Personen der Drehbücher K4, K6 und K8 ohne getippte Adresse
  { id: 'hollmann-mara-weiss', key: 'maraWeiss' },
  { id: 'hollmann-jonas-feld', key: 'jonasFeld' },
  { id: 'hollmann-tom-berg', key: 'tomBerg' },
  { id: 'hollmann-paul-hahn', key: 'paulHahn' },
  { id: 'hollmann-max-klein', key: 'maxKlein' },
  { id: 'saar-lena-schuster', key: 'lenaSchuster' },
] as const;
export type DemoRoleKey = (typeof demoRoles)[number]['key'];

/**
 * E-K2-18 (K2-d.7c): Die Regie öffnet den offenen Bestätigungslink einer Person des Gegenübers im
 * zweiten Fenster. Weil nur der Hash des Tokens gespeichert ist, gibt es dafür ein neues Token; der
 * Link aus der Mail gilt danach nicht mehr. Code und Passkey bleiben wie im Betrieb.
 */
export const demoLinkRequestSchema = z.object({ person: z.string().min(1).max(100) }).strict();
export type DemoLinkRequest = z.infer<typeof demoLinkRequestSchema>;

export const demoLinkSchema = z.object({
  /** /b/<Token> */
  href: z.string().regex(/^\/b\/[A-Za-z0-9_-]{43}$/),
  name: z.string(),
  /** Zusagen oder Anfragen auf dem Link */
  count: z.number().int().min(1),
  purpose: z.enum(['commitment', 'contribution', 'value_confirmation']).default('commitment'),
});
export type DemoLink = z.infer<typeof demoLinkSchema>;
