// @vitest-environment jsdom

import type { ValueResults } from '@reziproq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  actionsFor,
  anna,
  api,
  renderAt,
  setUpApp,
  signedIn,
  tearDownApp,
} from '@/testing/app-harness';

// WK-01 (K4-b.3) in der Oberfläche: Ergebnisse nach Vorlage Uebersicht. Zeitraum in der Adresse,
// Wertarten nebeneinander ohne Summe, Spiegel ohne Schätzung bis K4-d (E-K4-10), kein Zugriff und
// leerer Zustand.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const rel = '0190a0a0-0000-7000-8000-000000000001';
const results = (period: ValueResults['period']): ValueResults => ({
  period,
  fiscalYear: 2026,
  quarter: 4,
  today: '2026-11-23',
  currency: 'EUR',
  organizationName: 'Hollmann Antriebe',
  next: {
    bookingId: '0190a0a0-0000-7000-8000-000000000003',
    relationshipId: rel,
    relationshipName: 'Rheintal Elektronik',
    initiativeId: '0190a0a0-0000-7000-8000-000000000002',
    initiativeTitle: 'Preis Leiterplatten',
    valueType: 'ebit',
    from: '2026-07-01',
    to: '2026-09-01',
    cents: 23_990_00,
    planDeviationPct: 8,
    waitingSince: '2026-11-20T08:00:00.000Z',
    remind: true,
  },
  totals: [
    {
      valueType: 'ebit',
      securedCents: period === 'quartal' ? 109_000_00 : 412_000_00,
      inReviewCents: 23_990_00,
      initiatives: 17,
      targetCents: period === 'jahr' ? 600_000_00 : null,
    },
    {
      valueType: 'cost_avoidance',
      securedCents: 85_000_00,
      inReviewCents: 0,
      initiatives: 2,
      targetCents: null,
    },
    {
      valueType: 'cash',
      securedCents: 120_000_00,
      inReviewCents: 0,
      initiatives: 1,
      targetCents: null,
    },
  ],
  groups: [{ name: 'Guss', securedCents: 180_000_00, targetCents: 220_000_00 }],
  reviews: [],
  potentials: { count: 0, lowCents: 0, highCents: 0, found: 0, withoutPlan: null },
  supplierEstimate: null,
  friction: null,
  quarters: [
    { quarter: 1, securedCents: 64_000_00, current: false },
    { quarter: 2, securedCents: 98_000_00, current: false },
    { quarter: 3, securedCents: 141_000_00, current: false },
    { quarter: 4, securedCents: 109_000_00, current: true },
  ],
  relationships: [
    {
      relationshipId: rel,
      name: 'Rheintal Elektronik',
      materialGroup: 'Leiterplatten',
      initiatives: 3,
      targetCents: 100_000_00,
      securedCents: 74_000_00,
      potential: { lowCents: 123_000_00, highCents: 153_000_00 },
      planApproved: true,
      supplierEstimate: null,
    },
  ],
  others: { count: 0, securedCents: 0 },
  booked: null,
  maturity: [1, 2, 3, 4, 5].map((level) => ({ level, count: level === 4 ? 17 : 0 })),
  report: null,
});

let requested: string[];

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  requested = [];
  api.me = { ...anna, orgRole: 'admin' };
  api.permissions = actionsFor.admin;
  api.handle = (request) => {
    requested.push(request.url);
    const match = request.url.match(/^\/api\/wert\?zeitraum=(quartal|jahr|seit-start)$/);
    if (match) return Response.json(results(match[1] as ValueResults['period']));
    return undefined;
  };
});

afterEach(tearDownApp);

describe('WK-01 Ergebnisse', () => {
  it('Jahr: Satz mit Anteil am Jahresziel, drei Wertarten nebeneinander, Spiegel ohne Schätzung', async () => {
    renderAt('/wert');
    expect(await screen.findByRole('heading', { level: 1, name: 'Ergebnisse' })).toBeDefined();
    expect(
      await screen.findByText(/412\sT€ EBIT sind gesichert, 69 % des Jahresziels\./),
    ).toBeDefined();
    const tiles = document.querySelectorAll('[data-slot="tile"]');
    expect([...tiles].map((tile) => tile.textContent)).toEqual([
      expect.stringMatching(/^EBIT gesichert412\sT€von 600\sT€ Ziel · 24\sT€ in Prüfung$/),
      expect.stringMatching(/^Kostenvermeidung85\sT€2 Initiativen$/),
      expect.stringMatching(/^Cash, einmalig120\sT€1 Initiative · Working Capital$/),
    ]);
    expect(screen.getByText('Die drei Wertarten stehen nebeneinander und werden nie addiert.'));
    expect(screen.getByRole('img', { name: /Wert für Lieferanten: noch keine Schätzung/ }));
    const accounts = screen.getByRole('region', { name: 'Wertkonto je Beziehung' });
    expect(within(accounts).getByRole('link', { name: /Rheintal Elektronik/ })).toHaveProperty(
      'pathname',
      `/beziehungen/${rel}/wert`,
    );
    // Keine Summe über Wertarten (T4-12): 412 + 85 + 120 steht nirgends
    expect(document.body.textContent).not.toMatch(/617/);
  });

  it('K4-c.5 (Vorlage Uebersicht): „Morgen erinnern“ stellt „Wirkung freigeben“ in Heute zurück', async () => {
    const handle = api.handle;
    const posted: string[] = [];
    api.handle = (request) => {
      if (request.method === 'POST' && request.url.startsWith('/api/heute/frist/')) {
        posted.push(request.url);
        return Response.json({ snoozedUntil: '2026-11-24T06:00:00.000Z' });
      }
      return handle?.(request);
    };
    renderAt('/wert');
    fireEvent.click(await screen.findByRole('button', { name: 'Morgen erinnern' }));
    expect(await screen.findByRole('button', { name: 'Erinnert dich morgen' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(posted).toEqual([
      '/api/heute/frist/value_release/0190a0a0-0000-7000-8000-000000000003/morgen',
    ]);
  });

  it('K4-d.3b (E-K4-10, Vorlage Uebersicht): Satz und Spiegel mit Schätzung, Potenzial mit Kessler, Reibung', async () => {
    api.handle = (request) =>
      request.url === '/api/wert?zeitraum=jahr'
        ? Response.json({
            ...results('jahr'),
            potentials: {
              count: 9,
              lowCents: 600_000_00,
              highCents: 900_000_00,
              found: 11,
              withoutPlan: { name: 'Kessler Präzision', count: 4 },
            },
            supplierEstimate: { lowCents: 120_000_00, highCents: 180_000_00 },
            friction: {
              relationshipId: rel,
              name: 'Rheintal Elektronik',
              rushOrders: 23,
              lowCents: 70_012_00,
              highCents: 100_004_00,
            },
          } satisfies ValueResults)
        : undefined;
    renderAt('/wert');
    expect(
      await screen.findByText(
        /412\sT€ EBIT sind gesichert, 69 % des Jahresziels\. Eure Lieferanten haben 2026 geschätzt 120\sT€ bis 180\sT€ Wert von euch bekommen\./,
      ),
    ).toBeDefined();
    expect(
      screen.getByRole('img', { name: /Wert für Lieferanten: ≈ 120\sT€ bis 180\sT€\./ }),
    ).toBeDefined();
    expect(
      screen.getByText(
        /Wertfinder: 11 Potenziale, 0,6 bis 0,9 Mio\. € EBIT, davon 4 bei Kessler Präzision ohne freigegebenen Plan/,
      ),
    ).toBeDefined();
    const friction = screen.getByRole('region', { name: 'Reibung' });
    expect(friction.textContent).toMatch(
      /23 Eilabrufe bei Rheintal Elektronik, geschätzt 70\sT€ bis 100\sT€ Kosten dort/,
    );
  });

  it('K4-f.2 (WB-01, Vorlage Uebersicht): Zeile Wertbericht mit Empfängerin, Frist und Stand', async () => {
    api.handle = (request) =>
      request.url === '/api/wert?zeitraum=jahr'
        ? Response.json({
            ...results('jahr'),
            report: {
              period: '2026-10-01',
              status: 'entwurf',
              dueOn: '2026-11-30',
              recipientName: 'Mara Weiß',
              sentAt: null,
            },
          } satisfies ValueResults)
        : undefined;
    renderAt('/wert');
    const report = await screen.findByRole('region', { name: 'Wertbericht' });
    expect(report.textContent).toMatch(
      /Wertbericht Oktober\s*Entwurf von Reziproq für Mara Weiß · bis Mo\.?, 30\.11\.\s*Entwurf/,
    );
    expect(within(report).getByRole('link').getAttribute('href')).toBe('/wert/bericht/2026-10');
  });

  it('der Zeitraum steht in der Adresse und lädt neu', async () => {
    renderAt('/wert');
    await screen.findByText(/412\sT€ EBIT sind gesichert/);
    fireEvent.click(screen.getByRole('radio', { name: 'Quartal' }));
    expect(
      await screen.findByText(/109\sT€ EBIT sind in diesem Quartal gesichert\./),
    ).toBeDefined();
    // Der Zeitraum kommt nur aus der Adresse (?zeitraum=); die echte Adresse prüft wk-01-seiten.spec.ts
    expect(requested).toContain('/api/wert?zeitraum=quartal');
  });

  it('ohne Recht ein Hinweis statt der Seite', async () => {
    api.handle = (request) =>
      request.url.startsWith('/api/wert')
        ? Response.json({ statusCode: 403, code: 'keine_berechtigung' }, { status: 403 })
        : undefined;
    renderAt('/wert');
    expect(await screen.findByText('Kein Zugriff auf Ergebnisse')).toBeDefined();
  });

  it('ohne Werte der leere Zustand', async () => {
    api.handle = (request) =>
      request.url.startsWith('/api/wert')
        ? Response.json({
            ...results('jahr'),
            next: null,
            totals: results('jahr').totals.map((line) => ({
              ...line,
              securedCents: 0,
              inReviewCents: 0,
              initiatives: 0,
            })),
            relationships: [],
          })
        : undefined;
    renderAt('/wert');
    await waitFor(() => expect(screen.getByText('Noch nichts gesichert')).toBeDefined());
  });
});
