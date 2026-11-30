// @vitest-environment jsdom
import type { RelationshipsResponse } from '@reziproq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  actionsFor,
  anna,
  api,
  renderAt,
  sampleRelationships,
  sampleSegmentRound,
  sampleSegments,
  setUpApp,
  signedIn,
  tearDownApp,
} from '@/testing/app-harness';

// BZ-01 (K2-b.4): Seite Lieferanten, Linse Liste, nach Vorlage Lieferanten. Kopf, Als Nächstes,
// Das Wichtigste, Filter-Chips, „Mehr Filter“, Sortierung, Zeilen mit Mini-Spiegel (ZQ-01).
// BZ-01 (K2-b.5): Linse Segmente nach Vorlage K2-Segmente, mit den Zahlen von Hollmann (T2-03).

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
});
afterEach(tearDownApp);

/** Text ohne geschützte Leerzeichen, die Intl zwischen Betrag und Währung setzt */
const plain = (value: string | null | undefined) => (value ?? '').replace(/[\u00a0\u202f]/g, ' ');
/** Die Liste unter den Filtern, ohne die Zeilen von „Das Wichtigste“ */
const list = () =>
  document.querySelector<HTMLElement>('[data-slot="relationship-rows"]') as HTMLElement;
/** Namen der Zeilen in der Reihenfolge der Liste */
const names = () =>
  [...(list()?.querySelectorAll('a[href^="/beziehungen/"] b') ?? [])].map((name) =>
    plain(name.firstChild?.textContent).trim(),
  );
const line = (name: RegExp) => within(list()).getByRole('link', { name });
/** Tinte-Karte Als Nächstes */
const card = () => document.querySelector('[data-slot="next-card"]') as HTMLElement;
const requested = (prefix: string) =>
  vi
    .mocked(fetch)
    .mock.calls.map(([url]) => String(url))
    .filter((url) => url.startsWith(prefix));

describe('BZ-01 Linse Liste', () => {
  it('T2-I01: Kopf mit Zahl, Spend und Portfolio; Umschalter Liste und Segmente', async () => {
    renderAt('/beziehungen');
    expect(await screen.findByRole('heading', { level: 1, name: 'Lieferanten' })).toBeTruthy();
    expect(
      await screen.findByText(
        (_, element) =>
          element?.tagName === 'SPAN' &&
          plain(element.textContent) ===
            '4 Beziehungen · 11,83 Mio. € Spend 2026 · 5 Lieferanten im Portfolio',
      ),
    ).toBeTruthy();
    const lenses = screen.getByRole('navigation', { name: 'Ansicht' });
    expect(within(lenses).getByRole('link', { name: 'Liste' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(within(lenses).getByRole('link', { name: 'Segmente' }).getAttribute('href')).toBe(
      '/beziehungen?linse=segmente',
    );
    expect(document.title).toContain('Lieferanten');
  });

  it('T2-I03: Zeilen nach Aufmerksamkeit mit Anzeigename, grauer Zeile, Segment-Chip und Mini-Spiegel', async () => {
    renderAt('/beziehungen');
    await screen.findByText('Rheintal Elektronik');
    expect(names()).toEqual([
      'Rheintal Elektronik',
      'Silesia Guss',
      'Kessler Präzision',
      'Alpen Sensorik',
    ]);
    const rheintal = line(/Rheintal Elektronik/);
    // LS-01: ohne Rechtsform, „(Demo)“ als Kennzeichen
    expect(within(rheintal).getByText('Demo')).toBeTruthy();
    expect(plain(rheintal.textContent)).toContain(
      'Leiterplatten · Deutschland · 4,82 Mio. € · 1 Zusage überfällig',
    );
    expect(within(rheintal).getByText('Strategisch')).toBeTruthy();
    // Desktop und Telefon haben je einen Mini-Spiegel; CSS zeigt nur einen (jsdom kennt kein CSS)
    expect(
      within(rheintal).getAllByRole('img', {
        name: 'Zusagen gehalten: ihr 90 %, Rheintal Elektronik 78 %',
      }),
    ).toHaveLength(2);
    const silesia = line(/Silesia Guss/);
    expect(plain(silesia.textContent)).toContain(
      'Sandguss · Polen · 3,15 Mio. € · Liefertreue 86 %',
    );
    const kessler = line(/Kessler Präzision/);
    expect(within(kessler).getByText('strittig')).toBeTruthy();
    expect(plain(kessler.textContent)).toContain('Segment strittig');
    const alpen = line(/Alpen Sensorik/);
    expect(within(alpen).getByText('ohne Segment')).toBeTruthy();
    expect(within(alpen).getByText('noch keine Zusagen')).toBeTruthy();
    // Jede Zeile führt in die Akte des Lieferanten, ohne Detailleiste
    expect(rheintal.getAttribute('href')).toBe('/beziehungen/00000000-0000-7000-8000-000000000001');
  });

  it('Das Wichtigste: Satz aus belegten Zahlen und die Zeilen Hakt, Fehlt, Info', async () => {
    renderAt('/beziehungen');
    const summary = await screen.findByRole('region', { name: 'Das Wichtigste' });
    expect(within(summary).getByText('Zusammengefasst von Reziproq')).toBeTruthy();
    expect(
      within(summary).getByText(
        'Bei 2 Beziehungen haltet ihr eure Zusagen deutlich besser als der Lieferant. Alpen Sensorik hat noch kein Segment.',
      ),
    ).toBeTruthy();
    const silesia = within(summary).getByRole('link', {
      name: /Silesia Guss hält 3 von 5 Zusagen/,
    });
    expect(silesia.textContent).toContain('Liefertreue 86 % · Hinweis in Arbeit');
    expect(within(silesia).getByText('Hakt')).toBeTruthy();
    expect(silesia.getAttribute('href')).toBe('/warum/00000000-0000-7000-8000-000000000050');
    const unrated = within(summary).getByRole('link', { name: /Alpen Sensorik ohne Segment/ });
    expect(within(unrated).getByText('Fehlt')).toBeTruthy();
    expect(unrated.getAttribute('href')).toBe('/beziehungen?linse=segmente');
    const gap = within(summary).getByRole('link', {
      name: /Rheintal Elektronik: 90 zu 78 % gehaltene Zusagen/,
    });
    expect(gap.textContent).toContain('1 Zusage überfällig: 8D-Bericht Charge 4711');
    expect(within(gap).getByText('Info')).toBeTruthy();
  });

  it('Filter-Chips mit Zahl; die Wahl steht in der Adresse', async () => {
    const router = renderAt('/beziehungen');
    const chips = await screen.findByRole('group', { name: 'Filter' });
    expect(
      within(chips)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Alle · 4', 'Meine · 2', 'Strategisch · 2', 'Offene Zusagen · 2', 'Mehr Filter']);
    expect(
      within(chips).getByRole('button', { name: 'Alle · 4' }).getAttribute('aria-pressed'),
    ).toBe('true');
    fireEvent.click(within(chips).getByRole('button', { name: 'Meine · 2' }));
    await waitFor(() => expect(router.state.location.search).toEqual({ filter: 'meine' }));
    expect(names()).toEqual(['Rheintal Elektronik', 'Silesia Guss']);
    fireEvent.click(within(chips).getByRole('button', { name: 'Offene Zusagen · 2' }));
    await waitFor(() => expect(router.state.location.search).toEqual({ filter: 'offene-zusagen' }));
    fireEvent.click(within(chips).getByRole('button', { name: 'Alle · 4' }));
    await waitFor(() => expect(router.state.location.search).toEqual({}));
  });

  it('T2-I02: sortiert nach Aufmerksamkeit (Standard) oder nach Spend; aus der Adresse wieder hergestellt', async () => {
    const router = renderAt('/beziehungen');
    const sort = await screen.findByRole('combobox', { name: 'Sortierung' });
    expect((sort as HTMLSelectElement).value).toBe('aufmerksamkeit');
    fireEvent.change(sort, { target: { value: 'spend' } });
    await waitFor(() => expect(router.state.location.search).toEqual({ sortierung: 'spend' }));
    expect(names()).toEqual([
      'Rheintal Elektronik',
      'Silesia Guss',
      'Alpen Sensorik',
      'Kessler Präzision',
    ]);
    tearDownApp();
    setUpApp();
    renderAt('/beziehungen?sortierung=spend&filter=strategisch');
    await screen.findByText('Rheintal Elektronik');
    expect(names()).toEqual(['Rheintal Elektronik', 'Silesia Guss']);
    expect((screen.getByRole('combobox', { name: 'Sortierung' }) as HTMLSelectElement).value).toBe(
      'spend',
    );
  });

  it('ignoriert ungültige Werte in der Adresse', async () => {
    renderAt('/beziehungen?filter=keiner&sortierung=name&portfolio=ja');
    await screen.findByText('Rheintal Elektronik');
    expect(names()).toHaveLength(4);
    // Die Karte der Runde (K2-e.4) kommt aus /api/beziehungen/segmente/runde
    expect(
      requested('/api/beziehungen').filter((url) => !url.startsWith('/api/beziehungen/segmente')),
    ).toEqual(['/api/beziehungen']);
  });

  it('Mehr Filter: Portfolio holt die Entwürfe (E-K2-10), „Beendete zeigen“ die beendeten (PLT-03)', async () => {
    const router = renderAt('/beziehungen');
    const more = await screen.findByRole('button', { name: 'Mehr Filter' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(
      screen.getByRole('switch', { name: 'Auch 1 importierten Lieferanten ohne Anbindung zeigen' }),
    );
    await screen.findByText('Test-Lieferant');
    expect(router.state.location.search).toEqual({ portfolio: 1 });
    expect(requested('/api/beziehungen')).toContain('/api/beziehungen?portfolio=1');
    expect(plain(line(/Test-Lieferant/).textContent)).toContain('ohne Anbindung');
    fireEvent.click(screen.getByRole('switch', { name: 'Beendete zeigen' }));
    await screen.findByText('Lombardia Fonderie');
    expect(names().at(-1)).toBe('Lombardia Fonderie');
    expect(plain(line(/Lombardia Fonderie/).textContent)).toContain('beendet');
    expect(screen.getByRole('button', { name: 'Mehr Filter · 2' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Filter zurücksetzen' }));
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    await waitFor(() => expect(names()).toHaveLength(4));
  });

  it('T2-I02: Mehr Filter: Segment, Soll-Typ, Warengruppe mit Untergruppen und Business Unit (NAV-12)', async () => {
    renderAt('/beziehungen?wg=mg-gu');
    // Guss schließt Sandguss ein; mit gesetztem Filter ist „Mehr Filter“ offen
    await waitFor(() => expect(names()).toEqual(['Silesia Guss']));
    expect(screen.getByRole('button', { name: 'Mehr Filter · 1' })).toBeTruthy();
    const select = (label: string) => screen.getByRole('combobox', { name: label });
    fireEvent.change(select('Warengruppe'), { target: { value: '' } });
    fireEvent.change(select('Segment'), { target: { value: 'strittig' } });
    await waitFor(() => expect(names()).toEqual(['Kessler Präzision']));
    fireEvent.change(select('Segment'), { target: { value: 'ohne' } });
    await waitFor(() => expect(names()).toEqual(['Alpen Sensorik']));
    fireEvent.change(select('Segment'), { target: { value: '' } });
    fireEvent.change(select('Soll-Typ'), { target: { value: '3-3' } });
    await waitFor(() =>
      expect(names()).toEqual(['Rheintal Elektronik', 'Silesia Guss', 'Kessler Präzision']),
    );
    fireEvent.change(select('Business Unit'), { target: { value: 'bu-2' } });
    await screen.findByText('Kein Lieferant passt zu diesen Filtern.');
    fireEvent.change(select('Soll-Typ'), { target: { value: '' } });
    await waitFor(() => expect(names()).toEqual(['Alpen Sensorik']));
    // Die Chips zählen über die gefilterten Zeilen
    expect(screen.getByRole('button', { name: 'Alle · 1' })).toBeTruthy();
  });

  it('WG-18: mit Filter Warengruppe zeigt der Chip das Segment dort', async () => {
    renderAt('/beziehungen?wg=mg-lp');
    await waitFor(() => expect(names()).toContain('Rheintal Elektronik'));
    const rheintal = line(/Rheintal Elektronik/);
    expect(within(rheintal).getByText('Hebeln')).toBeTruthy();
    expect(within(rheintal).queryByText('Strategisch')).toBeNull();
    expect(document.body.textContent).toContain('Segment in Leiterplatten');
  });

  it('zeigt acht Zeilen und darunter „N weitere Beziehungen“; ein Klick zeigt alle', async () => {
    const base = sampleRelationships.rows[0];
    const rows = Array.from({ length: 12 }, (_, index) => ({
      ...base,
      relationshipId: `00000000-0000-7000-8000-0000000001${String(index).padStart(2, '0')}`,
      name: `Lieferant ${String(index + 1).padStart(2, '0')}`,
      reason: null,
      attention: 0,
      spend: { amountCents: (12 - index) * 10_000_000, currency: 'EUR' },
    })) as RelationshipsResponse['rows'];
    api.relationships.body = { ...sampleRelationships, rows };
    renderAt('/beziehungen');
    const more = await screen.findByRole('button', { name: /4 weitere Beziehungen/ });
    expect(names()).toHaveLength(8);
    expect(plain(more.textContent)).toContain(
      'Lieferant 09, Lieferant 10, Lieferant 11 und 1 weitere · 1 Mio. €',
    );
    fireEvent.click(more);
    await waitFor(() => expect(names()).toHaveLength(12));
  });

  it('T2-I16: rechts die Bewertungsrunde mit offener Entscheidung und der eigenen vorausgefüllten Bewertung (Vorlage Lieferanten)', async () => {
    renderAt('/beziehungen');
    const progress = await screen.findByRole('link', { name: /12 von 18 Bewertungen da/ });
    expect(progress.getAttribute('href')).toBe('/beziehungen?linse=segmente#runde');
    expect(progress.textContent).toContain('Frist Sa 19.12. · 1 Entscheidung offen');
    const mine = screen.getByRole('link', { name: /Deine Bewertung Baltic Logistics/ });
    expect(mine.getAttribute('href')).toBe(
      '/kurz-pruefen?entwurf=00000000-0000-7000-8000-000000001478',
    );
    expect(mine.textContent).toContain('vorausgefüllt von Reziproq · in Kurz prüfen');
    expect(mine.textContent).toContain('Entwurf');
  });

  it('ohne laufende Runde fehlt die Karte', async () => {
    api.segmentRound = { status: 200, body: { round: null, suppliers: [], next: null } };
    renderAt('/beziehungen');
    await screen.findByText('Rheintal Elektronik');
    expect(screen.queryByText(/12 von 18 Bewertungen/)).toBeNull();
  });

  it('ohne Recht auf Runden fehlt die Karte, und sie wird nicht geholt', async () => {
    api.permissions = actionsFor.member.filter((action) => action !== 'runden.sehen');
    renderAt('/beziehungen');
    await screen.findByText('Rheintal Elektronik');
    expect(screen.queryByText(/12 von 18 Bewertungen/)).toBeNull();
    expect(requested('/api/beziehungen/segmente/runde')).toEqual([]);
  });

  it('K2-e.4b: rechts „Vorschläge von Reziproq“ (Vorlage Lieferanten); Fehlt nennt den Vorschlag für die Runde', async () => {
    renderAt('/beziehungen');
    expect(await screen.findByText('Vorschläge von Reziproq · 2')).toBeTruthy();
    const alpen = screen.getByRole('link', { name: /Alpen Kunststofftechnik wird „Strategisch“/ });
    expect(alpen.getAttribute('href')).toBe('/mappe/segment/00000000-0000-7000-8000-000000000105');
    expect(alpen.textContent).toContain('Qualität 5 statt 3 · 11 von 12 Zusagen gehalten');
    expect(alpen.textContent).toContain('Vorschlag');
    const pearl = screen.getByRole('link', { name: /Pearl River Components bewerten lassen/ });
    expect(plain(pearl.textContent)).toContain(
      '5,64 Mio. € · größter ohne Segment · 3 für die Runde vorgeschlagen',
    );
    const summary = screen.getByRole('region', { name: 'Das Wichtigste' });
    expect(
      within(summary).getByRole('link', { name: /Alpen Sensorik ohne Segment/ }).textContent,
    ).toContain('Reziproq hat ihn für die Bewertungsrunde vorgeschlagen');
  });

  it('K2-e.4b: die graue Zeile nennt den Vorschlag', async () => {
    const body = structuredClone(sampleRelationships);
    const row = body.rows.find((entry) => entry.segment?.name !== 'Strategisch' && entry.segment);
    if (!row) throw new Error('Zeile mit Segment fehlt');
    row.reason = { kind: 'proposal', segment: 'Strategisch' };
    api.relationships = { ...api.relationships, body };
    renderAt('/beziehungen');
    await screen.findByText('Rheintal Elektronik');
    expect(plain(list().textContent)).toContain('Vorschlag: Strategisch');
  });

  it('T2-I01: Pflege: Importieren immer, Hinzufügen nur mit Recht (PLT-03b)', async () => {
    renderAt('/beziehungen');
    expect(
      (await screen.findByRole('link', { name: /Lieferanten importieren/ })).getAttribute('href'),
    ).toBe('/lieferanten/importieren');
    expect(screen.getByRole('link', { name: /Lieferant hinzufügen/ }).getAttribute('href')).toBe(
      '/lieferanten/neu',
    );
    tearDownApp();
    setUpApp();
    api.permissions = actionsFor.viewer;
    renderAt('/beziehungen');
    await screen.findByRole('link', { name: /Lieferanten importieren/ });
    expect(screen.queryByRole('link', { name: /Lieferant hinzufügen/ })).toBeNull();
  });

  it('Als Nächstes zeigt das Thema über alle Beziehungen (scope relationships)', async () => {
    api.handle = ({ url }) =>
      url === '/api/start/als-naechstes?bereich=beziehungen'
        ? Response.json({
            next: {
              scope: 'relationships',
              item: {
                id: 'task-1',
                kind: 'action',
                supplier: 'Rheintal Elektronik',
                detail: null,
                dueDate: '2026-11-23',
                href: '/beziehungen/00000000-0000-7000-8000-000000000001',
              },
              overdueDays: 0,
              minutes: 15,
            },
          })
        : undefined;
    renderAt('/beziehungen');
    await waitFor(() => expect(document.querySelector('[data-slot="next-card"]')).not.toBeNull());
    expect(document.querySelector('[data-slot="next-card"]')?.textContent).toContain(
      'Rheintal Elektronik',
    );
    expect(requested('/api/start/als-naechstes')).toContain(
      '/api/start/als-naechstes?bereich=beziehungen',
    );
  });

  it('leer, Fehler und ohne Recht haben eigene Zustände', { timeout: 20_000 }, async () => {
    api.relationships.body = {
      ...sampleRelationships,
      head: { active: 0, spend: [], portfolio: 0 },
      rows: [],
    };
    api.relationships.drafts = [];
    renderAt('/beziehungen');
    expect(await screen.findByText('Noch keine Lieferanten.')).toBeTruthy();
    tearDownApp();
    setUpApp();
    api.relationships = { ...api.relationships, status: 500, body: { statusCode: 500 } };
    renderAt('/beziehungen');
    // Ein Fehler des Servers wird zweimal wiederholt, bevor die Seite ihn zeigt
    expect(
      await screen.findByText(/konnten nicht geladen werden/, {}, { timeout: 8000 }),
    ).toBeTruthy();
    tearDownApp();
    setUpApp();
    api.relationships = {
      ...api.relationships,
      status: 403,
      body: { statusCode: 403, code: 'keine_berechtigung' },
    };
    renderAt('/beziehungen');
    expect(await screen.findByText('Dir fehlt eine Rolle')).toBeTruthy();
    tearDownApp();
    setUpApp();
    api.me = { ...anna, permissions: { ...anna.permissions, viewSuppliers: false } };
    renderAt('/beziehungen');
    await screen.findByRole('heading', { level: 1, name: 'Lieferanten' });
    await waitFor(() => expect(requested('/api/beziehungen')).toEqual([]));
  });
});

/** Die Matrix der Linse Segmente */
const matrix = () => screen.getByRole('list', { name: 'Matrix der Segmente' });
const segmentsAt = '/beziehungen?linse=segmente';

describe('BZ-01 Linse Segmente (K2-b.5, Vorlage K2-Segmente)', () => {
  it('Kopf mit Portfolio, Bewerteten und Runde; der Umschalter steht auf Segmente', async () => {
    renderAt(segmentsAt);
    expect(await screen.findByRole('heading', { level: 1, name: 'Lieferanten' })).toBeTruthy();
    expect(
      await screen.findByText(
        '46 Lieferanten im Portfolio · 38 bewertet · Bewertungsrunde 2027 läuft bis Sa 19.12.',
      ),
    ).toBeTruthy();
    const lenses = screen.getByRole('navigation', { name: 'Ansicht' });
    expect(
      within(lenses).getByRole('link', { name: 'Segmente' }).getAttribute('aria-current'),
    ).toBe('page');
    // Die Linse holt nur die Segmente und die Karte der Runde (K2-e.4), nicht die Liste
    expect(
      requested('/api/beziehungen').every((url) => url.startsWith('/api/beziehungen/segmente')),
    ).toBe(true);
    expect(document.title).toBe('Lieferanten – Reziproq');
  });

  it('T2-I14: T2-03: Felder 9, 8, 9, 12; Kessler mit gelbem Rand; „Ohne Bewertung · 8“', async () => {
    renderAt(segmentsAt);
    await screen.findByRole('list', { name: 'Matrix der Segmente' });
    const fields = within(matrix()).getAllByRole('listitem');
    expect(fields.map((field) => plain(field.querySelector('b')?.textContent))).toEqual([
      'Entwickeln · 9',
      'Strategisch · 8',
      'Hebeln · 9',
      'Absichern · 12',
    ]);
    // Strittig: gelber Rand und das Wort dazu (Status immer als Text)
    const kessler = within(matrix()).getByText('Kessler Präzision').closest('[data-disputed]');
    expect(kessler?.getAttribute('data-disputed')).toBe('true');
    expect(kessler?.className).toContain('ring-signal-amber');
    expect(kessler?.textContent).toContain('strittig');
    // Namen wie in der Vorlage, das Feld mit beiden höchsten Stufen in Mint
    const strategic = fields[1] as HTMLElement;
    expect(plain(strategic.textContent)).toContain(
      'Rheintal ElektronikSilesia GussNordwerk Gussund 5 weitere',
    );
    expect(strategic.querySelector('a')?.className).toContain('bg-mint-soft');
    expect(plain(strategic.textContent)).toContain('18,4 Mio. €');
    expect(strategic.textContent).toContain('Versorgungsrisiko hoch, Wertbeitrag hoch');
    const unrated = screen.getByRole('link', { name: /Ohne Bewertung · 8/ });
    expect(unrated.getAttribute('href')).toBe('/beziehungen?segment=ohne&portfolio=1');
    expect(plain(unrated.textContent)).toContain('darunter Pearl River Components, 5,64 Mio. €');
    expect(
      screen.getByText(
        'Matrix nach Versorgungsrisiko und Wertbeitrag, aus der letzten Entscheidung je Lieferant. Gelber Rand: Segment strittig.',
      ),
    ).toBeTruthy();
  });

  it('Das Wichtigste: Satz zum Feld Strategisch aus belegten Zahlen, dazu Klären und Fehlt', async () => {
    renderAt(segmentsAt);
    const summary = await screen.findByRole('region', { name: 'Das Wichtigste' });
    expect(plain(summary.textContent)).toContain(
      '8 Lieferanten im Segment „Strategisch“ tragen 18,4 Mio. €, fast die Hälfte des bewerteten Spend.',
    );
    expect(within(summary).getByText('Bewertungsrunde')).toBeTruthy();
    expect(within(summary).getByText('Segmentmodell')).toBeTruthy();
    const clarify = within(summary).getByRole('link', {
      name: /Kessler Präzision: Spanne 3 Stufen bei Qualität, entscheidet über das Segment/,
    });
    expect(clarify.textContent).toContain('Klären');
    expect(clarify.getAttribute('href')).toBe(
      // K2-e.3b: Klären öffnet die Segment-Mappe
      '/mappe/segment/00000000-0000-7000-8000-000000000103',
    );
    const missing = within(summary).getByRole('link', {
      name: /8 Lieferanten ohne Bewertung, darunter der größte: Pearl River Components/,
    });
    expect(missing.textContent).toContain('Fehlt');
    expect(missing.getAttribute('href')).toBe('/beziehungen?segment=ohne&portfolio=1');
    // K2-e.4b (E-K2-23, E-K2-24): Vorschlag von Reziproq, angenommen in der Segment-Mappe
    const proposal = within(summary).getByRole('link', {
      name: /Alpen Kunststofftechnik von „Entwickeln“ nach „Strategisch“/,
    });
    expect(proposal.textContent).toContain('Vorschlag');
    expect(proposal.getAttribute('href')).toBe(
      '/mappe/segment/00000000-0000-7000-8000-000000000105',
    );
  });

  it('E-K2-25: Ohne Bewertung nennt, wie viele für die Runde vorgeschlagen sind', async () => {
    renderAt(segmentsAt);
    const unrated = await screen.findByRole('link', { name: /Ohne Bewertung · 8/ });
    expect(plain(unrated.textContent)).toContain(
      'darunter Pearl River Components, 5,64 Mio. € · 3 davon sind für die Runde vorgeschlagen',
    );
  });

  it('Spend nach Segment: Balken der Größe nach, Wert rechts', async () => {
    renderAt(segmentsAt);
    const card = (await screen.findByText('Spend 2026 nach Segment')).closest(
      'section',
    ) as HTMLElement;
    expect(plain(within(card).getByRole('heading', { level: 2 }).textContent)).toBe(
      '38 bewertete Lieferanten tragen 38 Mio. €',
    );
    expect([...card.querySelectorAll('li')].map((item) => plain(item.textContent))).toEqual([
      'Strategisch18,4 Mio. €',
      'Hebeln9,1 Mio. €',
      'Absichern6,2 Mio. €',
      'Entwickeln4,3 Mio. €',
    ]);
  });

  it('ein Feld öffnet die Liste mit Filter Segment über das ganze Portfolio', async () => {
    const router = renderAt(segmentsAt);
    await screen.findByRole('list', { name: 'Matrix der Segmente' });
    const strategic = within(matrix()).getAllByRole('link')[1] as HTMLElement;
    expect(strategic.getAttribute('href')).toBe('/beziehungen?segment=2-2&portfolio=1');
    fireEvent.click(strategic);
    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({ segment: '2-2', portfolio: 1 }),
    );
    expect(await screen.findByRole('button', { name: 'Mehr Filter · 2' })).toBeTruthy();
  });

  it('T2-I16: rechts die Bewertungsrunde 2027: 12 von 18, je Stand der größte Lieferant, „2 weitere“', async () => {
    renderAt(segmentsAt);
    const card = (await screen.findByText('12 von 18 Bewertungen')).closest(
      '#runde',
    ) as HTMLElement;
    // BZ-01: /portfolio/runden/<id> führt mit K2-e.5 auf diesen Anker
    expect(card).toBeTruthy();
    expect(within(card).getByText('Bewertungsrunde 2027')).toBeTruthy();
    expect(within(card).getByText('6 Bewertende · Frist Sa 19.12.')).toBeTruthy();
    expect(within(card).getByText('67 %')).toBeTruthy();
    const row = (name: string) =>
      within(card).getByText(name).closest('a, [data-slot="row"]') as HTMLElement;
    // Je Stand der größte, nach Spend: fertig, offen, entscheiden, Entwurf
    expect(plain(row('Rheintal Elektronik').textContent)).toContain(
      '4 von 4 · entschieden: Strategisch',
    );
    expect(row('Rheintal Elektronik').textContent).toContain('fertig');
    expect(row('Rheintal Elektronik').getAttribute('href')).toBe(
      '/beziehungen/00000000-0000-7000-8000-000000000101',
    );
    expect(row('Silesia Guss').textContent).toContain('1 von 2 · Frist Sa 19.12.');
    expect(row('Silesia Guss').getAttribute('href')).toBeNull();
    expect(row('Kessler Präzision').textContent).toContain(
      '3 von 3 · Bewertungen liegen weit auseinander',
    );
    expect(row('Kessler Präzision').textContent).toContain('entscheiden');
    expect(row('Kessler Präzision').getAttribute('href')).toBe(
      '/mappe/segment/00000000-0000-7000-8000-000000000103',
    );
    expect(row('Baltic Logistics').textContent).toContain('2 von 3 · deine fehlt, vorausgefüllt');
    expect(row('Baltic Logistics').getAttribute('href')).toBe(
      '/kurz-pruefen?entwurf=00000000-0000-7000-8000-000000001478',
    );
    expect(within(card).queryByText('Lombardia Fonderie')).toBeNull();
    expect(within(card).getByText('2 weitere')).toBeTruthy();
    expect(within(card).getByText('noch keiner vollständig')).toBeTruthy();
  });

  it('T2-I15: Wie die Runde entstand, Nur für euch, Portfolio im Detail', async () => {
    renderAt(segmentsAt);
    expect(await screen.findByText('Vorgeschlagen von Reziproq')).toBeTruthy();
    expect(
      screen.getByText('5 Fokuslieferanten, 2 von Hand ergänzt · bestätigt von Sara Ost'),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: /Kriterien und Gewicht/ }).textContent).toContain(
      // K2-e.5a (E-K2-30): Gewichte der Kriterien je Achse
      'Versorgungsrisiko 100 % · Wertbeitrag 36 %, Qualität 36 %, Innovation 29 %',
    );
    expect(screen.getByText(/Lieferanten sehen weder Bewertung noch Segment/)).toBeTruthy();
    // E-K2-33, E-K2-34 (K2-e.5c): ohne Liste der Runden und ohne „Offene Entscheidungen“
    expect(screen.queryByRole('link', { name: /Alle Bewertungsrunden/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Offene Entscheidungen/ })).toBeNull();
    for (const [name, href] of [
      ['Matrix mit Filtern', '/portfolio/matrix'],
      ['Fokuslieferanten', '/portfolio/fokus'],
      ['Stand der Zyklen', '/portfolio/zyklen'],
      ['Kriterien und Gewicht', '/einstellungen/segmentmodell'],
    ] as const) {
      expect(screen.getByRole('link', { name: new RegExp(name) }).getAttribute('href')).toBe(href);
    }
  });

  it('Als Nächstes der Linse: Kessler festlegen mit „Mappe öffnen“ (Vorlage K2-Segmente)', async () => {
    renderAt(segmentsAt);
    await waitFor(() => expect(card()).not.toBeNull());
    expect(plain(card().textContent)).toContain(
      'Als Nächstes · Bewertungsrunde 2027 · bis Sa 19.12.',
    );
    expect(
      within(card()).getByRole('heading', {
        name: 'Kessler Präzision: Qualität festlegen, dann steht das Segment',
      }),
    ).toBeTruthy();
    expect(
      within(card()).getByText(
        'Die drei Bewertungen liegen bei 2, 4 und 5. Mit 3 bleibt Kessler Präzision in „Entwickeln“, mit 4 „Strategisch“. Reziproq hat die Begründungen zusammengelegt.',
      ),
    ).toBeTruthy();
    expect(within(card()).getByRole('link', { name: 'Mappe öffnen' }).getAttribute('href')).toBe(
      '/mappe/segment/00000000-0000-7000-8000-000000000103',
    );
  });

  it('Als Nächstes der Linse ohne offene Mappe: die eigene vorausgefüllte Bewertung', async () => {
    api.segmentRound = {
      status: 200,
      body: {
        ...sampleSegmentRound,
        next: {
          kind: 'draft',
          relationshipId: '00000000-0000-7000-8000-000000000110',
          name: 'Baltic Logistics (Demo)',
          draftId: '00000000-0000-7000-8000-000000001478',
        },
      },
    };
    renderAt(segmentsAt);
    expect(
      await screen.findByRole('heading', { name: 'Deine Bewertung von Baltic Logistics prüfen' }),
    ).toBeTruthy();
    expect(within(card()).getByRole('link', { name: 'Prüfen' }).getAttribute('href')).toBe(
      '/kurz-pruefen?entwurf=00000000-0000-7000-8000-000000001478',
    );
  });

  it('Als Nächstes der Linse ohne Aufgabe der Runde: das Thema über alle Beziehungen', async () => {
    api.segmentRound = { status: 200, body: { ...sampleSegmentRound, next: null } };
    api.handle = ({ url }) =>
      url === '/api/start/als-naechstes?bereich=beziehungen'
        ? Response.json({
            next: {
              scope: 'relationships',
              item: {
                id: 'task-1',
                kind: 'action',
                supplier: 'Rheintal Elektronik',
                detail: null,
                dueDate: '2026-11-23',
                href: '/beziehungen/00000000-0000-7000-8000-000000000001',
              },
              overdueDays: 0,
              minutes: 15,
            },
          })
        : undefined;
    renderAt(segmentsAt);
    await waitFor(() => expect(card()?.textContent).toContain('Rheintal Elektronik'));
  });

  it('ohne Recht auf Runden und Segmentmodell fehlen diese Wege', async () => {
    api.permissions = actionsFor.member.filter(
      (action) => action !== 'runden.sehen' && action !== 'segmentmodell.sehen',
    );
    renderAt(segmentsAt);
    await screen.findByRole('list', { name: 'Matrix der Segmente' });
    await screen.findByRole('link', { name: /Matrix mit Filtern/ });
    expect(screen.queryByRole('link', { name: /Alle Bewertungsrunden/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Kriterien und Gewicht/ })).toBeNull();
  });

  it('Fehler, ohne Recht, ohne Segmentmodell und leeres Portfolio', {
    timeout: 20_000,
  }, async () => {
    api.relationshipSegments = {
      status: 403,
      body: { statusCode: 403, code: 'keine_berechtigung' },
    };
    renderAt(segmentsAt);
    expect(await screen.findByText('Dir fehlt eine Rolle')).toBeTruthy();
    expect(screen.getByText(/Die Segmente sieht, wer das Portfolio sehen darf/)).toBeTruthy();
    tearDownApp();
    setUpApp();
    api.relationshipSegments = { status: 500, body: { statusCode: 500 } };
    renderAt(segmentsAt);
    // Ein Fehler des Servers wird zweimal wiederholt, bevor die Seite ihn zeigt
    expect(
      await screen.findByText('Die Segmente konnten nicht geladen werden.', {}, { timeout: 8000 }),
    ).toBeTruthy();
    tearDownApp();
    setUpApp();
    api.relationshipSegments = {
      status: 200,
      body: { ...sampleSegments, model: null, fields: [], rated: 0, ratedSpend: [] },
    };
    renderAt(segmentsAt);
    expect(await screen.findByText('Noch kein Segmentmodell')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Segmentmodell einrichten' }).getAttribute('href'),
    ).toBe('/einstellungen/segmentmodell');
    tearDownApp();
    setUpApp();
    api.relationshipSegments = {
      status: 200,
      body: {
        ...sampleSegments,
        portfolio: 0,
        rated: 0,
        fields: [],
        unrated: { count: 0, spend: [], suppliers: [], proposed: 0 },
      },
    };
    renderAt(segmentsAt);
    expect(await screen.findByText('Noch keine Lieferanten im Portfolio')).toBeTruthy();
  });

  it('E-K2-34: Admins ändern die Runde, setzen Entwürfe fort und legen neue Runden im bisherigen Ablauf an', async () => {
    api.me = { ...anna, orgRole: 'admin' };
    api.permissions = actionsFor.admin;
    api.segmentRound = {
      status: 200,
      body: {
        ...sampleSegmentRound,
        drafts: [
          {
            id: '00000000-0000-7000-8000-000000000a09',
            name: 'Nachrunde Elektronik',
            dueDate: '2027-01-15',
          },
        ],
      },
    };
    renderAt(segmentsAt);
    const change = await screen.findByRole('link', { name: /Runde ändern/ });
    expect(change.getAttribute('href')).toBe(
      '/portfolio/runden/00000000-0000-7000-8000-000000000a02',
    );
    expect(change.textContent).toContain('Frist, Nachnominieren, Schließen');
    const draft = screen.getByRole('link', { name: /Entwurf fortsetzen/ });
    expect(draft.getAttribute('href')).toBe(
      '/portfolio/runden/00000000-0000-7000-8000-000000000a09',
    );
    expect(draft.textContent).toContain('Nachrunde Elektronik · Frist Fr 15.01.');
    expect(
      screen.getByRole('link', { name: /Neue Bewertungsrunde anlegen/ }).getAttribute('href'),
    ).toBe('/portfolio/runden/neu');
  });

  it('E-K2-34: ohne Verwalten-Recht weder „Runde ändern“ noch „Neue Bewertungsrunde anlegen“', async () => {
    renderAt(segmentsAt);
    await screen.findByText('12 von 18 Bewertungen');
    expect(screen.queryByRole('link', { name: /Runde ändern/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Neue Bewertungsrunde anlegen/ })).toBeNull();
  });

  it('Weiterleitungen: /portfolio, /portfolio/runden und /portfolio/offen führen hierher, mit Warengruppe zur bisherigen Matrix (E-K2-33, E-K2-34)', async () => {
    let router = renderAt('/portfolio');
    await waitFor(() => expect(router.state.location.pathname).toBe('/beziehungen'));
    expect(router.state.location.search).toMatchObject({ linse: 'segmente' });
    expect(await screen.findByRole('list', { name: 'Matrix der Segmente' })).toBeTruthy();
    tearDownApp();
    setUpApp();
    const group = '0190a0a0-0000-7000-8000-000000000077';
    router = renderAt(`/portfolio?warengruppe=${group}`);
    await waitFor(() => expect(router.state.location.pathname).toBe('/portfolio/matrix'));
    expect(router.state.location.search).toMatchObject({ wg: group });
    tearDownApp();
    setUpApp();
    // K2-e.5c (E-K2-34): die alte Ansicht Runde ist die Karte der Runde
    router = renderAt('/beziehungen?ansicht=runde');
    await waitFor(() => expect(router.state.location.search).toEqual({ linse: 'segmente' }));
    expect(router.state.location.hash).toBe('runde');
    tearDownApp();
    setUpApp();
    router = renderAt('/portfolio/runden');
    await waitFor(() => expect(router.state.location.search).toEqual({ linse: 'segmente' }));
    expect(router.state.location.hash).toBe('runde');
    tearDownApp();
    setUpApp();
    router = renderAt('/portfolio/offen');
    await waitFor(() => expect(router.state.location.search).toEqual({ linse: 'segmente' }));
    tearDownApp();
    setUpApp();
    renderAt('/lieferanten?ansicht=matrix');
    expect(await screen.findByRole('list', { name: 'Matrix der Segmente' })).toBeTruthy();
  });
});
