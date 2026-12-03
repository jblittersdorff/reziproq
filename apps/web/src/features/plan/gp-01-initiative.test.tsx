// @vitest-environment jsdom

import { screen } from '@testing-library/react';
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

// GP-01 (K4-e.4) in der Oberfläche: Initiative im Gemeinsamen Plan nach Vorlage P-Initiative. Ziel,
// Nutzen für beide Seiten, Meilensteine und Zusagen, die Wirkung privat aus dem Wertkonto (bestätigt,
// in Prüfung mit Weg in die Mappe, Rechenregel) und der Verlauf.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const rel = '0190a0a0-0000-7000-8000-000000000301';
const id = '0190a0a0-0000-7000-8000-000000000010';
const booking = '0190a0a0-0000-7000-8000-000000000099';
const detail = {
  initiative: {
    id,
    title: 'Preis Leiterplatten',
    goal: 'Stückpreis Baureihe X durch gebündelte Abrufe um 3 % senken',
    benefitBuyer: 'geringere Materialkosten',
    benefitSupplier: 'planbare Auslastung der SMT-Linie',
    ownerBuyerName: 'Sara Ost',
    ownerSupplierName: 'Tom Weber',
    ownerBuyerUserId: null,
    ownerSupplierUserId: null,
    startsOn: '2026-01-01',
    endsOn: '2026-12-31',
    status: 'running',
    source: 'jbp',
    visibility: 'shared',
    milestones: [
      {
        id: '0190a0a0-0000-7000-8000-000000000011',
        title: 'Rahmenvertrag unterschrieben',
        dueOn: '2026-12-15',
        doneOn: null,
      },
      {
        id: '0190a0a0-0000-7000-8000-000000000012',
        title: 'Abrufmengen abgestimmt',
        dueOn: '2026-01-15',
        doneOn: '2026-01-14',
      },
    ],
    topics: [],
  },
  maturity: { level: 4, steps: [] },
  impact: { effectType: 'ebit', lever: 'price' },
  approved: true,
  canEdit: true,
  ownSide: 'buyer',
  people: [],
};
const account = {
  relationshipId: rel,
  name: 'Rheintal Elektronik',
  fiscalYear: 2026,
  today: '2026-11-23',
  currency: 'EUR',
  targetCents: 10_000_000,
  planApproved: true,
  totals: [],
  initiatives: [
    {
      initiativeId: id,
      title: 'Preis Leiterplatten',
      goal: '',
      level: 4,
      lever: 'price',
      valueType: 'ebit',
      securedCents: 5_600_000,
      confirmedFrom: '2026-01-01',
      confirmedTo: '2026-06-01',
      planDeviationPct: 8,
      bookedCents: 0,
      excluded: false,
    },
  ],
  reviews: [
    {
      bookingId: booking,
      relationshipId: rel,
      relationshipName: 'Rheintal Elektronik',
      initiativeId: id,
      initiativeTitle: 'Preis Leiterplatten',
      valueType: 'ebit',
      from: '2026-07-01',
      to: '2026-09-01',
      cents: 2_399_000,
      planDeviationPct: 8,
      waitingSince: '2026-11-20T17:00:00.000Z',
    },
  ],
  potentials: [],
  lines: [],
  bookings: [],
};

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.me = { ...anna, orgRole: 'admin' };
  api.permissions = actionsFor.admin;
  api.handle = (request) => {
    if (request.url === `/api/suppliers/${rel}/jbp/initiativen/${id}`) return Response.json(detail);
    if (request.url === `/api/suppliers/${rel}/wert`) return Response.json(account);
    if (request.url === `/api/beziehungen/${rel}/plan`) {
      return Response.json({ statusCode: 404 }, { status: 404 });
    }
    if (request.url === `/api/suppliers/${rel}/jbp/zusagen`) {
      return Response.json({
        hasPlan: true,
        ownSide: 'buyer',
        canEdit: true,
        people: [],
        initiatives: [{ id, title: 'Preis Leiterplatten' }],
        buyer: [],
        supplier: [
          {
            id: '0190a0a0-0000-7000-8000-000000000020',
            side: 'supplier',
            own: false,
            title: 'Musterteile Starrflex',
            ownerUserId: null,
            ownerName: 'Kim Kaiser',
            dueOn: '2026-12-15',
            status: 'open',
            evidence: null,
            overdue: false,
            initiative: { id, title: 'Preis Leiterplatten' },
          },
        ],
      });
    }
    if (request.url.startsWith('/api/audit?')) {
      return Response.json({
        entries: [
          {
            id: 'a1',
            occurredAt: '2026-11-08T10:00:00.000Z',
            actorName: 'Sara Ost',
            organization: 'Hollmann',
            action: 'created',
            changes: {},
          },
        ],
      });
    }
    return undefined;
  };
});

afterEach(tearDownApp);

describe('GP-01 Initiative', () => {
  it('Ziel und Nutzen, Meilensteine und Zusagen, Wirkung privat, Verlauf', async () => {
    renderAt(`/beziehungen/${rel}/initiativen/${id}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Preis Leiterplatten' }),
    ).toBeDefined();
    expect(screen.getByRole('link', { name: /Gemeinsamer Plan/ }).getAttribute('href')).toBe(
      `/beziehungen/${rel}/plan`,
    );
    const next = document.querySelector('[data-slot="next-step"]') as HTMLElement;
    expect(next.textContent).toContain('Als Nächstes · Meilenstein 15.12.');
    expect(next.textContent).toContain('Rahmenvertrag unterschrieben');
    expect(
      screen.getByRole('region', { name: 'Ziel und Nutzen · beide Seiten sehen das' }).textContent,
    ).toMatch(/Nutzen für euch\s*geringere Materialkosten/);
    const milestones = await screen.findByRole('region', { name: 'Meilensteine und Zusagen' });
    expect(milestones.textContent).toMatch(/Abrufmengen abgestimmt\s*15\.01\.\s*erledigt 14\.01\./);
    expect(await screen.findByText('Musterteile Starrflex')).toBeDefined();
    const main = screen.getByRole('main');
    expect(
      (await screen.findByText(/Jan\. bis Juni bestätigt, 8 % über Plan/)).textContent,
    ).toBeTruthy();
    expect(main.textContent).toMatch(/Juli bis September in Prüfung\s*24\sT€/);
    expect(
      screen.getByRole('link', { name: /Juli bis September in Prüfung/ }).getAttribute('href'),
    ).toBe(`/mappe/wert/${booking}`);
    expect(main.textContent).toContain('Rechenregel · ');
    // E-K4-30: Bearbeiten und die Wirkung im Detail auf den Seiten unter /lieferanten/<id>
    expect(
      screen.getByRole('link', { name: 'Meilensteine und Status bearbeiten' }).getAttribute('href'),
    ).toBe(`/lieferanten/${rel}/plan/initiativen/${id}`);
    expect(screen.getByRole('link', { name: /Wirkung im Detail/ }).getAttribute('href')).toBe(
      `/lieferanten/${rel}/wirkung/initiativen/${id}`,
    );
    expect(
      await screen.findByText(/Sara Ost/, { selector: '#initiative-verlauf ~ * *' }),
    ).toBeDefined();
  });

  it('K4-f.3 (E-K4-34): interne Initiative aus einem Potenzial, nur für euch', async () => {
    const shared = api.handle;
    api.handle = (request) =>
      request.url === `/api/suppliers/${rel}/jbp/initiativen/${id}`
        ? Response.json({
            ...detail,
            initiative: {
              ...detail.initiative,
              visibility: 'internal',
              startsOn: '2026-11-23',
              endsOn: '2027-12-31',
            },
          })
        : shared?.(request);
    renderAt(`/beziehungen/${rel}/initiativen/${id}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Preis Leiterplatten' }),
    ).toBeDefined();
    const main = screen.getByRole('main');
    expect(main.textContent).toMatch(
      // Den Namen des Lieferanten liefert die Seite des Plans (hier 404)
      /Initiative · November 2026 bis Dezember 2027 · nur für euch, .*sieht das Thema/,
    );
    expect(main.textContent).not.toMatch(/geteilt mit/);
    expect(
      screen.getByRole('region', {
        name: 'Ziel und Nutzen · nur für euch, bis ihr sie im Plan teilt',
      }),
    ).toBeDefined();
  });
});
