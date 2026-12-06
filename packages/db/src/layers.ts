import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database } from './client.js';

// PLT-04: Register der Datenebenen. Jede Tabelle steht hier mit genau einer Art; eine Tabelle
// ohne Eintrag lässt die Tests scheitern (checkLayers).
//
// Neue Tabelle: in der Migration nach CREATE TABLE `SELECT app_apply_layer('tabelle', 'art');`
// aufrufen und hier eintragen. Dann laufen alle Prüfungen aus layers.test.ts auch für sie.

export const layerKinds = [
  'buyer_private',
  'supplier_private',
  'org_private',
  'shared',
  'global',
] as const;
export type LayerKind = (typeof layerKinds)[number];

/** Arten, die nur eine Seite oder Organisation sehen darf; geteilte Tabellen verweisen nie darauf. */
export const privateKinds: readonly LayerKind[] = [
  'buyer_private',
  'supplier_private',
  'org_private',
];

/** Was die Testwerte über die Zeile wissen, die das Gerüst gerade anlegt. */
export interface TestRowContext {
  /** Käufer der Beziehung der Zeile; null ohne Beziehung */
  buyer: string | null;
  probe: (table: string, org: string) => string;
  /** Sichtbarkeit der Zeile bei geteilten Tabellen (PLB-04: eine Person je Zeile und Seite) */
  visibility?: 'internal' | 'shared' | undefined;
  /** Organisation der Zeile bei org_private, z. B. für eine Person derselben Organisation */
  org?: string | undefined;
  /** Eine Person der Organisation der Zeile (WG-01: Team je Warengruppe) */
  orgUser?: string | undefined;
}

export interface LayerEntry {
  kind: LayerKind;
  /**
   * Policies von Hand statt über app_apply_layer, mit Begründung. Für Stammdaten (global) und
   * für Tabellen aus der Zeit vor PLT-04, die eine spätere Spec ablöst.
   */
  manual?: string;
  /**
   * Werte für Pflichtspalten außer den Ebenen-Spalten, damit die Prüfungen Zeilen anlegen können.
   * Als Funktion für Fremdschlüssel: probe(tabelle, org) liefert die ID der Probe-Zeile, die das
   * Gerüst in dieser Tabelle für die Organisation angelegt hat, z. B. die BU des Käufers.
   */
  testValues?: Record<string, unknown> | ((row: TestRowContext) => Record<string, unknown>);
  /** Nur anfügen (z. B. Verlauf, PLT-08): Ändern und Löschen scheitern für jeden. */
  appendOnly?: boolean;
  /**
   * Nur berechnet (z. B. Beträge der Wirkung, PNL-05): Eine Funktion schreibt die Zeilen; Anlegen,
   * Ändern und Löschen über die App-Rolle scheitern für jeden, Lesen folgt der Ebene.
   */
  computed?: boolean;
}

let nextSegmentLayerTestVersion = 0;
let nextRuleSetLayerTestVersion = 0;

/**
 * Fortlaufendes Jahr für Testzeilen mit eindeutigem Jahr (relationship_ebit_target je Beziehung,
 * material_group_strategy je Warengruppe und Version). Zufällige Jahre kollidierten gelegentlich.
 */
let probeYear = 2000;
const nextProbeYear = () => probeYear++;

export const layerRegister: Record<string, LayerEntry> = {
  organization: {
    kind: 'global',
    manual: 'Stammdaten: die eigene und jede Organisation, die mit ihr in Beziehung steht',
  },
  organization_feature: {
    kind: 'org_private',
    manual: 'Spalte organization_id; nur lesen, Freischaltungen setzt der Betrieb',
  },
  user_setting: { kind: 'org_private', manual: 'Private Startseite je Person und Organisation' },
  // K1-a (HE-01, MA-01, ZA-01): nur die Person selbst, zusätzliche Policy *_own (Migration 0130)
  focus_item: { kind: 'org_private', manual: 'HE-01: Fokus-Themen nur für die Person selbst' },
  worker_setting: { kind: 'org_private', manual: 'MA-01: Stufen nur für die Person selbst' },
  autonomy_offer: {
    kind: 'org_private',
    manual: 'AU-01 (K5-f): Angebote verdienter Autonomie nur für die Person selbst',
  },
  confirm_token: {
    kind: 'org_private',
    manual: 'ZA-01: Token nur für die Person selbst, nur anlegen; verbraucht wird es im Trigger',
  },
  // UX-20: Module je Organisation; ohne id-Spalte, nur lesen, umschalten nur der Betrieb
  org_module: { kind: 'org_private', manual: 'Spalte org_id; nur lesen, Module setzt der Betrieb' },
  app_user: {
    kind: 'org_private',
    manual: 'Spalte organization_id; dazu sieht jede Person sich selbst, auch ohne Organisation',
  },
  relationship: {
    kind: 'shared',
    manual:
      'Anker aller Beziehungsdaten ohne relationship_id, owner_org_id und visibility: Der Käufer ' +
      'sieht alle seine Beziehungen, der Lieferant nur aktive im Kontext dieses Kunden (PLT-03)',
  },
  relationship_side: { kind: 'org_private' },
  cycle: { kind: 'buyer_private', testValues: { label: 'Probe' } },
  cycle_setting: {
    kind: 'org_private',
    testValues: { step: 'feedback', weeks_relative_to_jbp: -8 },
  },
  // PNL-01: GuV-Zeilen je Organisation.
  pnl_line: { kind: 'org_private', testValues: { key: 'probe', name: 'Probe', position: 99 } },
  // PUL-02: Welle geteilt; Teilnehmende geteilt, aber immer intern (Dienst und app_survey_*).
  survey_wave: {
    kind: 'shared',
    testValues: {
      template_id: '00000000-0000-7000-8000-000000000000',
      template_version: 1,
      kind: 'pulse',
      due_date: '2099-01-01',
      created_by: 'demo-test-oem-1',
      created_by_name: 'Probe',
    },
  },
  survey_participant: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      wave_id: buyer && probe('survey_wave', buyer),
      side: 'buyer',
      email: 'probe@example.com',
      function: 'purchasing',
      token_hash: 'probe',
      invited_by: 'demo-test-oem-1',
    }),
  },
  // PUL-02b: Antworten privat bei der antwortenden Seite; nur anfügbar, ohne Bezug zur Person.
  survey_response: {
    kind: 'org_private',
    appendOnly: true,
    testValues: ({ buyer, probe }) => ({
      wave_id: buyer && probe('survey_wave', buyer),
      side: 'buyer',
      function: 'purchasing',
      answers: '{}',
    }),
  },
  // LIF-03: Eigene Sicht des Lieferanten; der Käufer sieht nichts davon.
  supplier_account_plan: {
    kind: 'supplier_private',
    testValues: { updated_by: 'probe', updated_by_name: 'Probe' },
  },
  supplier_account_objective: {
    kind: 'supplier_private',
    testValues: { text: 'Probe', target_year: 2027 },
  },
  // LP-01 (K5-b.1): Kundenwert und Notizen des Lieferanten je Kunde
  customer_rating: {
    kind: 'supplier_private',
    testValues: { rating: 'A', updated_by: 'probe', updated_by_name: 'Probe' },
  },
  supplier_note: {
    kind: 'supplier_private',
    testValues: { author_user_id: 'probe', author_name: 'Probe', text: 'Probe' },
  },
  // DL-01 (K5-c.1, E-K5-14): Deal und seine Fassungen, geteilt; jede Seite schreibt nur ihre Zeilen
  deal: {
    kind: 'shared',
    testValues: { title: 'Probe', proposed_by_side: 'buyer' },
  },
  deal_offer: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      deal_id: buyer && probe('deal', buyer),
      // Je Zeile eine eigene Fassung (eindeutig je Deal und Fassung)
      version: randomInt(1, 1_000_000_000),
      side: 'buyer',
      kind: 'vorschlag',
      author_kind: 'mensch',
      sent_by: 'probe',
      sent_by_name: 'Probe',
    }),
  },
  // DL-01 (K5-d.1, E-K5-16): Prüfung einer Fassung gegen das Mandat, nur Käuferseite
  mandate_check: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      deal_id: buyer && probe('deal', buyer),
      deal_offer_id: buyer && probe('deal_offer', buyer),
    }),
  },
  // LA-01 (K5-e.1, E-K5-20): Kostenspanne des Lieferanten, geteilt, nur Spanne
  cost_range: {
    kind: 'shared',
    testValues: {
      low_cents: 7_000_000,
      high_cents: 10_000_000,
      shared_by: 'probe',
      shared_by_name: 'Probe',
    },
  },
  // LP-01 (K5-c.1, E-K5-3): Freigaberegel des Lieferanten, je Organisation privat
  supplier_approval_rule: {
    kind: 'org_private',
    testValues: { updated_by: 'probe', updated_by_name: 'Probe' },
  },
  // LA-01 KN-48 (K5-e.2, E-K5-21): Reibung beim Lieferanten mit Herleitung und Untergrenze
  supplier_friction: {
    kind: 'supplier_private',
    testValues: {
      period_from: '2025-11-20',
      period_to: '2026-11-19',
      events: 23,
      low_cents: 7_000_000,
      high_cents: 10_000_000,
      computed_by: 'probe',
    },
  },
  // LA-01 Vorlagen (K5-e.4, E-K5-23): Vorlagen des Lieferanten ohne Werte, je Organisation
  supplier_template: {
    kind: 'org_private',
    testValues: { title: 'Probe', created_by: 'probe', created_by_name: 'Probe' },
  },
  // LA-01 KN-50 (K5-e.5, E-K5-24): Selbstauskunft des Kunden und Antworten des Lieferanten, geteilt
  self_assessment: {
    kind: 'shared',
    testValues: { title: 'Probe', requested_by_name: 'Probe' },
  },
  self_assessment_response: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      self_assessment_id: buyer && probe('self_assessment', buyer),
      sent_by: 'probe',
      sent_by_name: 'Probe',
    }),
  },
  // PUL-03: Ergebnis und Freitexte entstehen nur bei der Aufdeckung (app_survey_reveal).
  survey_result: {
    kind: 'shared',
    computed: true,
    testValues: ({ buyer, probe }) => ({
      wave_id: buyer && probe('survey_wave', buyer),
      side: 'buyer',
      dimension: 'trust',
      n: 3,
    }),
  },
  survey_free_text: {
    kind: 'shared',
    computed: true,
    testValues: ({ buyer, probe }) => ({
      wave_id: buyer && probe('survey_wave', buyer),
      side: 'buyer',
      text: 'Probe',
      position: 1,
    }),
  },
  // PUL-01: Fragebogen je Organisation; Versionen nur anfügbar.
  survey_template: {
    kind: 'org_private',
    appendOnly: true,
    testValues: { kind: 'pulse', version: 99, questions: '[]' },
  },
  // JBP-09: Toleranz „knapp“ je Kunde.
  scorecard_setting: { kind: 'org_private', testValues: { tolerance_percent: 10 } },
  cycle_reminder_sent: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      cycle_id: buyer && probe('cycle', buyer),
      step: 'feedback',
      due_date: '2099-01-01',
    }),
  },
  objective_category: {
    kind: 'org_private',
    testValues: { key: 'probe', name: 'Probe', position: 99 },
  },
  relationship_spend: { kind: 'buyer_private', testValues: { year: 2025, amount_cents: 100 } },
  // PLB-04: Rollenbeschreibung je Organisation (Standard im Code).
  role_description: {
    kind: 'org_private',
    testValues: {
      role: 'sro',
      does: '[]',
      does_not: '[]',
      updated_by: 'probe',
      updated_by_name: 'Probe',
    },
  },
  // PLB-04: geteilt mit Sichtbarkeit je Person; je Seite eine Person je Zeile (eindeutig).
  relationship_member: {
    kind: 'shared',
    testValues: ({ visibility }) => ({
      user_id: visibility === 'shared' ? 'demo-test-oem-2' : 'demo-test-oem-1',
    }),
  },
  // QBR-01a: Termine sind geteilt; jede Seite ändert nur ihre Zeilen. Notizen gehören einer Seite.
  meeting: {
    kind: 'shared',
    testValues: {
      type: 'other',
      title: 'Probe',
      starts_at: new Date('2099-01-01T09:00:00Z'),
      created_by: 'demo-test-oem-1',
      created_by_name: 'Probe',
    },
  },
  meeting_participant: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      name: 'Probe',
      position: 1,
    }),
  },
  meeting_agenda_item: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      title: 'Probe',
      position: 1,
    }),
  },
  // TE-01 (K3-a, E-K3-8): Ziele eines Termins und welches Ziel ein Agendapunkt verfolgt, nur Käufer
  meeting_goal: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      title: 'Probe',
      position: 1,
    }),
  },
  meeting_agenda_goal: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      agenda_item_id: buyer && probe('meeting_agenda_item', buyer),
      goal_id: buyer && probe('meeting_goal', buyer),
    }),
  },
  // PR-01 (K3-e.4): das geteilte Protokoll eines Termins
  meeting_protocol: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      // Je Zeile eine eigene Fassung (Einmal-Regel je Termin und Fassung)
      version: randomInt(1, 1_000_000_000),
      shared_at: new Date('2026-12-04T11:30:00Z'),
      shared_by: 'probe',
      shared_by_name: 'Probe',
    }),
  },
  // PR-01 (K3-e.3, E-K3-31): Zustimmung je Person zum Transkript, nur Käufer
  transcript_consent: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      // Je Zeile eine eigene Person (Einmal-Regel je Termin, Seite und Name)
      name: `Probe ${randomInt(1, 1_000_000_000)}`,
      side: 'supplier',
      source: 'einladung',
      given_at: new Date('2026-11-20T09:00:00Z'),
      recorded_by: 'probe',
      recorded_by_name: 'Probe',
    }),
  },
  // PR-01 (K3-e.1): Festgehaltenes im Termin und Ergänzungen danach, nur Käufer
  capture_item: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      kind: 'entscheidung',
      text: 'Probe',
      accepted: true,
      captured_at: new Date('2026-12-04T09:36:00Z'),
      captured_by: 'probe',
      captured_by_name: 'Probe',
    }),
  },
  // KA-01 (K7-a): Kanäle speichern nur Verknüpfungen, Aktionen und Richtlinien, je Organisation
  channel_link: {
    kind: 'org_private',
    testValues: () => ({
      channel: 'mail',
      external_id: `probe-${nextProbeYear()}`,
      object_type: 'probe',
      object_id: '00000000-0000-7000-8000-000000000001',
    }),
  },
  channel_action: {
    kind: 'org_private',
    testValues: ({ orgUser }) => ({
      channel: 'chat',
      user_id: orgUser,
      tool: 'chat.card',
      result: 'probe',
    }),
  },
  channel_policy: {
    kind: 'org_private',
    testValues: { channel: 'chat', enabled: true, allowed_tools: '{chat.card}' },
  },
  channel_user_setting: {
    kind: 'org_private',
    testValues: ({ orgUser }) => ({ user_id: orgUser, channel: 'sprache', enabled: false }),
  },
  // BE-01 (K3-c.1): Beitrag je Agendapunkt und Seite
  contribution: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      agenda_item_id: buyer && probe('meeting_agenda_item', buyer),
      side: 'supplier',
      kind: 'form',
      status: 'offen',
      title: 'Probe',
    }),
  },
  // DK-01 (K3-d.3): Deck je Termin als Fassung und seine Folien
  deck: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      // Je Zeile eine eigene Fassung (Einmal-Regel je Termin, Fassung und Sichtbarkeit)
      version: randomInt(1, 1_000_000_000),
      built_at: new Date('2026-11-27T11:05:00Z'),
      built_by: 'probe',
      slide_count: 1,
      upload_pages: 0,
      gaps: 0,
      contribution_count: 0,
    }),
  },
  slide: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      deck_id: buyer && probe('deck', buyer),
      position: randomInt(1, 1_000_000_000),
      kind: 'title',
      title: 'Probe',
    }),
  },
  // KI-18 schlank (K3-d.1): Unterlagen zu einem Termin und ihr Text je Seite
  document: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      kind: 'pdf',
      title: 'Probe',
      file_name: 'probe.pdf',
      mime: 'application/pdf',
      size: 1,
      file_hash: '0'.repeat(64),
      pages: 1,
      status: 'ready',
      uploaded_by: 'probe',
      uploaded_by_name: 'Probe',
      uploaded_by_side: 'buyer',
    }),
  },
  document_page: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      document_id: buyer && probe('document', buyer),
      // Je Zeile eine eigene Seite derselben Probe-Datei (Einmal-Regel je Datei und Seite)
      page: randomInt(1, 1_000_000_000),
      text: 'Probe',
    }),
  },
  meeting_decision: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      text: 'Probe',
      position: 1,
    }),
  },
  meeting_note: {
    kind: 'org_private',
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      text: 'Probe',
    }),
  },
  // KI-17: Notizen nach dem Termin, nur die eigene Organisation
  meeting_capture: {
    kind: 'org_private',
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      source: 'typed',
      text: 'Probe',
      created_by: 'demo-test-oem-1',
      created_by_name: 'Probe',
    }),
  },
  // ZQ-01 (K2-a): Aufgaben, früher interne Maßnahmen; nur die eigene Organisation. Den Raum setzt
  // der Trigger app_task_space aus der Seite der Organisation in der Beziehung.
  task: {
    kind: 'org_private',
    testValues: {
      title: 'Probe',
      owner_name: 'Probe',
      due_date: '2099-01-01',
      created_by: 'probe',
      created_by_name: 'Probe',
    },
  },
  // ZQ-01 (K2-a.3): private Quelle einer geteilten Zusage (z. B. Hinweis) und Versandlog der
  // Erinnerungen je Zusage oder Aufgabe; beide nur für die eigene Organisation.
  reminder_sent: {
    kind: 'org_private',
    appendOnly: true,
    // Eine Zeile je Beziehung und Organisation: das Objekt je Zeile neu, sonst greift die Einmal-Regel
    testValues: () => ({
      object_type: 'task',
      object_id: randomUUID(),
      kind: 'reminder',
      due_date: '2099-01-01',
    }),
  },
  // QBR-04: was jede Seite zu einer Frist schon verschickt hat, und Einstellungen je Organisation.
  org_setting: {
    kind: 'org_private',
    testValues: { key: 'action_reminder_days', value: '3', updated_by: 'probe' },
  },
  // SPL-05: Profil und Finanzen, nur für den Käufer.
  // MD-01 (K2-g): Mandat je Beziehung mit Versionen, nur für den Käufer.
  mandate: {
    kind: 'buyer_private',
    testValues: { version: 1, created_by: 'probe', created_by_name: 'Probe' },
  },
  supplier_profile: {
    kind: 'buyer_private',
    testValues: { updated_by: 'probe', updated_by_name: 'Probe' },
  },
  supplier_executive: {
    kind: 'buyer_private',
    testValues: { name: 'Probe', role: 'CEO', position: 1 },
  },
  supplier_financial: {
    kind: 'buyer_private',
    testValues: {
      year: 2025,
      metric: 'ebit_margin',
      value: 850,
      unit: 'basis_points',
      source: 'Geschäftsbericht',
      updated_by: 'probe',
    },
  },
  // PLB-06: Kontaktpunkte geteilt, Standard intern; „geprüft“ je Zyklus käuferprivat.
  touchpoint: {
    kind: 'shared',
    testValues: {
      buyer_name: 'Probe',
      buyer_level: 'executive',
      supplier_name: 'Probe',
      supplier_level: 'executive',
      format: 'Probe',
      cadence: 'quarterly',
      created_by: 'probe',
    },
  },
  touchpoint_review: {
    kind: 'buyer_private',
    appendOnly: true,
    testValues: ({ buyer, probe }) => ({
      cycle_id: buyer && probe('cycle', buyer),
      reviewed_by: 'probe',
      reviewed_by_name: 'Probe',
    }),
  },
  // QS-02: Kommentare, geteilt oder intern; Erwähnungen gehören der Organisation der erwähnten
  // Person und entstehen nur über app_kommentar_erwaehnen.
  comment: {
    kind: 'shared',
    testValues: {
      object_type: 'task',
      object_id: '0190a0a0-0000-7000-8000-000000000001',
      author_id: 'demo-test-oem-1',
      author_name: 'Probe',
      body: 'Probe',
    },
  },
  comment_mention: {
    kind: 'org_private',
    testValues: ({ buyer, probe }) => ({
      comment_id: buyer && probe('comment', buyer),
      // Eine Erwähnung je Person und Kommentar: jede Probe-Zeile mit eigener Person
      user_id: `probe-${randomUUID()}`,
    }),
  },
  // QS-03: Gesamtexport der Organisation; die Datei sieht nur die eigene Organisation.
  data_export: { kind: 'org_private', testValues: { requested_by: 'demo-test-oem-1' } },
  // SEG-11: Entwürfe der KI; nur die eigene Organisation sieht sie, der Lieferant nie.
  ai_draft: {
    kind: 'org_private',
    testValues: {
      kind: 'deviation_explanation',
      object_type: 'segmentation_round',
      object_id: '0190a0a0-0000-7000-8000-000000000002',
      content: 'Probe',
      model: 'test',
      created_by: 'demo-test-oem-1',
    },
  },
  // WG-09 (WG-23): Quellen eines KI-Entwurfs
  ai_source: {
    kind: 'org_private',
    testValues: {
      target_type: 'material_group_strategy',
      target_id: '0190a0a0-0000-7000-8000-000000000002',
      kind: 'own_data',
      title: 'Probe',
    },
  },
  // FS-01: Hinweise; nur die eigene Organisation sieht sie, der Lieferant nie.
  hint: { kind: 'org_private', testValues: { rule_key: 'no_feedback', fingerprint: 'probe' } },
  // JBP-01: Gemeinsamer Plan, geteilt; der Zyklus-Verweis ist käuferprivat.
  jbp: {
    kind: 'shared',
    testValues: { created_by: 'demo-test-oem-1', created_by_name: 'Probe' },
  },
  jbp_cycle_link: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      jbp_id: buyer && probe('jbp', buyer),
      cycle_id: buyer && probe('cycle', buyer),
    }),
  },
  // JBP-02: Themen beider Seiten, geteilt; die Herkunft aus dem Lieferantenplan bleibt beim Käufer.
  jbp_topic: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      jbp_id: buyer && probe('jbp', buyer),
      side: 'buyer',
      title: 'Probe',
      priority: 1,
      created_by: 'demo-test-oem-1',
      created_by_name: 'Probe',
    }),
  },
  // JBP-03: Initiativen mit Meilensteinen und Herkunfts-Themen.
  initiative: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      jbp_id: buyer && probe('jbp', buyer),
      title: 'Probe',
      goal: 'Probe',
      benefit_buyer: 'Probe',
      benefit_supplier: 'Probe',
      owner_buyer_name: 'Probe',
      owner_supplier_name: 'Probe',
      starts_on: '2027-01-01',
      ends_on: '2027-12-31',
      created_by: 'demo-test-oem-1',
      created_by_name: 'Probe',
    }),
  },
  initiative_topic: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      initiative_id: buyer && probe('initiative', buyer),
      jbp_topic_id: buyer && probe('jbp_topic', buyer),
    }),
  },
  initiative_milestone: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      initiative_id: buyer && probe('initiative', buyer),
      title: 'Probe',
      due_on: '2027-06-30',
    }),
  },
  // JBP-06: Entscheidungen und freigegebene Versionen des Gemeinsamen Plans, nur anfügbar.
  jbp_approval: {
    kind: 'shared',
    appendOnly: true,
    testValues: ({ buyer, probe }) => ({
      jbp_id: buyer && probe('jbp', buyer),
      version: 1,
      side: 'buyer',
      user_id: 'demo-test-oem-1',
      user_name: 'Probe',
      decision: 'approved',
    }),
  },
  jbp_version: {
    kind: 'shared',
    appendOnly: true,
    testValues: ({ buyer, probe }) => ({
      jbp_id: buyer && probe('jbp', buyer),
      version: 1,
      content: JSON.stringify({ topics: [], initiatives: [], commitments: [] }),
    }),
  },
  // JBP-07: Scorecard mit Kennzahlen und Unterschriften.
  scorecard: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({ jbp_id: buyer && probe('jbp', buyer) }),
  },
  scorecard_kpi: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      scorecard_id: buyer && probe('scorecard', buyer),
      name: 'Probe',
      unit: '%',
      direction: 'higher',
      target: '95',
      target_date: '2027-12-31',
      owner_side: 'buyer',
      owner_name: 'Probe',
      benefit_for: 'both',
    }),
  },
  scorecard_signature: {
    kind: 'shared',
    appendOnly: true,
    testValues: ({ buyer, probe }) => ({
      scorecard_id: buyer && probe('scorecard', buyer),
      version: 1,
      side: 'buyer',
      user_id: 'demo-test-oem-1',
      user_name: 'Probe',
    }),
  },
  // PNL-01, PNL-03: Wirkung, Baseline (käuferprivat) und Reifegrad (geteilt) je Initiative.
  initiative_impact: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      initiative_id: buyer && probe('initiative', buyer),
      lever: 'price',
      lever_template_version: 1,
      pnl_line_key: 'material',
      effect_type: 'ebit',
      created_by: 'demo-test-oem-1',
    }),
  },
  initiative_baseline: {
    kind: 'buyer_private',
    appendOnly: true,
    testValues: ({ buyer, probe }) => ({
      initiative_id: buyer && probe('initiative', buyer),
      version: 1,
      lever_template_version: 1,
      inputs: JSON.stringify({ price_old: '1000' }),
      frozen_by: 'demo-test-oem-1',
      frozen_by_name: 'Probe',
    }),
  },
  maturity_step: {
    kind: 'shared',
    appendOnly: true,
    testValues: ({ buyer, probe }) => ({
      initiative_id: buyer && probe('initiative', buyer),
      from_level: 1,
      to_level: 2,
      evidence: 'Probe',
      decided_by: 'demo-test-oem-1',
      decided_by_name: 'Probe',
    }),
  },
  // PNL-05, PNL-06: Monatswerte (käuferprivat), berechnete Beträge (nur durch die Rechnung) und
  // Freigaben durch Controlling (käuferprivat).
  initiative_input_month: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      initiative_id: buyer && probe('initiative', buyer),
      month: '2027-01-01',
      kind: 'actual',
      inputs: JSON.stringify({ price_new: '1200', quantity: '10' }),
      source: 'manual',
      entered_by: 'demo-test-oem-1',
      entered_by_name: 'Probe',
    }),
  },
  // PNL-07: Teilung geteilt, eigener Nutzen nur beim Lieferanten, Savings-Verweis nur beim Käufer.
  initiative_share: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      initiative_id: buyer && probe('initiative', buyer),
      buyer_share_pct: 60,
      supplier_share_pct: 40,
      proposed_by: 'probe',
      proposed_by_name: 'Probe',
    }),
  },
  supplier_benefit: {
    kind: 'supplier_private',
    testValues: ({ buyer, probe }) => ({
      initiative_id: buyer && probe('initiative', buyer),
      month: '2027-01-01',
      amount_cents: 100,
      created_by: 'probe',
    }),
  },
  savings_reference: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      initiative_id: buyer && probe('initiative', buyer),
      system: 'Coupa',
      reference: 'S-1',
      created_by: 'probe',
    }),
  },
  initiative_value: {
    kind: 'shared',
    computed: true,
    testValues: ({ buyer, probe }) => ({
      initiative_id: buyer && probe('initiative', buyer),
      month: '2027-01-01',
      kind: 'actual',
      value_cents: 1000,
      effect_type: 'ebit',
    }),
  },
  initiative_validation: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      initiative_id: buyer && probe('initiative', buyer),
      period_from: '2027-01-01',
      period_to: '2027-03-01',
      requested_by: 'demo-test-oem-1',
      requested_by_name: 'Probe',
    }),
  },
  // JBP-09: Ist-Werte je Kennzahl und Monat.
  kpi_value: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      kpi_id: buyer && probe('scorecard_kpi', buyer),
      period: '2027-01-01',
      value: '95',
      source: 'manual',
      entered_by: 'demo-test-oem-1',
      entered_by_name: 'Probe',
    }),
  },
  // JBP-05: Zusagen einer Seite.
  // WZ-01 (K8-b.3): Roadmap-Anfrage; als Entwurf intern, angefragt geteilt
  roadmap_request: {
    kind: 'shared',
    testValues: ({ visibility }) => ({
      group_name: 'Probe',
      title: 'Probe',
      question: 'Probe',
      fields: JSON.stringify([]),
      status: visibility === 'internal' ? 'entwurf' : 'angefragt',
      due_on: '2027-03-31',
      created_by: 'demo-test-oem-1',
    }),
  },
  // VG-01 (K8-d.1, T8-07): Anfrage und Angebot je Bieter in seiner Akte
  sourcing_invite: {
    kind: 'shared',
    testValues: ({ visibility }) => ({
      event_ref: randomUUID(),
      title: 'Probe',
      body: JSON.stringify({}),
      state: visibility === 'internal' ? 'entwurf' : 'gesendet',
      created_by: 'demo-test-oem-1',
    }),
  },
  sourcing_offer: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      invite_id: buyer && probe('sourcing_invite', buyer),
      version: randomInt(1, 1_000_000_000),
      body: JSON.stringify({}),
      received_on: '2027-02-01',
      created_by: 'demo-test-oem-1',
    }),
  },
  commitment: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      jbp_id: buyer && probe('jbp', buyer),
      side: 'buyer',
      title: 'Probe',
      owner_name: 'Probe',
      due_on: '2027-03-31',
      created_by: 'demo-test-oem-1',
      created_by_name: 'Probe',
    }),
  },
  commitment_private_source: {
    kind: 'org_private',
    testValues: ({ buyer, probe }) => ({
      commitment_id: buyer && probe('commitment', buyer),
      source_type: 'hint',
      source_id: '00000000-0000-7000-8000-0000000000f1',
    }),
  },
  jbp_business_update: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      jbp_id: buyer && probe('jbp', buyer),
      side: 'buyer',
      text: 'Probe',
    }),
  },
  // QBR-01b: eingefrorener Stand beim Abschließen, geteilt wie der Termin.
  meeting_snapshot: {
    kind: 'shared',
    appendOnly: true,
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      content: JSON.stringify({ sections: [] }),
    }),
  },
  // PLB-03: Spielregeln je Beziehung, geteilt angelegt, intern bis SEG-10.
  rule_set: {
    kind: 'shared',
    testValues: () => ({
      version: ++nextRuleSetLayerTestVersion,
      target_impact_level: 2,
      target_quality_level: 2,
      type_name: 'Probe',
      created_by: 'demo-test-oem-1',
    }),
  },
  rule_set_item: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      rule_set_id: buyer && probe('rule_set', buyer),
      kind: 'right',
      group: 'cost',
      title: JSON.stringify({ de: 'Probe', en: 'Probe' }),
      description: JSON.stringify({ de: 'Probe', en: 'Probe' }),
      origin: 'custom',
      position: 1,
    }),
  },
  relationship_target: {
    kind: 'shared',
    testValues: ({ buyer, probe }) => ({
      type_name: 'Probe',
      type_description: 'Probe',
      rule_set_id: buyer && probe('rule_set', buyer),
      rule_set_version: 1,
      shared_by: 'demo-test-oem-1',
      shared_by_name: 'Probe',
    }),
  },
  rule_set_note: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      rule_set_id: buyer && probe('rule_set', buyer),
      catalog_item_id: randomUUID(),
      deviation_reason: 'Probe',
    }),
  },
  // PLB-01: Kataloge für Spielregeln und Formate je Käuferorganisation.
  rule_catalog_item: {
    kind: 'org_private',
    testValues: () => ({
      kind: 'right',
      group: 'cost',
      title: JSON.stringify({ de: 'Probe', en: 'Probe' }),
      description: JSON.stringify({ de: 'Probe', en: 'Probe' }),
      min_impact_level: 1,
      position: 1,
    }),
  },
  format_catalog_item: {
    kind: 'org_private',
    testValues: () => ({
      name: JSON.stringify({ de: 'Probe', en: 'Probe' }),
      purpose: JSON.stringify({ de: 'Probe', en: 'Probe' }),
      level: 'management',
      cadence: 'annual',
      min_impact_level: 1,
      position: 1,
    }),
  },
  catalog_setup: {
    kind: 'org_private',
    manual:
      'Eine Zeile je Organisation (org_id ist der Schlüssel); geschützt wie jede org_private-Tabelle',
  },
  // LIF-01a: Einladung einer Person des Lieferanten; nur die einladende Organisation sieht sie.
  invitation: {
    kind: 'org_private',
    testValues: () => ({
      email: 'probe@example.com',
      token_hash: randomBytes(32).toString('hex'),
      invited_by: 'demo-test-oem-1',
      expires_at: new Date('2099-01-01T00:00:00Z'),
    }),
  },
  segment_model: {
    kind: 'org_private',
    testValues: () => ({
      version: ++nextSegmentLayerTestVersion,
      status: 'retired',
      low_max: 33,
      mid_max: 66,
      activated_at: new Date(0),
    }),
  },
  segment_criterion: {
    kind: 'org_private',
    manual: 'Über segment_model geschützt; der Eltern-Datensatz erzwingt die Organisation',
  },
  segment_type: {
    kind: 'org_private',
    manual: 'Über segment_model geschützt; der Eltern-Datensatz erzwingt die Organisation',
  },
  // PLT-06: Stammdaten je Organisation und ihre Zuordnung zu Lieferanten.
  business_unit: { kind: 'org_private', testValues: { name: 'Probe', code: 'PROBE' } },
  material_group: { kind: 'org_private', testValues: { name: 'Probe', code: 'PROBE' } },
  // WG-01: Produktgruppen und Team je Warengruppe; nur die eigene Organisation sieht sie.
  material_group_product_group: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      material_group_id: org && probe('material_group', org),
      name: `Probe ${randomUUID()}`,
    }),
  },
  material_group_member: {
    kind: 'org_private',
    testValues: ({ org, orgUser, probe }) => ({
      material_group_id: org && probe('material_group', org),
      user_id: orgUser,
      role: 'buyer',
    }),
  },
  // WG-04, WG-06: Strategie je Warengruppe; nur die eigene Organisation sieht sie.
  material_group_strategy: {
    kind: 'org_private',
    testValues: ({ org, orgUser, probe }) => ({
      material_group_id: org && probe('material_group', org),
      year: nextProbeYear(),
      created_by: orgUser,
    }),
  },
  material_group_question: {
    kind: 'org_private',
    testValues: { step: 1, text: 'Probe', position: 1 },
  },
  material_group_note: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      step: 1,
      view: `probe-${randomUUID()}`,
      updated_by: 'probe',
    }),
  },
  material_group_milestone: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      title: 'Probe',
      due_on: '2099-01-01',
    }),
  },
  material_group_kpi: {
    kind: 'org_private',
    testValues: { dimension: 'cost', name: `Probe ${randomUUID()}` },
  },
  material_group_goal: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      kpi_id: org && probe('material_group_kpi', org),
      text: 'Probe',
    }),
  },
  // WG-07: Analysen und weitere verfügbare Lieferanten je Strategie
  material_group_view_assignment: {
    kind: 'org_private',
    testValues: ({ org, orgUser, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      view: 'volume',
      user_id: orgUser,
      assigned_by: orgUser,
    }),
  },
  material_group_view_comment: {
    kind: 'org_private',
    testValues: ({ org, orgUser, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      view: 'volume',
      author_user_id: orgUser,
      body: 'Probe',
    }),
  },
  material_group_analysis: {
    kind: 'org_private',
    testValues: ({ org, orgUser, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      view: 'volume',
      data: '{}',
      updated_by: orgUser,
    }),
  },
  material_group_candidate: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      name: 'Probe',
    }),
  },
  // WG-09: Marktkräfte je Strategie
  material_group_market_force: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      force: 'rivalry',
    }),
  },
  // WG-10: Profil, Hebelkatalog und Paarungen
  material_group_swot_item: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      type: 'strength',
      code: `S${Math.floor(Math.random() * 1_000_000)}`,
      text: 'Probe',
    }),
  },
  lever: {
    kind: 'org_private',
    testValues: () => ({ name: `Probe ${randomUUID()}` }),
  },
  material_group_lever_choice: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      internal_item_id: org && probe('material_group_swot_item', org),
      external_item_id: org && probe('material_group_swot_item', org),
      lever_id: org && probe('lever', org),
      reason: 'Probe',
    }),
  },
  // NAV-10: Notizen an Lieferanten; private sieht nur die Autorin (Policy note_private_author)
  material_group_initiative: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      goal_id: org && probe('material_group_goal', org),
      lever_choice_id: org && probe('material_group_lever_choice', org),
      name: 'Probe',
    }),
  },
  material_group_initiative_supplier: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      initiative_id: org && probe('material_group_initiative', org),
    }),
  },
  material_group_review: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      due_on: '2099-01-01',
    }),
  },
  // WG-16: Relevanz je Warengruppe und Jahr, Zusammenfassung und Unterschriften je Strategie
  material_group_relevance: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      material_group_id: org && probe('material_group', org),
      year: 2099,
    }),
  },
  material_group_summary: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
    }),
  },
  material_group_approval: {
    kind: 'org_private',
    testValues: ({ org, orgUser, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      submitted_at: new Date('2099-01-01T00:00:00Z'),
      role: 'approver',
      user_id: orgUser,
    }),
  },
  // WG-20: Widersprüche je Lieferant zwischen Warengruppen (relationship_id Pflicht)
  material_group_conflict: {
    kind: 'org_private',
    testValues: ({ org }) => ({
      rule_key: 'concentration',
      fingerprint: `Probe ${org}`,
      material_group_ids: '{}',
    }),
  },
  material_group_award: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      name: 'Probe',
    }),
  },
  // Genau eins von Beziehung und Kandidat: ohne Beziehung ein Kandidat
  material_group_award_supplier: {
    kind: 'org_private',
    testValues: ({ org, buyer, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
      award_id: org && probe('material_group_award', org),
      candidate_id: buyer === null && org ? probe('material_group_candidate', org) : null,
    }),
  },
  material_group_supplier_map_row: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      strategy_id: org && probe('material_group_strategy', org),
    }),
  },
  // ST-01 (K6-f, E-K0-18): EBIT-Ziel je Warengruppe und Jahr
  material_group_target: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      material_group_id: org && probe('material_group', org),
      year: nextProbeYear(),
      ebit_target_cents: 100,
    }),
  },
  // ST-01 (K6-a): Strategie in vier Teilen, nur die eigene Organisation (T6-ST2)
  strategy_version: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      material_group_id: org && probe('material_group', org),
      year: nextProbeYear(),
      version: 1,
    }),
  },
  strategy_part: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      version_id: org && probe('strategy_version', org),
      part: 1,
    }),
  },
  strategy_item: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      part_id: org && probe('strategy_part', org),
      kind: 'lage',
      body: JSON.stringify({ title: 'Probe' }),
      origin: 'human',
      sources: JSON.stringify([{ label: 'Probe', kind: 'daten' }]),
      state: 'gewaehlt',
    }),
  },
  strategy_signoff: {
    kind: 'org_private',
    testValues: ({ org, orgUser, probe }) => ({
      version_id: org && probe('strategy_version', org),
      user_id: orgUser,
      role: 'lead',
    }),
  },
  team_question: {
    kind: 'org_private',
    testValues: ({ org, orgUser, probe }) => ({
      version_id: org && probe('strategy_version', org),
      to_user_id: orgUser,
      question: 'Probe?',
    }),
  },
  // MV-01 (K6-d): Vorschläge für ein angepasstes Mandat, nur für den Käufer (nach den Versionen,
  // auf die sie zeigen)
  mandate_proposal: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      strategy_version_id: buyer && probe('strategy_version', buyer),
      points: '[]',
      owner_user_id: 'demo-test-oem-1',
    }),
  },
  // MS-01 (K6-e): Marktsignale, nur die eigene Organisation des Käufers (T6-20, T6-MS3); die Quelle
  // zuerst, auf sie zeigen die übrigen
  market_source: {
    kind: 'org_private',
    testValues: { name: 'Probe', kind: 'index', material: 'Probe', license: 'frei' },
  },
  market_series_point: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      source_id: org && probe('market_source', org),
      period: '2026-10-01',
      value: 100,
    }),
  },
  market_exposure: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      source_id: org && probe('market_source', org),
      material_group_id: org && probe('material_group', org),
      cost_share_percent: 12,
      base_period: '2026-10-01',
      note: 'Probe',
    }),
  },
  market_term: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      source_id: org && probe('market_source', org),
      kind: 'keine',
      source_label: 'Probe',
    }),
  },
  market_signal: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      material_group_id: org && probe('material_group', org),
      kind: 'vorlauf',
      title: 'Probe',
      sources: JSON.stringify([{ label: 'Probe', kind: 'daten' }]),
    }),
  },
  // SZ-01 (K8-c.1): Anteile, Optionen und Entscheidungen nur beim Käufer
  share_model: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      material_group_id: org && probe('material_group', org),
      year: 2028,
      demand_cents: 100,
      suppliers: JSON.stringify([]),
      paths: JSON.stringify([]),
      sources: JSON.stringify([]),
    }),
  },
  scenario_run: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      material_group_id: org && probe('material_group', org),
      model_id: org && probe('share_model', org),
      inputs: JSON.stringify({}),
      rules: JSON.stringify([]),
      combinations: 0,
      valid: 0,
      options: JSON.stringify([]),
    }),
  },
  share_decision: {
    kind: 'org_private',
    testValues: ({ org, orgUser, probe }) => ({
      material_group_id: org && probe('material_group', org),
      scenario_run_id: org && probe('scenario_run', org),
      option_code: 'B',
      shares: JSON.stringify({}),
      decided_by: orgUser,
    }),
  },
  // VG-01 (K8-d.1, E-K8-18 bis E-K8-20): Vergabe und Entscheidung nur beim Käufer
  sourcing_event: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      material_group_id: org && probe('material_group', org),
      title: 'Probe',
      family: 'probe',
      volume_cents: 100,
      starts_on: '2027-04-01',
      criteria: JSON.stringify([]),
      mandatory: JSON.stringify([]),
      shortlist: JSON.stringify([]),
    }),
  },
  sourcing_award: {
    kind: 'org_private',
    testValues: ({ org, orgUser, probe }) => ({
      sourcing_event_id: org && probe('sourcing_event', org),
      option_code: 'A',
      allocation: JSON.stringify([]),
      ebit_year_cents: 0,
      gap_to_should_permille: 0,
      decided_by: orgUser,
    }),
  },
  // VG-01 (K8-e.1, E-K8-21, E-K8-22): Rahmen käuferprivat, Runden geteilt, Untergrenze beim Lieferanten
  negotiation_frame: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      sourcing_event_id: buyer && probe('sourcing_event', buyer),
      invite_id: buyer && probe('sourcing_invite', buyer),
      body: JSON.stringify({}),
      created_by: 'probe',
    }),
  },
  negotiation_round: {
    kind: 'shared',
    testValues: ({ buyer, probe, visibility }) => ({
      invite_id: buyer && probe('sourcing_invite', buyer),
      round_no: 1,
      side: 'buyer',
      proposal: JSON.stringify({}),
      text: 'Probe',
      author_org: 'Probe',
      state: visibility === 'internal' ? 'entwurf' : 'gesendet',
    }),
  },
  supplier_negotiation_setting: {
    kind: 'supplier_private',
    testValues: ({ buyer, probe }) => ({
      invite_id: buyer && probe('sourcing_invite', buyer),
      set_by: 'probe',
    }),
  },
  // RV-01 (K8-f, E-K8-23): Vorlage des Reviews nur beim Käufer; je Warengruppe und Tag eine
  review_pack: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      material_group_id: org && probe('material_group', org),
      review_on: '2027-03-17',
      content: JSON.stringify({}),
      facts: JSON.stringify([]),
    }),
  },
  // WZ-01 (K8-b.1): Soll-Kosten nur beim Käufer (T8-06)
  cost_family: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      material_group_id: org && probe('material_group', org),
      key: 'probe',
      name: 'Probe',
      description: 'Probe',
      parts: 1,
      parts_total: 1,
      model: JSON.stringify({}),
    }),
  },
  cost_price: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      family_id: org && probe('cost_family', org),
      measured_on: '2027-01-15',
      unit_cents: 100,
      volume_cents: 100,
      source: 'Probe',
    }),
  },
  should_cost_model: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      family_id: org && probe('cost_family', org),
      version: 1,
      should_cents: 100,
      blocks: JSON.stringify([]),
      lines: JSON.stringify([]),
      sources: JSON.stringify([]),
      certainty: 'mittel',
    }),
  },
  should_cost_line: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      model_id: org && probe('should_cost_model', org),
      should_cents: 100,
      actual_cents: 110,
      gap_percent: 10,
      volume_cents: 100,
      drivers: JSON.stringify([]),
      certainty: 'mittel',
    }),
  },
  // WT-01 (K8-a): Hypothesen, Annahmen, Zielwächter und Kennzahlen, nur beim Käufer
  hypothesis: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      material_group_id: org && probe('material_group', org),
      version_id: org && probe('strategy_version', org),
      code: 'H1',
      claim: 'Probe',
      effects: JSON.stringify([]),
      certainty: 'mittel',
    }),
  },
  assumption: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      hypothesis_id: org && probe('hypothesis', org),
      code: 'A1',
      text: 'Probe',
      rule: JSON.stringify({ source: 'termin', op: '<=' }),
      due_on: '2027-03-31',
    }),
  },
  assumption_check: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      assumption_id: org && probe('assumption', org),
      state: 'offen',
      evidence: JSON.stringify({}),
    }),
  },
  certainty_change: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      hypothesis_id: org && probe('hypothesis', org),
      to_level: 'mittel',
      reason: 'Probe',
    }),
  },
  goal_watch: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      version_id: org && probe('strategy_version', org),
      item_id: org && probe('strategy_item', org),
      state: 'offen',
      reason: 'Probe',
    }),
  },
  kpi_reading: {
    kind: 'org_private',
    testValues: { key: 'probe', measured_on: '2027-01-18', value: 1, source: 'Probe' },
  },
  note: {
    kind: 'org_private',
    testValues: ({ orgUser }) => ({
      author_user_id: orgUser,
      visibility: 'team',
      kind: 'note',
      text: 'Probe',
    }),
  },
  // IN-01: Integrationsschicht, je Organisation
  connection: {
    kind: 'org_private',
    testValues: { connector_key: 'files', scope: 'org', connected_by: 'probe' },
  },
  connection_secret: {
    kind: 'org_private',
    testValues: ({ probe, org }) => ({
      connection_id: probe('connection', org ?? ''),
      kind: 'api_key',
      ciphertext: 'x',
      key_ref: 'probe',
    }),
  },
  sync_job: {
    kind: 'org_private',
    testValues: ({ probe, org }) => ({
      connection_id: probe('connection', org ?? ''),
      kind: 'probe',
    }),
  },
  sync_event: {
    kind: 'org_private',
    testValues: ({ probe, org }) => ({
      connection_id: probe('connection', org ?? ''),
      direction: 'in',
      kind: 'probe',
      status: 'ignored',
    }),
  },
  inbound_hook: {
    kind: 'org_private',
    testValues: ({ probe, org }) => ({
      connection_id: probe('connection', org ?? ''),
      path_token: `probe-${Math.random()}`,
      secret_ref: '0190a0a0-0000-7000-8000-000000000001',
    }),
  },
  // IN-03: Termine aus Outlook, Eingangsadresse und Kalender, je Käufer privat
  meeting_attendee: {
    kind: 'org_private',
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      email: 'probe@example.com',
      side: 'unknown',
    }),
  },
  supplier_domain: {
    kind: 'org_private',
    testValues: () => ({
      domain: `probe-${Math.random().toString(36).slice(2)}.example`,
      source: 'manual',
    }),
  },
  inbound_item: {
    kind: 'org_private',
    testValues: {
      source: 'inbound_mail',
      subject: 'Probe',
      details: {},
      suggestion_kind: 'none',
      status: 'needs_review',
    },
  },
  addin_registration: {
    kind: 'org_private',
    testValues: {
      user_id: 'probe',
      organizer_email: 'probe@example.com',
      subject: 'Probe',
      start_at: '2026-01-01T08:00:00Z',
      meeting_type: 'other',
    },
  },
  // IN-02: Anmeldung über Microsoft und Google, je Organisation
  org_sso: {
    kind: 'org_private',
    testValues: { provider: 'google', hosted_domain: 'probe.example', updated_by: 'probe' },
  },
  user_identity: {
    kind: 'global',
    manual: 'Externe Identität je Person; nur die Anmelde-Funktionen lesen und schreiben (IN-02)',
  },
  // IN-07: Schlüssel der Import-API, je Organisation
  api_key: {
    kind: 'org_private',
    testValues: () => ({
      name: 'Probe',
      prefix: 'probe',
      hash: `probe-${Math.random().toString(36).slice(2)}`,
      created_by: 'probe',
    }),
  },
  // IN-04: abgelegte Mails; „Nur ich“ sieht nur, wer sie abgelegt hat (filed_mail_private_owner)
  filed_mail: {
    kind: 'org_private',
    testValues: ({ orgUser }) => ({
      filed_by: orgUser,
      visibility: 'team',
      message_id: `<probe-${Math.random().toString(36).slice(2)}@example.com>`,
      from_email: 'probe@example.com',
      sent_at: '2026-01-01T08:00:00Z',
      subject: 'Probe',
      body_text: 'Probe',
      source: 'addin',
    }),
  },
  filed_mail_attachment: {
    kind: 'org_private',
    testValues: ({ org, orgUser, probe }) => ({
      filed_mail_id: org && probe('filed_mail', org),
      filed_by: orgUser,
      visibility: 'team',
      file_name: 'probe.pdf',
      mime: 'application/pdf',
      size: 1,
    }),
  },
  // BL-01 (K2-d.1): Bestätigungslink und Passkey der Person beim Lieferanten; nur die Käuferseite,
  // die den Link erzeugt hat, sieht die Zeilen. Der Lieferant liest seinen Link nur mit dem Token.
  confirm_link: {
    kind: 'org_private',
    testValues: ({ orgUser }) => ({
      name: 'Probe',
      email: 'probe@example.com',
      object_ids: '{00000000-0000-7000-8000-000000000001}',
      token_hash: randomBytes(32).toString('hex'),
      created_by: orgUser,
      expires_at: new Date('2099-01-01T00:00:00Z'),
    }),
  },
  confirm_credential: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      link_id: org && probe('confirm_link', org),
      credential_id: `probe-${randomBytes(8).toString('hex')}`,
      public_key: 'probe',
    }),
  },
  // IN-06: Benachrichtigungen; Einstellungen und Teams-Verbindung nur für die Person selbst
  notification_pref: {
    kind: 'org_private',
    testValues: ({ orgUser }) => ({
      user_id: orgUser,
      channel: 'mail',
      kind: `hint_high`,
      mode: 'now',
    }),
  },
  notification_channel: {
    kind: 'org_private',
    testValues: ({ orgUser }) => ({
      user_id: orgUser,
      channel: 'teams',
      conversation_ref: 'probe',
    }),
  },
  notification: {
    kind: 'org_private',
    testValues: ({ orgUser }) => ({
      user_id: orgUser,
      channel: 'mail',
      kind: 'hint_high',
      object_type: 'hint',
      object_id: 'probe',
      bundle_key: 'probe',
      delivery: 'now',
      status: 'queued',
      title: 'Probe',
      href: '/hinweise',
    }),
  },
  // IN-05: Transkripte, nur beim Käufer
  meeting_transcript: {
    kind: 'org_private',
    testValues: ({ buyer, probe }) => ({
      meeting_id: buyer && probe('meeting', buyer),
      source: 'upload',
      status: 'pending',
    }),
  },
  // AW-01: Aussage von Reziproq je Person und Seite
  insight_summary: {
    kind: 'org_private',
    testValues: {
      user_id: 'probe',
      page_key: 'overview',
      scope_type: 'org',
      period: '2026',
      facts: '[]',
      facts_hash: 'probe',
      status: 'suppressed',
    },
  },
  // WK-01, E-K4-6, E-K4-7 (K4-a.1): Buchungen der Wert-Engine und Monatsabschluss; nur Funktionen
  // schreiben (app_value_book, app_value_close_month)
  value_booking: {
    kind: 'buyer_private',
    computed: true,
    testValues: ({ buyer, probe }) => ({
      initiative_id: buyer && probe('initiative', buyer),
      month: '2027-01-01',
      value_type: 'ebit',
      value_cents: 1000,
      lever: 'price',
      lever_template_version: 1,
      baseline_version: 1,
      inputs: '{}',
    }),
  },
  // WK-01 (K4-d.1, E-K4-3): Kostensatz der Reibung je Ereignisart, versioniert, nur anfügen
  friction_rate: {
    kind: 'org_private',
    appendOnly: true,
    testValues: () => ({
      kind: 'eilabruf',
      version: randomInt(1, 1_000_000),
      low_cents: 300_000,
      high_cents: 430_000,
      source: 'Probe',
      changed_by: 'probe',
      changed_by_name: 'Probe',
    }),
  },
  // WK-01 (K4-d.1): Ereignis der Reibung je Beziehung mit der Spanne beim Lieferanten
  friction_event: {
    kind: 'buyer_private',
    testValues: () => ({
      kind: 'eilabruf',
      occurred_at: '2026-11-19T08:00:00Z',
      source: 'erp_import',
      lead_days: 6,
      rate_version: 1,
      low_cents: 300_000,
      high_cents: 430_000,
    }),
  },
  // E-K4-13 (K4-c.1): Mappe „Wirkung freigeben“ zurückgestellt, mit Grund
  value_deferral: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      initiative_id: buyer && probe('initiative', buyer),
      period_from: '2027-01-01',
      period_to: '2027-03-01',
      reason: 'Probe',
      deferred_by: 'probe',
      deferred_by_name: 'Probe',
    }),
  },
  // WK-01 (K4-d.3a, E-K4-10): Wert für Lieferanten, geschätzt, je Initiative und Jahr
  value_supplier_estimate: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      initiative_id: buyer && probe('initiative', buyer),
      year: 2000 + randomInt(100, 999),
      low_cents: 500_000,
      high_cents: 1_000_000,
      basis: 'Probe',
    }),
  },
  // WB-01 (K4-f.1): Wertbericht je Organisation und Monat, Entwurf oder gesendete Fassung
  value_report: {
    kind: 'org_private',
    testValues: () => ({
      period: `${2100 + randomInt(1, 899)}-01-01`,
      due_on: '2100-02-01',
    }),
  },
  value_period_close: {
    kind: 'org_private',
    computed: true,
    testValues: () => ({
      month: `${2100 + randomInt(1, 899)}-01-01`,
      source: 'hand',
      closed_by: 'probe',
      closed_by_name: 'Probe',
    }),
  },
  // KI-11: Wertpotenziale, Marktsignale und Datenlücken je Beziehung, nur die eigene Organisation
  value_opportunity: {
    kind: 'org_private',
    testValues: {
      template_key: 'index_clause',
      template_version: 1,
      title: 'Probe',
      reason: 'Probe',
      impact_type: 'ebit',
      buyer_low_cents: 1,
      buyer_high_cents: 2,
      confidence: 'medium',
      confidence_reason: 'template_assumption',
      inputs: '{}',
    },
  },
  value_market_signal: {
    kind: 'org_private',
    testValues: {
      kind: 'technology',
      title: 'Probe',
      summary: 'Probe',
      direction: 'neutral',
      sources:
        '[{"title":"Probe","url":"https://example.test","publishedOn":"2026-01-01","excerpt":"Probe"}]',
      outcome: 'no_effect',
      outcome_reason: 'Probe',
    },
  },
  value_data_gap: {
    kind: 'org_private',
    testValues: { data_key: 'probe', description: 'Probe', templates_blocked: '[]' },
  },
  // KI-01: Modellaufrufe über das Gateway, je Organisation
  agent: {
    kind: 'org_private',
    testValues: { key: 'probe', name: 'Probe', description: 'Probe', kind: 'system' },
  },
  agent_version: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      agent_id: org && probe('agent', org),
      version: 1,
      instructions: 'Probe',
      tools: '[]',
      trigger: 'manual',
      output_target: 'probe',
      reviewer_rule: 'starter',
      model_class: 'standard',
      budget_cents: 100,
      max_steps: 2,
    }),
  },
  agent_org_state: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({ agent_id: org && probe('agent', org) }),
  },
  agent_run: {
    kind: 'org_private',
    testValues: ({ org, orgUser, probe }) => ({
      agent_version_id: org && probe('agent_version', org),
      acting_user_id: orgUser ?? 'probe',
      started_by: orgUser ?? 'probe',
      trigger: 'manual',
    }),
  },
  agent_step: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      run_id: org && probe('agent_run', org),
      seq: 1,
      kind: 'plan',
      title: 'Probe',
    }),
  },
  agent_outbound_query: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      run_id: org && probe('agent_run', org),
      step_id: org && probe('agent_step', org),
      text: 'Probe',
      provider: 'fake',
    }),
  },
  // DM-01 (K1-b.1): Aufzeichnungen des Gateways, zusätzlich nur im Demo-Mandanten
  model_call_recording: {
    kind: 'org_private',
    manual: 'DM-01: Aufzeichnungen nur im Demo-Mandanten',
  },
  // DM-01 (K1-g.1): Protokoll und Stände der Demo-Regie, zusätzlich nur im Demo-Mandanten
  demo_event: {
    kind: 'org_private',
    manual: 'DM-01: Protokoll der Regie nur im Demo-Mandanten',
  },
  demo_snapshot: {
    kind: 'org_private',
    manual: 'DM-01: Stände der Demo nur im Demo-Mandanten',
  },
  model_call: {
    kind: 'org_private',
    testValues: {
      feature: 'probe',
      model_class: 'small',
      provider: 'fake',
      model_id: 'fake-small',
      region: 'eu-local',
      outcome: 'ok',
    },
  },
  // AW-01: EBIT-Ziel je Lieferant
  relationship_ebit_target: {
    kind: 'org_private',
    // Ein Jahr je Zeile (27.11.2026): eindeutiger Index je Beziehung und Jahr
    testValues: () => ({
      year: nextProbeYear(),
      ebit_target_cents: 100,
      proposed_by: 'probe',
    }),
  },
  relationship_business_unit: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      business_unit_id: buyer && probe('business_unit', buyer),
    }),
  },
  relationship_material_group: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      material_group_id: buyer && probe('material_group', buyer),
      is_primary: true,
    }),
  },
  supplier_plan: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      cycle_id: buyer && probe('cycle', buyer),
      version: 1,
      status: 'draft',
    }),
  },
  plan_objective: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      plan_id: buyer && probe('supplier_plan', buyer),
      category_key: 'cost',
      business_unit_id: buyer && probe('business_unit', buyer),
      material_group_id: null,
      text: 'Probe-Ziel',
      owner_user_id: 'demo-test-oem-1',
      target_year: 2099,
    }),
  },
  plan_contribution: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      plan_id: buyer && probe('supplier_plan', buyer),
      business_unit_id: buyer && probe('business_unit', buyer),
      material_group_id: null,
      assignee_user_id: 'demo-test-oem-1',
      due_date: '2099-01-01',
      status: 'open',
    }),
  },
  // SPL-07: Entscheidungen über den eingereichten Plan, nur beim Käufer.
  plan_approval: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      plan_id: buyer && probe('supplier_plan', buyer),
      round: 1,
      user_id: `demo-test-oem-${Math.random().toString(36).slice(2, 8)}`,
      user_name: 'Probe',
      role: 'sro',
      decision: 'approved',
    }),
  },
  strategic_topic: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      plan_id: buyer && probe('supplier_plan', buyer),
      title: 'Thema',
      reason: 'Begründung',
      priority: 1,
    }),
  },
  // JBP-02: Herkunft eines Themas aus dem Lieferantenplan, nach strategic_topic angelegt.
  jbp_topic_origin: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      jbp_topic_id: buyer && probe('jbp_topic', buyer),
      strategic_topic_id: buyer && probe('strategic_topic', buyer),
    }),
  },
  strategic_topic_objective: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      topic_id: buyer && probe('strategic_topic', buyer),
      objective_id: buyer && probe('plan_objective', buyer),
    }),
  },
  // SEG-03: Bewertungsrunden der Käuferorganisation und ihre Zuordnungen je Beziehung.
  segmentation_round: {
    kind: 'org_private',
    testValues: { name: 'Probe', due_date: '2099-01-01', created_by: 'demo-test-oem-1' },
  },
  rating_assignment: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      round_id: buyer && probe('segmentation_round', buyer),
      business_unit_id: buyer && probe('business_unit', buyer),
      function: 'quality',
    }),
  },
  rating: {
    kind: 'buyer_private',
    testValues: ({ buyer, probe }) => ({
      assignment_id: buyer && probe('rating_assignment', buyer),
      criterion_key: 'probe',
      model_version: 1,
    }),
  },
  // SEG-06: Konsolidierung; nur anfügen, frühere Stände bleiben lesbar.
  segment_decision: {
    kind: 'buyer_private',
    appendOnly: true,
    testValues: {
      scope: 'total',
      ist_impact_level: 1,
      ist_quality_level: 1,
      soll_impact_level: 2,
      soll_quality_level: 2,
      reason: 'Probe',
      model_version: 1,
      decided_by: 'demo-test-oem-1',
      version: 1,
    },
  },
  supplier_contact: {
    kind: 'buyer_private',
    testValues: { name: 'Probe', email: 'probe@example.com' },
  },
  audit_event: {
    kind: 'shared',
    appendOnly: true,
    testValues: {
      actor_user_id: 'test-nutzer',
      actor_name: 'Test Nutzer',
      object_type: 'probe',
      object_id: 'probe-1',
      action: 'updated',
    },
  },
  outbox_event: {
    kind: 'global',
    manual: 'Outbox nur für den Betrieb: Die API legt Einträge an und liest nichts (PLT-08)',
  },
  email_log: {
    kind: 'global',
    manual: 'Versandprotokoll ohne Mailinhalt, nur für den E-Mail-Job (QS-01)',
  },
  support_access_log: {
    kind: 'global',
    manual:
      'Protokoll des Betreiber-Zugangs nur für den Betrieb, über die Session nie lesbar (UMB-01)',
  },
  // KI-15: Import und Zuordnung, je Käufer privat
  import_batch: {
    kind: 'org_private',
    testValues: {
      kind: 'spend',
      file_name: 'probe.csv',
      file_hash: 'probe',
      created_by: 'demo-test-oem-1',
      created_by_name: 'Probe',
    },
  },
  import_row: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      batch_id: org && probe('import_batch', org),
      row_no: 1,
      raw: {},
      status: 'review',
    }),
  },
  // IN-07: Spend je Monat aus der Import-API
  spend_period: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      period: '2026-01',
      amount_cents: 1,
      delivery_id: '0190a0a0-0000-7000-8000-000000000001',
      batch_id: org && probe('import_batch', org),
    }),
  },
  supplier_alias: {
    kind: 'org_private',
    // Mehrere Probe-Zeilen je Organisation: jede mit eigener Nummer (Nummer je Quellsystem eindeutig)
    testValues: () => ({
      external_number: `probe-${Math.random().toString(36).slice(2)}`,
      created_by: 'demo-test-oem-1',
    }),
  },
  category_rule: {
    kind: 'org_private',
    testValues: ({ org, probe }) => ({
      material_group_id: org && probe('material_group', org),
      field: 'account',
      pattern: `probe-${Math.random().toString(36).slice(2)}`,
      created_by: 'demo-test-oem-1',
    }),
  },
};

/** Tabellen, deren Policies aus app_apply_layer stammen; für sie laufen alle Ebenen-Prüfungen. */
export function generatedLayerTables(register: Record<string, LayerEntry> = layerRegister) {
  return Object.entries(register)
    .filter(([, entry]) => !entry.manual && entry.kind !== 'global')
    .map(([table, entry]) => ({ table, ...entry }));
}

/**
 * Prüft die Datenbank gegen das Register und meldet jeden Verstoß als Satz:
 * Tabelle ohne Eintrag, Eintrag ohne Tabelle, RLS ohne FORCE und Fremdschlüssel von einer
 * geteilten auf eine private Tabelle (PostgreSQL umgeht bei Schlüsselprüfungen RLS).
 */
export async function checkLayers(
  db: Pick<Database, 'execute'>,
  register: Record<string, LayerEntry> = layerRegister,
): Promise<string[]> {
  const tables = await db.execute<{ name: string; rls: boolean; force: boolean }>(sql`
    select c.relname as name, c.relrowsecurity as rls, c.relforcerowsecurity as force
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
    order by c.relname
  `);
  const foreignKeys = await db.execute<{ source: string; target: string; name: string }>(sql`
    select src.relname as source, dst.relname as target, con.conname as name
    from pg_constraint con
    join pg_class src on src.oid = con.conrelid
    join pg_class dst on dst.oid = con.confrelid
    join pg_namespace n on n.oid = src.relnamespace
    where con.contype = 'f' and n.nspname = 'public'
  `);

  const problems: string[] = [];
  const present = new Set(tables.rows.map((row) => row.name));
  for (const row of tables.rows) {
    if (!register[row.name]) problems.push(`${row.name}: steht nicht im Register der Datenebenen`);
    if (!row.rls || !row.force) problems.push(`${row.name}: hat kein RLS mit FORCE`);
  }
  for (const table of Object.keys(register)) {
    if (!present.has(table)) problems.push(`${table}: steht im Register, gibt es aber nicht`);
  }
  for (const key of foreignKeys.rows) {
    const source = register[key.source]?.kind;
    const target = register[key.target]?.kind;
    if (source === 'shared' && target && privateKinds.includes(target)) {
      problems.push(
        `${key.source}: Fremdschlüssel ${key.name} zeigt auf private Tabelle ${key.target}`,
      );
    }
  }
  return problems;
}

/** Spalten, die jede Ebene trägt und die nichts Privates verraten. */
const layerColumns = new Set(['id', 'relationship_id', 'org_id', 'owner_org_id', 'visibility']);

/**
 * Spalten, die nur in privaten Tabellen vorkommen (PLT-08), damit gleichnamige geteilte Felder
 * nicht fälschlich als private Verlaufsdaten gelten.
 */
export async function privateColumns(
  db: Pick<Database, 'execute'>,
  register: Record<string, LayerEntry> = layerRegister,
): Promise<Map<string, string[]>> {
  const privateTables = Object.entries(register)
    .filter(([, entry]) => privateKinds.includes(entry.kind))
    .map(([table]) => table);
  const nonPrivateTables = Object.entries(register)
    .filter(([, entry]) => !privateKinds.includes(entry.kind))
    .map(([table]) => table);
  const nonPrivateColumnClause = nonPrivateTables.length
    ? sql`and not exists (
        select 1 from information_schema.columns as visible_column
        where visible_column.table_schema = 'public'
          and visible_column.table_name in ${nonPrivateTables}
          and visible_column.column_name = private_column.column_name
      )`
    : sql``;
  const result = await db.execute<{ table_name: string; column_name: string }>(sql`
    select private_column.table_name, private_column.column_name
    from information_schema.columns as private_column
    where private_column.table_schema = 'public'
      and private_column.table_name in ${privateTables}
      ${nonPrivateColumnClause}
  `);
  const columns = new Map<string, string[]>();
  for (const row of result.rows) {
    if (layerColumns.has(row.column_name)) continue;
    columns.set(row.column_name, [...(columns.get(row.column_name) ?? []), row.table_name]);
  }
  return columns;
}
