// @vitest-environment jsdom

import type { ValueAccount } from '@reziproq/shared';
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

// WK-01 (K4-b.4) in der Oberfläche: Wertkonto nach Vorlage W-Initiative. Je Wertart eine Gruppe ohne
// Summe, Initiativen ohne Wirkung für sich, Potenziale mit niedriger Sicherheit grau und nicht in
// Summen, „Was <Lieferant> sieht“ (E-K0-31), kein Zugriff.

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
const uuid = (n: number) => `0190a0a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const account: ValueAccount = {
  relationshipId: rel,
  name: 'Nordwerk Guss',
  fiscalYear: 2026,
  today: '2026-11-23',
  currency: 'EUR',
  targetCents: 120_000_00,
  planApproved: true,
  totals: [
    {
      valueType: 'ebit',
      securedCents: 96_000_00,
      inReviewCents: 0,
      initiatives: 1,
      targetCents: 120_000_00,
    },
    {
      valueType: 'cost_avoidance',
      securedCents: 50_000_00,
      inReviewCents: 0,
      initiatives: 1,
      targetCents: null,
    },
    { valueType: 'cash', securedCents: 0, inReviewCents: 0, initiatives: 0, targetCents: null },
  ],
  initiatives: [
    {
      initiativeId: uuid(10),
      title: 'Preis Gussteile 2026',
      goal: 'Preis je Gussteil',
      level: 4,
      lever: 'price',
      valueType: 'ebit',
      securedCents: 96_000_00,
      confirmedFrom: '2025-10-01',
      confirmedTo: '2026-09-01',
      planDeviationPct: null,
      bookedCents: 0,
      excluded: false,
    },
    {
      initiativeId: uuid(11),
      title: 'Energiezuschlag abgewehrt',
      goal: 'Zuschlag gegen Preis',
      level: 4,
      lever: 'cost_avoidance',
      valueType: 'cost_avoidance',
      securedCents: 50_000_00,
      confirmedFrom: '2026-01-01',
      confirmedTo: '2026-09-01',
      planDeviationPct: -3,
      bookedCents: 0,
      excluded: false,
    },
    {
      initiativeId: uuid(12),
      title: 'Zweite Form für Gehäuse',
      goal: 'Engpass abfangen',
      level: 2,
      lever: null,
      valueType: null,
      securedCents: 0,
      confirmedFrom: null,
      confirmedTo: null,
      planDeviationPct: null,
      bookedCents: 0,
      excluded: false,
    },
    {
      initiativeId: uuid(13),
      title: 'Ausschuss Kerne',
      goal: 'Weniger Ausschuss',
      level: 4,
      lever: 'quality',
      valueType: 'ebit',
      securedCents: 0,
      confirmedFrom: null,
      confirmedTo: null,
      planDeviationPct: null,
      bookedCents: 0,
      excluded: true,
    },
  ],
  reviews: [],
  potentials: [
    {
      id: uuid(20),
      title: 'Starrflex acht Lagen',
      reason: 'Spezifikation auf Marktstandard',
      valueType: 'ebit',
      lowCents: 20_000_00,
      highCents: 30_000_00,
      confidence: 'low',
      foundAt: '2026-11-18T05:00:00.000Z',
      supplier: null,
    },
  ],
  lines: [],
  bookings: [],
  supplierEstimate: null,
  friction: null,
  finder: null,
};

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.me = { ...anna, orgRole: 'admin' };
  api.permissions = actionsFor.admin;
  api.handle = (request) =>
    request.url === `/api/suppliers/${rel}/wert` ? Response.json(account) : undefined;
});

afterEach(tearDownApp);

describe('WK-01 Wertkonto', () => {
  it('je Wertart eine Gruppe, ohne Wirkung für sich, niedrige Sicherheit grau und nicht in Summen', async () => {
    renderAt(`/beziehungen/${rel}/wert`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Wertkonto Nordwerk Guss' }),
    ).toBeDefined();
    expect(screen.getByText(/96\sT€ von 120\sT€ sind gesichert\./)).toBeDefined();
    const ebit = screen.getByRole('region', { name: 'Gebucht 2026 · EBIT' });
    expect(within(ebit).getByText(/Okt\. bis Sep\. bestätigt/)).toBeDefined();
    // PNL-10: mit Savings-Referenz ohne Betrag und mit Hinweis
    const excluded = within(ebit).getByRole('link', { name: /Ausschuss Kerne/ });
    expect(excluded.textContent).toContain('im Savings-Tracking, zählt hier nicht');
    expect(excluded.textContent).not.toMatch(/T€/);
    const avoidance = screen.getByRole('region', { name: 'Gebucht 2026 · Kostenvermeidung' });
    expect(within(avoidance).getByText(/Jan\. bis Sep\. bestätigt, 3 % unter Plan/)).toBeDefined();
    const without = screen.getByRole('region', { name: 'Initiativen ohne Wirkung' });
    expect(within(without).getByRole('link', { name: /Zweite Form für Gehäuse/ })).toHaveProperty(
      'pathname',
      `/lieferanten/${rel}/wirkung/initiativen/${uuid(12)}`,
    );
    const potentials = screen.getByRole('region', { name: 'Potenziale · Wertfinder vom 18.11.' });
    expect(within(potentials).getByText('Sicherheit niedrig, nicht in Summen')).toBeDefined();
    expect(within(potentials).getByText(/20\sT€ bis 30\sT€ EBIT/).className).toContain(
      'text-muted-foreground',
    );
    // Keine Summe über Wertarten: 96 + 50 steht nirgends
    expect(document.body.textContent).not.toMatch(/146/);
    expect(screen.getByText('Was Nordwerk Guss sieht')).toBeDefined();
  });

  it('K4-c.6 (E-K4-19): Ziel vorgeschlagen, der Lead gibt im Wertkonto frei', async () => {
    const posted: { url: string; body: unknown }[] = [];
    let approved = false;
    const own = api.handle;
    api.handle = (request) => {
      if (request.url === `/api/suppliers/${rel}/ergebnisse/ringe`) {
        return Response.json({
          fiscalYear: 2026,
          currency: 'EUR',
          securedEbitCents: 96_000_00,
          target: { ebitTargetCents: 120_000_00, approved, proposedBy: 'Jan-Luka' },
          commitments: { due: 0, keptOnTime: 0 },
          canPropose: true,
          canApprove: true,
          chance: null,
        });
      }
      if (request.url === `/api/suppliers/${rel}/ergebnisse/ziel/freigeben`) {
        posted.push({ url: request.url, body: request.body });
        approved = true;
        return new Response(null, { status: 204 });
      }
      return own?.(request);
    };
    renderAt(`/beziehungen/${rel}/wert`);
    const target = await screen.findByRole('region', { name: 'Ziel 2026' });
    expect(target.textContent).toMatch(/120\sT€ EBIT/);
    expect(target.textContent).toContain('wartet auf die Freigabe');
    fireEvent.click(within(target).getByRole('button', { name: 'Freigeben' }));
    await waitFor(() =>
      expect(posted).toEqual([expect.objectContaining({ body: { year: 2026 } })]),
    );
    expect(
      await within(target).findByText('freigegeben, zählt in Ergebnisse und Wertkonto'),
    ).toBeDefined();
  });

  it('ohne Recht ein Hinweis statt des Kontos', async () => {
    api.handle = (request) =>
      request.url === `/api/suppliers/${rel}/wert`
        ? Response.json({ statusCode: 403, code: 'keine_berechtigung' }, { status: 403 })
        : undefined;
    renderAt(`/beziehungen/${rel}/wert`);
    expect(await screen.findByText('Kein Zugriff auf das Wertkonto')).toBeDefined();
  });
});
