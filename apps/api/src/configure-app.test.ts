import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp } from './testing/test-app.js';

// NAV-10 TN-07 (K1-d): Alte Adressen der App leiten mit 301 auf die neuen weiter, bevor die API die
// App ausliefert; Lesezeichen und Links in Mails funktionieren weiter. Die API selbst bleibt unberührt.
describe('Weiterleitungen mit 301 (TN-07)', () => {
  let testApp: Awaited<ReturnType<typeof startTestApp>>;
  const open = (path: string, method = 'GET') =>
    fetch(`${testApp.baseUrl}${path}`, { method, redirect: 'manual' });

  beforeAll(async () => {
    testApp = await startTestApp();
  });

  afterAll(async () => {
    await testApp.close();
  });

  it('jede aktive alte Adresse aus NAV-10 antwortet mit 301 und der neuen Adresse', async () => {
    const moves: [string, string][] = [
      ['/mein-tag', '/heute'],
      ['/start', '/heute'],
      ['/start/', '/heute'],
      ['/uebersicht', '/wert'],
      ['/wirkung?sicht=ebit&gj=2026', '/wert?sicht=ebit&gj=2026'],
      ['/lieferanten?ansicht=matrix', '/beziehungen?ansicht=matrix'],
      ['/agenten', '/mein-agent'],
      ['/einstellungen/ki/agenten', '/mein-agent'],
      // HE-01 (K1-e): Neu eingegangen und Hinweise gehen in Heute auf
      ['/mein-tag/eingang', '/heute?ansicht=alles'],
      ['/hinweise', '/heute?ansicht=alles'],
      [
        '/hinweise/550e8400-e29b-41d4-a716-446655440030',
        '/warum/550e8400-e29b-41d4-a716-446655440030',
      ],
      // MA-01 T1-MA5 (K1-f.5): keine Seite Agenten mehr; ein Lauf steht im Warum
      ['/einstellungen/ki/agenten/neu', '/mein-agent'],
      ['/einstellungen/ki/agenten/eigene/550e8400-e29b-41d4-a716-446655440040', '/mein-agent'],
      ['/einstellungen/ki/agenten/550e8400-e29b-41d4-a716-446655440041', '/mein-agent'],
      [
        '/einstellungen/ki/agenten/laeufe/550e8400-e29b-41d4-a716-446655440042',
        '/warum/550e8400-e29b-41d4-a716-446655440042',
      ],
      // AK-01 T2-15 (K2-c.7, E-K2-12): Die Aktivitäten stehen im Verlauf der Akte
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/aktivitaeten',
        '/beziehungen/550e8400-e29b-41d4-a716-446655440010?sicht=privat#verlauf',
      ],
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/aktivitaeten?filter=mails',
        '/beziehungen/550e8400-e29b-41d4-a716-446655440010?sicht=privat&filter=mails#verlauf',
      ],
      // AK-01 T2-15 (K2-f.3, E-K2-45): Übersicht und Teilen der Spielregeln führen ins Blatt
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/beziehung/spielregeln',
        '/beziehungen/550e8400-e29b-41d4-a716-446655440010/spielregeln',
      ],
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/beziehung/spielregeln/teilen',
        '/beziehungen/550e8400-e29b-41d4-a716-446655440010/spielregeln#teilen',
      ],
      // AK-01 T2-15 (K2-f.4, E-K2-47): Einladen geht im Profil-Blatt
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/beziehung/team/einladen',
        '/beziehungen/550e8400-e29b-41d4-a716-446655440010/profil#team',
      ],
      // AK-01 T2-15 (K2-f.1): Liste und Welle des Käufers sind das Objekt Feedback
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/beziehung/feedback',
        '/beziehungen/550e8400-e29b-41d4-a716-446655440010/feedback',
      ],
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/beziehung/feedback/550e8400-e29b-41d4-a716-446655440050',
        '/beziehungen/550e8400-e29b-41d4-a716-446655440010/feedback',
      ],
      // TE-01 T3-15 (K3-a.2, E-K3-10): der Termin ist ein Objekt, die Liste steht in der Akte
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/umsetzung/termine/550e8400-e29b-41d4-a716-446655440060',
        '/termine/550e8400-e29b-41d4-a716-446655440060',
      ],
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/umsetzung/termine/550e8400-e29b-41d4-a716-446655440060?reiter=ergebnisse',
        '/termine/550e8400-e29b-41d4-a716-446655440060?reiter=ergebnisse',
      ],
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/umsetzung/termine',
        '/beziehungen/550e8400-e29b-41d4-a716-446655440010',
      ],
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/umsetzung',
        '/beziehungen/550e8400-e29b-41d4-a716-446655440010',
      ],
      // GP-01, E-K4-30 (K4-e.6): Der Einstieg des Plans leitet auf den Gemeinsamen Plan
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/plan',
        '/beziehungen/550e8400-e29b-41d4-a716-446655440010/plan',
      ],
      // PR-01 (K3-e.4b): Agenda, Notiz und Protokoll des Käufers stehen im Termin
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/umsetzung/termine/550e8400-e29b-41d4-a716-446655440060/agenda',
        '/termine/550e8400-e29b-41d4-a716-446655440060',
      ],
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/umsetzung/termine/550e8400-e29b-41d4-a716-446655440060/protokoll',
        '/termine/550e8400-e29b-41d4-a716-446655440060',
      ],
      [
        '/lieferanten/550e8400-e29b-41d4-a716-446655440010/umsetzung/termine/550e8400-e29b-41d4-a716-446655440060/notiz',
        '/termine/550e8400-e29b-41d4-a716-446655440060',
      ],
    ];
    for (const [from, to] of moves) {
      const response = await open(from);
      expect(response.status, from).toBe(301);
      expect(response.headers.get('location'), from).toBe(to);
    }
    expect((await open('/mein-tag', 'HEAD')).status).toBe(301);
  });

  it('neue Adressen, Unterseiten mit späterem Paket, andere Methoden und die API leiten nicht weiter', async () => {
    for (const path of [
      '/heute',
      // Bis zu ihrem Paket aus der Akte erreichbar (E-K2-12): Überblick mit Jahreszyklus, Pflege,
      // Bearbeiten im Plan (E-K4-30); Spielregeln bearbeiten bleibt als Ablauf (E-K2-45)
      '/lieferanten/550e8400-e29b-41d4-a716-446655440010',
      '/lieferanten/550e8400-e29b-41d4-a716-446655440010/plan/themen',
      '/lieferanten/550e8400-e29b-41d4-a716-446655440010/beziehung/spielregeln/bearbeiten',
      '/lieferanten/550e8400-e29b-41d4-a716-446655440010/umsetzung/massnahmen',
      // K3-a.2 (E-K3-10): Neu, Bearbeiten, Agenda, Notiz und Protokoll bleiben bis zu ihren Paketen
      '/lieferanten/550e8400-e29b-41d4-a716-446655440010/umsetzung/termine/neu',
      '/lieferanten/550e8400-e29b-41d4-a716-446655440010/umsetzung/termine/550e8400-e29b-41d4-a716-446655440060/bearbeiten',
      '/termine/550e8400-e29b-41d4-a716-446655440060',
      '/kunden/550e8400-e29b-41d4-a716-446655440010/umsetzung/termine/550e8400-e29b-41d4-a716-446655440060',
      // K2-f.1: Neue Welle bis K2-f.2, Einladen und Frist bleiben
      '/lieferanten/550e8400-e29b-41d4-a716-446655440010/beziehung/feedback/neu',
      '/lieferanten/550e8400-e29b-41d4-a716-446655440010/beziehung/feedback/550e8400-e29b-41d4-a716-446655440050/einladen',
      '/lieferanten/550e8400-e29b-41d4-a716-446655440010/beziehung/feedback/550e8400-e29b-41d4-a716-446655440050/frist',
      '/kurz-pruefen',
      '/mein-agent',
      '/einstellungen/ki',
      '/kunden/550e8400-e29b-41d4-a716-446655440010/plan',
    ]) {
      expect((await open(path)).status, path).not.toBe(301);
    }
    expect((await open('/mein-tag', 'POST')).status).not.toBe(301);
    expect((await open('/api/heute')).status).toBe(401);
  });
});
