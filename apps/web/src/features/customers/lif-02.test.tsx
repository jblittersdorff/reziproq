// @vitest-environment jsdom
import type {
  CustomerAkteHead,
  CustomerListInput,
  CustomerWorkspace,
  StartData,
} from '@reziproq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anna, api, renderAt, setUpApp, signedIn, tearDownApp } from '@/testing/app-harness';

// Oberflächentests zu docs/specs/LIF-02.md: Arbeitsbereich der Lieferantenseite.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const idA = '0190a0a0-0000-7000-8000-00000000000a';
const idB = '0190a0a0-0000-7000-8000-00000000000b';
const list: CustomerListInput = {
  customers: [
    { relationshipId: idA, name: 'Test-OEM (Demo)', nextMeeting: null },
    { relationshipId: idB, name: 'Zweit-OEM (Demo)', nextMeeting: '2026-12-03' },
  ],
};
const workspace = (relationshipId: string, name: string): CustomerWorkspace => ({
  relationshipId,
  name,
  relationshipType: null,
  nextMeeting: null,
});
const head = (relationshipId: string, name: string): CustomerAkteHead => ({
  relationshipId,
  name,
  status: 'active',
  relationshipType: null,
  productLine: null,
  rating: null,
  contact: null,
  nextMeeting: null,
  lastMeeting: null,
});
const start: StartData = {
  due: { items: [], total: 0 },
  relationships: {
    items: list.customers.map((customer) => ({
      id: customer.relationshipId,
      name: customer.name,
      target: null,
    })),
    total: 2,
  },
  nextMeeting: null,
  portfolio: null,
  openActions: 0,
};

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.me = {
    ...anna,
    name: 'Kim Kaiser',
    firstName: 'Kim',
    organization: { id: 'org-lieferant', name: 'Test-Lieferant (Demo)' },
    orgRole: 'admin',
    permissions: {
      viewOrganizationSettings: true,
      viewBuyerAreas: false,
      viewSuppliers: false,
      viewCustomers: true,
      switchCustomer: false,
    },
  };
  api.permissions = ['organisation.sehen', 'start.sehen', 'kunden.sehen'];
  api.handle = ({ url }) => {
    if (url === '/api/kunden') return Response.json(list);
    if (url === `/api/kunden/${idA}`) return Response.json(workspace(idA, 'Test-OEM (Demo)'));
    // LP-01 (K5-b.2): Kopf der Akte; die Sichten selbst prüft lp-01-akte.test.tsx
    if (url === `/api/kunden/${idA}/kopf`) return Response.json(head(idA, 'Test-OEM (Demo)'));
    if (url === `/api/kunden/${idB}`) return Response.json(workspace(idB, 'Zweit-OEM (Demo)'));
    if (url.startsWith('/api/kunden/')) return Response.json({}, { status: 404 });
    if (url === '/api/start') return Response.json(start);
    if (url === '/api/heute/lieferant') {
      return Response.json({ today: '2026-11-23', focus: [], week: [] });
    }
    return undefined;
  };
});

afterEach(tearDownApp);

describe('LIF-02 Arbeitsbereich des Lieferanten', () => {
  it('die Seitenleiste zeigt Heute, Kunden, Frag Reziproq (seit QS-05), Mein Agent (seit K5-e.5) und Profil, aber keine Käuferbereiche', async () => {
    renderAt('/kunden');
    const nav = await screen.findByRole('navigation', { name: 'Hauptnavigation' });
    await waitFor(() => expect(within(nav).getByRole('link', { name: 'Kunden' })).toBeDefined());
    expect(within(nav).getByRole('link', { name: 'Heute' })).toBeDefined();
    for (const buyer of ['Lieferanten', 'Warengruppen', 'Ergebnisse']) {
      expect(within(nav).queryByRole('link', { name: buyer })).toBeNull();
    }
    // K5-e.5 (LA-01): Mein Agent mit den Aufgaben des Lieferanten
    expect(within(nav).getByRole('link', { name: 'Mein Agent' })).toBeDefined();
  });

  it('Kunden zeigt je Kunde eine Zeile mit nächstem Termin; sie öffnet die Akte', async () => {
    const router = renderAt('/kunden');
    // LP-01 (K5-b.3a): je Kunde eine Zeile mit geteiltem Typ und nächstem Termin
    expect(
      await screen.findByText(/Typ noch nicht geteilt · nächster Termin 03\.12\./),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('link', { name: /^Test-OEM/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/kunden/${idA}`));
    // LP-01 (K5-b.2): die Akte mit drei Sichten, der Name ohne „(Demo)“ wie beim Käufer
    expect(await screen.findByRole('heading', { level: 1, name: 'Test-OEM' })).toBeDefined();
    expect(screen.getByRole('navigation', { name: 'Sicht auf die Beziehung' })).toBeDefined();
  });

  it('T5-06: keine lokale Leiste mehr; der Gemeinsame Plan behält seine Übersicht', async () => {
    renderAt(`/kunden/${idA}/plan`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Gemeinsamer Plan' }),
    ).toBeDefined();
    expect(screen.queryByRole('navigation', { name: 'Arbeitsbereich des Kunden' })).toBeNull();
    // Der Bereich führt zur Vorbereitung des Joint Business Planning (JBP-01).
    expect(screen.getByRole('link', { name: /Vorbereitung/ }).getAttribute('href')).toBe(
      `/kunden/${idA}/plan/vorbereitung`,
    );
  });

  it('ein unbekannter Kunde zeigt einen Hinweis', async () => {
    renderAt('/kunden/0190a0a0-0000-7000-8000-0000000000ff');
    expect((await screen.findAllByText('Diesen Kunden gibt es hier nicht')).length).toBeGreaterThan(
      0,
    );
  });

  // LP-01 (K5-a.1, T5-LP1, E-K5-8): Adressen der Käuferseite gibt es beim Lieferanten nicht
  it.each([
    '/portfolio',
    '/wert',
    '/warengruppen',
    '/beziehungen',
    '/lieferanten/0190a0a0-0000-7000-8000-000000000001',
    '/mappe/wert/0190a0a0-0000-7000-8000-000000000001',
  ])('%s endet mit „nicht gefunden“', async (path) => {
    renderAt(path);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Diese Seite gibt es nicht' }),
    ).toBeDefined();
    expect(screen.queryByText(/Kein Zugriff/)).toBeNull();
  });

  // LP-01 (K5-b.3b, T5-05): Heute nennt die Kunden mit „Zwischen den Akten fließt nichts“
  it('Heute nennt die Kunden und führt in ihre Akte, ohne Fragefeld', async () => {
    renderAt('/heute');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Deine Kunden · 2' }),
    ).toBeDefined();
    expect(screen.getByRole('link', { name: /^Zweit-OEM/ }).getAttribute('href')).toBe(
      `/kunden/${idB}`,
    );
    expect(screen.getByText(/Zwischen den Akten fließt nichts/)).toBeDefined();
    expect(screen.queryByRole('textbox', { name: /Frage/ })).toBeNull();
  });
});
