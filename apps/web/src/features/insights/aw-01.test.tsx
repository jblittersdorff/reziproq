// @vitest-environment jsdom

import type { SupplierRings } from '@reziproq/shared';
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
import { expectPageLimits } from '@/testing/page-limits';

// Tests zu docs/specs/AW-01.md in der Oberfläche: Ringpaar des Lieferanten. Die Übersicht unter
// /wert ist mit K4-b.3 die Seite Ergebnisse nach WK-01 (features/value).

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
  api.me = { ...anna, orgRole: 'admin' };
  api.permissions = actionsFor.admin;
});

afterEach(tearDownApp);

const outerRing = () => document.querySelector('[data-slot="goal-rings"] circle.stroke-petrol');
describe('AW-01 Lieferant · Überblick', () => {
  const id = '0190a0a0-0000-7000-8000-000000000001';
  const rings = (target: SupplierRings['target'], canApprove = false): SupplierRings => ({
    fiscalYear: 2026,
    currency: 'EUR',
    securedEbitCents: 3_000_000,
    target,
    commitments: { due: 2, keptOnTime: 1 },
    canPropose: true,
    canApprove,
  });

  it('das Ringpaar zeigt Zusagen im Zeitraum; ein vorgeschlagenes Ziel wartet auf Freigabe', async () => {
    const posted: string[] = [];
    let data = rings({ ebitTargetCents: 5_000_000, approved: false, proposedBy: 'sara' }, true);
    api.handle = (request) => {
      if (request.url === `/api/suppliers/${id}/ergebnisse/ringe`) return Response.json(data);
      if (request.url.endsWith('/ziel/freigeben')) {
        posted.push(request.url);
        data = rings({ ebitTargetCents: 5_000_000, approved: true, proposedBy: 'sara' });
        return new Response(null, { status: 204 });
      }
      if (request.url === `/api/suppliers/${id}`) {
        return Response.json({
          relationshipId: id,
          name: 'Rheintal Elektronik GmbH',
          organizationName: 'Rheintal Elektronik GmbH',
          country: 'DE',
          vatId: null,
          duns: null,
          externalRef: null,
          notes: null,
          status: 'active',
          createdAt: '2026-10-01T08:00:00Z',
          endedAt: null,
          spend: [],
          permissions: { edit: true, editTeam: true },
        });
      }
      return undefined;
    };
    renderAt(`/lieferanten/${id}`);
    expect(await screen.findByText('1 von 2 fälligen rechtzeitig')).toBeTruthy();
    // Unbestätigtes Ziel: kein äußerer Ring, nur die Zahl
    expect(outerRing()).toBeNull();
    expect(screen.getByText(/Ziel .+ vorgeschlagen, Freigabe offen\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ziel freigeben' }));
    await waitFor(() => expect(posted).toHaveLength(1));
    await waitFor(() => expect(outerRing()).not.toBeNull());
    // Ohne Kandidat fehlt die Karte „Größte Chance“
    expect(screen.queryByText('Größte Chance')).toBeNull();
    expectPageLimits(
      document.querySelector('[data-slot="goal-rings"]')?.closest('section') ?? document,
    );
  });

  it('die Karte „Größte Chance“ zeigt das Potenzial und führt zu den Wertpotenzialen', async () => {
    const data = {
      ...rings(null),
      chance: {
        opportunityId: '0190a0a0-0000-7000-8000-0000000000aa',
        templateKey: 'index_clause',
        impactType: 'ebit' as const,
        low: 10_800_000,
        high: 18_000_000,
        confidence: 'medium' as const,
      },
    };
    api.handle = (request) => {
      if (request.url === `/api/suppliers/${id}/ergebnisse/ringe`) return Response.json(data);
      if (request.url === `/api/suppliers/${id}`) {
        return Response.json({
          relationshipId: id,
          name: 'Rheintal Elektronik GmbH',
          organizationName: 'Rheintal Elektronik GmbH',
          country: 'DE',
          vatId: null,
          duns: null,
          externalRef: null,
          notes: null,
          status: 'active',
          createdAt: '2026-10-01T08:00:00Z',
          endedAt: null,
          spend: [],
          permissions: { edit: true, editTeam: true },
        });
      }
      return undefined;
    };
    renderAt(`/lieferanten/${id}`);
    // NAV-10 1.1: als Punkt „Chance“ in „Zusammengefasst von Reziproq“
    const chance = await screen.findByRole('link', { name: /Preisgleitklausel nach Index/ });
    expect(chance.textContent).toMatch(/^Chance/);
    expect(chance.textContent).toMatch(/108.+bis.+180/);
    expect(chance.getAttribute('href')).toBe(
      // K4-d.5: das Potenzial als Blatt im Wertkonto
      `/beziehungen/${id}/wert?potenzial=0190a0a0-0000-7000-8000-0000000000aa`,
    );
  });

  it('die Karte „Größtes Risiko“ zeigt den Hinweis mit Schwere und führt zu ihm (KI-16)', async () => {
    const data = {
      ...rings(null),
      risk: {
        hintId: '0190a0a0-0000-7000-8000-0000000000bb',
        ruleKey: 'performance_drop' as const,
        detail: { kpi: 'Liefertreue', months: 3 },
        severity: 'high' as const,
      },
    };
    api.handle = (request) => {
      if (request.url === `/api/suppliers/${id}/ergebnisse/ringe`) return Response.json(data);
      if (request.url === `/api/suppliers/${id}`) {
        return Response.json({
          relationshipId: id,
          name: 'Rheintal Elektronik GmbH',
          organizationName: 'Rheintal Elektronik GmbH',
          country: 'DE',
          vatId: null,
          duns: null,
          externalRef: null,
          notes: null,
          status: 'active',
          createdAt: '2026-10-01T08:00:00Z',
          endedAt: null,
          spend: [],
          permissions: { edit: true, editTeam: true },
        });
      }
      return undefined;
    };
    renderAt(`/lieferanten/${id}`);
    expect(
      await screen.findByRole('heading', {
        name: '„Liefertreue“ seit 3 Monaten unter Ziel und schlechter werdend',
      }),
    ).toBeTruthy();
    // NAV-10 1.1: Ein Hinweis hoher Schwere ist „Als Nächstes“, mit Schwere als Text; dazu der
    // Punkt „Risiko“ in der Zusammenfassung.
    const card = document.querySelector('[data-slot="next-card"]') as HTMLElement;
    expect(card.textContent).toContain('hoch');
    expect(within(card).getByRole('link', { name: 'Hinweis ansehen' }).getAttribute('href')).toBe(
      '/warum/0190a0a0-0000-7000-8000-0000000000bb',
    );
    const point = screen.getByRole('link', { name: /^Risiko/ });
    expect(point.getAttribute('href')).toBe('/warum/0190a0a0-0000-7000-8000-0000000000bb');
  });
});
