// @vitest-environment jsdom

import type { PotentialInitiative, ValueAccount, ValueOpportunities } from '@reziproq/shared';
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
    // K4-e.6 (E-K4-30): gebuchte Initiativen führen auf ihre Seite im Gemeinsamen Plan, Initiativen
    // ohne Wirkung dorthin, wo man sie einrichtet
    expect(excluded).toHaveProperty('pathname', `/beziehungen/${rel}/initiativen/${uuid(13)}`);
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

  it('K4-d.3b (E-K4-10, Vorlage W-Initiative): Spiegel mit Schätzung, Ausgleich, Reibung, Wertfinder und Potenzial als Blatt', async () => {
    const forecast = {
      id: uuid(21),
      title: 'Prognose gegen Preis und Lieferzeit',
      reason: 'Eine rollierende Prognose ersetzt die Eilabrufe.',
      valueType: 'ebit' as const,
      lowCents: 63_000_00,
      highCents: 63_000_00,
      confidence: 'medium' as const,
      foundAt: '2026-11-23T05:10:00.000Z',
      supplier: { lowCents: 7_012_00, highCents: 37_004_00 },
    };
    const own = api.handle;
    api.handle = (request) => {
      if (request.url === `/api/suppliers/${rel}/wert`) {
        return Response.json({
          ...account,
          potentials: [forecast, ...account.potentials],
          supplierEstimate: { lowCents: 30_000_00, highCents: 45_000_00 },
          friction: {
            rushOrders: 23,
            lowCents: 70_012_00,
            highCents: 100_004_00,
            events: [
              {
                id: uuid(30),
                kind: 'eilabruf',
                occurredAt: '2026-11-19T07:00:00.000Z',
                source: 'erp_import',
                leadDays: 6,
                reference: 'Baureihe X',
                lowCents: 3_044_00,
                highCents: 4_348_00,
              },
            ],
          },
          finder: {
            runAt: '2026-11-23T05:12:00.000Z',
            levers: 9,
            signals: 4,
            gaps: ['Herkunft des Laminats', 'Lagerkosten bei Rheintal'],
          },
        } satisfies ValueAccount);
      }
      if (request.url === `/api/suppliers/${rel}/wertpotenziale`) {
        return Response.json({
          researchEnabled: true,
          canRun: true,
          canDecide: true,
          lastRun: null,
          counts: { new: 2, adopted: 0, realized: 0 },
          totals: [],
          opportunities: [
            {
              id: forecast.id,
              templateKey: 'forecast_sharing',
              title: forecast.title,
              reason: forecast.reason,
              impactType: 'ebit',
              buyer: { low: 6_300_000, high: 6_300_000 },
              supplier: { low: 701_200, high: 3_700_400 },
              supplierEffect: null,
              currency: 'EUR',
              confidence: 'medium',
              confidenceReason: 'template_assumption',
              fromMarket: false,
              steps: [
                {
                  key: 'annual_volume_cents',
                  unit: 'cents',
                  low: '420000000',
                  high: '420000000',
                  source: 'own_data',
                  citations: [],
                  editable: false,
                },
                {
                  key: 'rush_orders',
                  unit: 'quantity',
                  low: '23',
                  high: '23',
                  source: 'own_data',
                  citations: [],
                  editable: false,
                },
              ],
              status: 'new',
              createdAt: '2026-11-23T05:10:00.000Z',
            },
          ],
          checked: {
            templates: 9,
            checkable: 9,
            withOpportunity: 4,
            withoutOpportunity: [],
            notCheckable: 0,
            signals: 4,
          },
          signals: [],
          dataGaps: [],
          outbound: [],
        });
      }
      return own?.(request);
    };
    renderAt(`/beziehungen/${rel}/wert`);
    const summary = await screen.findByText(/sind gesichert\./);
    expect(summary.textContent).toMatch(
      /96\sT€ von 120\sT€ sind gesichert\. Für Nordwerk Guss ist 2026 deutlich weniger herausgekommen als für euch\./,
    );
    expect(
      screen.getByRole('img', { name: /Für Nordwerk Guss: ≈ 30\sT€ bis 45\sT€\./ }),
    ).toBeDefined();
    expect(
      screen.getByText(
        /Prognose gegen Preis und Lieferzeit bringt Nordwerk Guss geschätzt 7\sT€ bis 37\sT€ netto/,
      ),
    ).toBeDefined();
    const friction = screen.getByRole('region', {
      name: 'Reibung · was Nordwerk Guss Geld kostet',
    });
    expect(friction.textContent).toMatch(
      /23 Eilabrufe in 12 Monaten, geschätzt 70\sT€ bis 100\sT€ Kosten bei Nordwerk Guss\./,
    );
    expect(friction.textContent).toMatch(/Eilabruf Baureihe X/);
    expect(friction.textContent).toMatch(/6 Tage Vorlauf/);
    const finder = screen.getByRole('region', { name: 'Was der Wertfinder geprüft hat' });
    expect(finder.textContent).toMatch(/9 Hebel · 4 Marktsignale · 2 Datenlücken/);
    expect(finder.textContent).toMatch(/Lücken: Herkunft des Laminats, Lagerkosten bei Rheintal/);
    // Das Potenzial öffnet als Blatt über dem Wertkonto, mit Rechenweg und Nutzen für beide
    const potentials = screen.getByRole('region', {
      name: /^Potenziale · Wertfinder vom 23\.11\./,
    });
    fireEvent.click(within(potentials).getByRole('link', { name: /Prognose gegen Preis/ }));
    const sheet = await screen.findByRole('dialog', {
      name: 'Prognose gegen Preis und Lieferzeit',
    });
    expect(within(sheet).getByText('Rechenweg · Wert-Engine')).toBeDefined();
    expect(sheet.textContent).toMatch(/Eilabrufe in 12 Monaten/);
    expect(sheet.textContent).toMatch(/Für Nordwerk Guss, geschätzt/);
    expect(sheet.textContent).toMatch(/≈ 7\sT€ bis 37\sT€/);
  });

  describe('K4-f.3 (E-K4-34, Drehbuch K4 Schritt 3): Potenzial als Initiative anlegen', () => {
    const potentialId = uuid(21);
    const initiativeId = uuid(40);
    const list: ValueOpportunities = {
      researchEnabled: true,
      canRun: true,
      canDecide: true,
      lastRun: null,
      counts: { new: 1, adopted: 0, realized: 0 },
      totals: [],
      opportunities: [
        {
          id: potentialId,
          templateKey: 'forecast_sharing',
          title: 'Prognose gegen Preis und Lieferzeit',
          reason: 'Eine rollierende Prognose ersetzt die Eilabrufe.',
          impactType: 'ebit',
          buyer: { low: 6_300_000, high: 6_300_000 },
          supplier: { low: 701_200, high: 3_700_400 },
          supplierEffect: null,
          currency: 'EUR',
          confidence: 'medium',
          confidenceReason: 'template_assumption',
          fromMarket: false,
          steps: [],
          status: 'new',
          createdAt: '2026-11-23T05:10:00.000Z',
        },
      ],
      checked: {
        templates: 9,
        checkable: 9,
        withOpportunity: 1,
        withoutOpportunity: [],
        notCheckable: 0,
        signals: 0,
      },
      signals: [],
      dataGaps: [],
      outbound: [],
    } as unknown as ValueOpportunities;
    const proposal: PotentialInitiative = {
      potentialId,
      relationshipId: rel,
      supplier: 'Rheintal Elektronik',
      title: 'Prognose gegen Preis und Lieferzeit',
      goal: 'Rollierende Prognose über 12 Monate geteilt, Eilabrufe fallen weg',
      benefitBuyer: 'Niedrigerer Preis und kürzere Lieferzeit',
      benefitSupplier: 'Planungssicherheit und weniger Eilabrufe',
      lever: 'price',
      effectType: 'ebit',
      pnlLine: { key: 'material', name: 'Materialaufwand' },
      startsOn: '2026-11-23',
      endsOn: '2027-12-31',
      ownerBuyerName: 'Jan-Luka von Blittersdorff',
      ownerSupplierName: 'Kim Kaiser',
      visibility: 'internal',
      plan: { year: 2026, version: 2, status: 'approved' },
      baseline: {
        inputs: { price_old: '1234' },
        source: {
          initiativeId: uuid(11),
          initiativeTitle: 'Preis Leiterplatten',
          version: 1,
          frozenOn: '2026-01-09',
          frozenByName: 'Jan-Luka von Blittersdorff',
        },
      },
      open: true,
      canCreate: true,
      token: 'stand-1',
    };
    const posted: unknown[] = [];
    const serve = (view: PotentialInitiative, post: () => Response) => {
      const own = api.handle;
      api.handle = (request) => {
        const path = `/api/suppliers/${rel}/wertpotenziale`;
        if (request.url === path) return Response.json(list);
        if (request.url === `${path}/${potentialId}/initiative`) {
          if (request.method === 'GET') return Response.json(view);
          posted.push(request.body);
          return post();
        }
        return own?.(request);
      };
    };
    const open = async () => {
      renderAt(`/beziehungen/${rel}/wert?potenzial=${potentialId}`);
      return screen.findByRole('dialog', { name: 'Prognose gegen Preis und Lieferzeit' });
    };

    beforeEach(() => {
      posted.length = 0;
    });

    it('vorbereitet mit Rechenregel und Baseline 12,34 € je Stück; Anlegen mit Token', async () => {
      serve(proposal, () =>
        Response.json(
          { initiativeId, relationshipId: rel, visibility: 'internal', baselineFrozen: true },
          { status: 201 },
        ),
      );
      const sheet = await open();
      const next = await within(sheet).findByRole('heading', {
        name: 'Prognose gegen Preis und Lieferzeit als Initiative anlegen und die Baseline einfrieren',
      });
      expect(next.closest('[data-slot="next-card"]')?.textContent).toMatch(
        /Reziproq hat die Initiative mit Rechenregel und Baseline 12,34\s€ je Stück vorbereitet\. Erst mit eingefrorener Baseline kann die Wert-Engine messen\./,
      );
      const draft = sheet.querySelector('[data-slot="ai-draft"]');
      expect(draft?.textContent).toMatch(/Entwurf von Reziproq · Initiative/);
      expect(draft?.textContent).toMatch(/\(Preis alt − Preis neu\) × Menge/);
      expect(draft?.textContent).toMatch(/EBIT · GuV-Zeile Materialaufwand/);
      expect(draft?.textContent).toMatch(/12,34\s€/);
      expect(draft?.textContent).toMatch(
        /aus „Preis Leiterplatten“, Version 1, eingefroren am 09\.01\.2026 von Jan-Luka von Blittersdorff/,
      );
      expect(draft?.textContent).toMatch(/23\.11\.2026 bis 31\.12\.2027/);
      expect(draft?.textContent).toMatch(
        /Nur ihr, bis ihr sie im nächsten Plan teilt\. Der Plan 2026 bleibt, wie er freigegeben ist; Rheintal Elektronik sieht das Thema ohne Zahl\./,
      );
      fireEvent.click(within(sheet).getByRole('button', { name: 'Als Initiative anlegen' }));
      const done = await within(sheet).findByRole('heading', {
        name: 'Initiative angelegt, Baseline eingefroren',
      });
      expect(posted).toEqual([{ token: 'stand-1' }]);
      expect(done.closest('[data-slot="next-card"]')?.textContent).toMatch(
        /Sie steht im Wertkonto, nur für euch\. Rheintal Elektronik sieht das Thema ohne Zahl\./,
      );
      expect(
        within(sheet).getByRole('link', { name: 'Initiative ansehen' }).getAttribute('href'),
      ).toBe(`/beziehungen/${rel}/initiativen/${initiativeId}`);
      expect(sheet.querySelector('[data-slot="ai-draft"]')).toBeNull();
    });

    it('anderer Stand: Hinweis statt Anlegen', async () => {
      serve(proposal, () =>
        Response.json({ statusCode: 409, code: 'stand_geaendert' }, { status: 409 }),
      );
      const sheet = await open();
      fireEvent.click(await within(sheet).findByRole('button', { name: 'Als Initiative anlegen' }));
      expect(
        await within(sheet).findByText(
          'Der Vorschlag hat sich inzwischen geändert. Bitte prüft ihn noch einmal.',
        ),
      ).toBeDefined();
    });

    it('ohne Recht nur der Entwurf, ohne Knopf; ohne Baseline „fehlt“', async () => {
      serve({ ...proposal, canCreate: false, token: null, baseline: null }, () =>
        Response.json({}, { status: 500 }),
      );
      const sheet = await open();
      await waitFor(() =>
        expect(sheet.querySelector('[data-slot="ai-draft"]')?.textContent).toMatch(
          /Anlegen dürfen der SRO der Beziehung und Admins\./,
        ),
      );
      expect(within(sheet).queryByRole('button', { name: 'Als Initiative anlegen' })).toBeNull();
      expect(sheet.querySelector('[data-slot="next-card"]')).toBeNull();
      expect(sheet.querySelector('[data-slot="ai-draft"]')?.textContent).toMatch(
        /in dieser Beziehung noch keine passende; nach dem Anlegen einfrieren/,
      );
    });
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
