// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actionsFor, api, renderAt, setUpApp, signedIn, tearDownApp } from '@/testing/app-harness';

// Tests zu docs/specs/PNL-11.md in der Oberfläche: „Excel herunterladen“ im Kopf von Ergebnisse
// holt die Datei für das Geschäftsjahr und speichert sie unter dem Namen vom Server.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

// Seit K4-b.3 steht der Export im Kopf der Seite Ergebnisse (WK-01), Sicht Geschäftsjahr
const results = {
  period: 'jahr',
  fiscalYear: 2026,
  quarter: 4,
  today: '2026-11-15',
  currency: 'EUR',
  organizationName: 'Test-OEM',
  next: null,
  totals: (['ebit', 'cost_avoidance', 'cash'] as const).map((valueType) => ({
    valueType,
    securedCents: 1_000_00,
    inReviewCents: 0,
    initiatives: 1,
    targetCents: null,
  })),
  groups: [],
  reviews: [],
  potentials: { count: 0, lowCents: 0, highCents: 0 },
  quarters: [],
  relationships: [],
  others: { count: 0, securedCents: 0 },
  booked: null,
  maturity: [1, 2, 3, 4, 5].map((level) => ({ level, count: 0 })),
};
let requests: string[];
let saved: string[];

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.permissions = [...actionsFor.admin, 'wirkung.sehen'];
  requests = [];
  saved = [];
  Object.assign(URL, { createObjectURL: () => 'blob:wirkung', revokeObjectURL: () => undefined });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push(this.download);
  });
  api.handle = (request) => {
    requests.push(request.url);
    if (request.url.startsWith('/api/wert?')) return Response.json(results);
    if (request.url.startsWith('/api/wirkung/export')) {
      return new Response('xlsx', {
        headers: {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': `attachment; filename="x.xlsx"; filename*=UTF-8''${encodeURIComponent('Wirkung_Test-OEM_GJ_2026_2026-11-15.xlsx')}`,
        },
      });
    }
    return undefined;
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  tearDownApp();
});

describe('PNL-11 in der Oberfläche', () => {
  it('„Excel herunterladen“ holt die Datei für Sicht und Geschäftsjahr und nimmt den Namen vom Server', async () => {
    renderAt('/wert');
    fireEvent.click(await screen.findByRole('button', { name: 'Excel herunterladen' }));
    await waitFor(() => expect(saved).toEqual(['Wirkung_Test-OEM_GJ_2026_2026-11-15.xlsx']));
    expect(requests).toContain('/api/wirkung/export?sicht=geschaeftsjahr&gj=2026');
  });
});
