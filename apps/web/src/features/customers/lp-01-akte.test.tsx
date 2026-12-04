// @vitest-environment jsdom
import {
  type AccountPlan,
  type AkteCounterpart,
  type AkteShared,
  type CustomerAkteHead,
  type CustomerListInput,
  type CustomerRating,
  type CustomerRatingResponse,
  type CustomerWorkspace,
  type JbpApprovalView,
  movedTo,
  type SupplierNotes,
} from '@reziproq/shared';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anna, api, renderAt, setUpApp, signedIn, tearDownApp } from '@/testing/app-harness';
import { customerNextStep, ratingParts } from './customer-akte';

// Oberflächentests zu docs/specs/LP-01.md (K5-b.2, T5-06 bis T5-10): Akte von Rheintal Elektronik
// zum Kunden Hollmann Antriebe mit den Sichten Gemeinsam, Nur für dich und Von Hollmann.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const id = '0190a0a0-0000-7000-8000-00000000000a';
const halder = '0190a0a0-0000-7000-8000-00000000000b';
const jbp = '0190a0a0-0000-7000-8000-0000000000c1';
const note = (n: number) => `0190a0a0-0000-7000-8000-0000000001${String(n).padStart(2, '0')}`;

const list: CustomerListInput = {
  customers: [
    { relationshipId: halder, name: 'Halder Maschinenbau', nextMeeting: null },
    { relationshipId: id, name: 'Hollmann Antriebe', nextMeeting: '2026-12-04' },
  ],
};
const workspace: CustomerWorkspace = {
  relationshipId: id,
  name: 'Hollmann Antriebe',
  relationshipType: 'Strategisch',
  nextMeeting: '2026-12-04',
};
const head: CustomerAkteHead = {
  relationshipId: id,
  name: 'Hollmann Antriebe',
  status: 'active',
  relationshipType: { name: 'Strategisch', sharedAt: '2026-10-15T11:00:00.000Z' },
  productLine: 'Leiterplatten',
  rating: 'A',
  contact: { name: 'Jan-Luka von Blittersdorff', teamRole: 'sro' },
  nextMeeting: {
    id: jbp,
    type: 'jbp',
    title: 'JBP mit Rheintal Elektronik',
    startsAt: '2026-12-04T09:00:00.000Z',
  },
  lastMeeting: null,
};
const commitment = (
  n: number,
  title: string,
  side: 'buyer' | 'supplier',
  ownerName: string,
  state: AkteShared['commitments'][number]['state'],
): AkteShared['commitments'][number] => ({
  id: `0190a0a0-0000-7000-8000-0000000002${String(n).padStart(2, '0')}`,
  title,
  side,
  ownerName,
  dueOn: '2026-12-15',
  measure: null,
  origin: null,
  planYear: null,
  originDate: null,
  enteredBy: side,
  state,
});
const shared: AkteShared = {
  year: 2026,
  counterpart: 'Hollmann Antriebe',
  quota: {
    own: { kept: 7, due: 9, percent: 78 },
    counterpart: { kept: 9, due: 10, percent: 90 },
  },
  commitments: [
    commitment(1, 'Musterteile Starrflex liefern', 'supplier', 'Kim Kaiser', 'awaiting_own'),
    commitment(2, 'Prognose monatlich teilen', 'buyer', 'Ida Roth', 'awaiting_counterpart'),
  ],
  kept: { count: 16, last: { title: '8D-Bericht', side: 'supplier' } },
  scorecard: null,
  weeks: [
    {
      kind: 'meeting',
      id: jbp,
      startsAt: '2026-12-04T09:00:00.000Z',
      title: 'JBP mit Rheintal Elektronik',
      location: null,
    },
  ],
  plan: { id: '0190a0a0-0000-7000-8000-0000000003aa', status: 'in_review', version: 3, year: 2027 },
  rules: {
    typeName: 'Strategisch',
    status: 'shared',
    since: '2026-10-15T11:00:00.000Z',
    unshared: false,
  },
  feedback: [],
  team: {
    own: [
      { name: 'Kim Kaiser', teamRole: 'sponsor' },
      { name: 'Tom Weber', teamRole: 'sro' },
      { name: 'Lea Brandt', teamRole: 'member' },
    ],
    counterpart: [{ name: 'Jan-Luka von Blittersdorff', teamRole: 'sro' }],
  },
};
const approval: JbpApprovalView = {
  hasPlan: true,
  ownSide: 'supplier',
  status: 'in_review',
  version: 3,
  decisions: [],
  approvedAt: null,
  canSubmit: false,
  canDecide: true,
  canNewVersion: false,
  step: 'supplier',
  sponsorName: 'Mara Weiß',
  requestedAt: null,
  token: 't',
  canRelease: false,
  canReturn: false,
};
const ratingRow: CustomerRating = {
  rating: 'A',
  productLine: 'Leiterplatten',
  year: 2026,
  revenue: { amountCents: 420_000_000, currency: 'EUR' },
  sharePercent: 38,
  updatedAt: '2026-11-02T11:00:00.000Z',
  updatedByName: 'Kim Kaiser',
};
const rating: CustomerRatingResponse = { rating: ratingRow, canEdit: true };
let notes: SupplierNotes;
const plan: AccountPlan = {
  plan: null,
  objectives: [],
  people: [],
  canEdit: true,
};
const counterpart: AkteCounterpart = {
  counterpart: 'Hollmann Antriebe',
  items: [
    {
      kind: 'topic',
      id: '0190a0a0-0000-7000-8000-0000000004aa',
      at: '2026-11-20T09:00:00.000Z',
      personName: 'Jan-Luka von Blittersdorff',
      title: 'Prognose gegen Preis',
      status: 'proposed',
      planYear: 2027,
    },
  ],
  obligations: {
    version: 2,
    typeName: 'Strategisch',
    sharedAt: '2026-10-15T11:00:00.000Z',
    items: [
      {
        id: '0190a0a0-0000-7000-8000-0000000005aa',
        title: { de: 'Liefertreue monatlich melden', en: 'Report delivery monthly' },
        cadence: 'monthly',
      },
    ],
  },
};

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  notes = {
    notes: [
      {
        id: note(1),
        text: 'Mehr als 1,5 % nur mit Mengenzusage 2028',
        context: null,
        authorName: 'Kim Kaiser',
        createdAt: '2026-11-20T11:00:00.000Z',
        own: true,
      },
      {
        id: note(2),
        text: 'Preisgleitklausel nur in beide Richtungen',
        context: null,
        authorName: 'Lea Brandt',
        createdAt: '2026-11-19T11:00:00.000Z',
        own: false,
      },
    ],
    canEdit: true,
  };
  api.me = {
    ...anna,
    name: 'Kim Kaiser',
    firstName: 'Kim',
    organization: { id: 'org-rheintal', name: 'Rheintal Elektronik' },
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
  api.handle = ({ method, url, body }) => {
    const base = `/api/kunden/${id}`;
    if (url === '/api/kunden') return Response.json(list);
    if (url === base) return Response.json(workspace);
    if (url === `${base}/kopf`) return Response.json(head);
    if (url === `${base}/gemeinsam`) return Response.json(shared);
    if (url === `${base}/geteilt`) return Response.json(counterpart);
    if (url === `${base}/jbp/freigabe`) return Response.json(approval);
    if (url === `${base}/kundenwert`) return Response.json(rating);
    if (url === `${base}/eigene-sicht`) return Response.json(plan);
    if (url === `${base}/notizen` && method === 'POST') {
      const input = body as { text: string; context: string | null };
      notes = {
        ...notes,
        notes: [
          {
            id: note(3),
            text: input.text,
            context: input.context,
            authorName: 'Kim Kaiser',
            createdAt: '2026-11-23T08:00:00.000Z',
            own: true,
          },
          ...notes.notes,
        ],
      };
      return Response.json(notes, { status: 201 });
    }
    if (url.startsWith(`${base}/notizen/`) && method === 'DELETE') {
      notes = { ...notes, notes: notes.notes.filter((entry) => !url.endsWith(entry.id)) };
      return Response.json(notes);
    }
    if (url === `${base}/notizen`) return Response.json(notes);
    if (url.startsWith('/api/kunden/')) return Response.json({}, { status: 404 });
    return undefined;
  };
});

afterEach(tearDownApp);

describe('LP-01 Akte beim Lieferanten', () => {
  it('T5-06: Kopf mit „euer Kunde“ und drei Sichten statt der Reiter', async () => {
    renderAt(`/kunden/${id}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Hollmann Antriebe' }),
    ).toBeDefined();
    expect(
      screen.getByText(
        'euer Kunde · Typ Strategisch, geteilt am 15.10. · Leiterplatten · Ansprechpartner Jan-Luka von Blittersdorff · JBP am 04.12.',
      ),
    ).toBeDefined();
    const views = screen.getByRole('navigation', { name: 'Sicht auf die Beziehung' });
    expect(
      within(views)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual([`/kunden/${id}`, `/kunden/${id}?sicht=privat`, `/kunden/${id}?sicht=geteilt`]);
    expect(screen.queryByRole('navigation', { name: 'Arbeitsbereich des Kunden' })).toBeNull();
  });

  it('T5-07, T5-10: Als Nächstes die Freigabe, Spiegel links ihr, Zusagen mit Stand aus eurer Sicht', async () => {
    renderAt(`/kunden/${id}`);
    expect(
      await screen.findByText('Als Nächstes · Hollmann Antriebe hat intern freigegeben'),
    ).toBeDefined();
    expect(screen.getByRole('link', { name: 'Plan freigeben' }).getAttribute('href')).toBe(
      `/kunden/${id}/plan/freigabe`,
    );
    expect(
      screen.getByText(
        'Hollmann Antriebe hält 9 von 10 Zusagen, ihr 7 von 9. Eine Zusage wartet auf eure Bestätigung.',
      ),
    ).toBeDefined();
    expect(
      screen.getByText(
        'links ihr, rechts Hollmann Antriebe · Hollmann Antriebe sieht dieselben Zahlen',
      ),
    ).toBeDefined();
    expect(screen.getByText('Mara Weiß hat freigegeben · deine Freigabe fehlt')).toBeDefined();
    const commitments = screen.getByRole('region', { name: 'Zusagen · 2 offen' });
    expect(within(commitments).getByText('wartet auf euch')).toBeDefined();
    expect(within(commitments).getByText(/^ihr · Kim Kaiser · bis .*15\.12\.$/)).toBeDefined();
    // Das Team: eigene Rollen, vom Kunden die geteilte Person; Halder als eigene Akte
    expect(
      screen.getByText('Kim Kaiser (Sponsor), Tom Weber (Key Account), Lea Brandt'),
    ).toBeDefined();
    expect(screen.getByText('Jan-Luka von Blittersdorff (SRO)')).toBeDefined();
    expect(screen.getByRole('link', { name: /Halder Maschinenbau/ }).getAttribute('href')).toBe(
      `/kunden/${halder}`,
    );
    expect(screen.getByText('eigene Akte · nichts fließt zwischen beiden')).toBeDefined();
  });

  it('T5-09: Nur für dich mit Kundenwert und Notizen; eine Notiz anlegen und löschen', async () => {
    renderAt(`/kunden/${id}?sicht=privat`);
    expect(await screen.findByText('Nur für Rheintal Elektronik')).toBeDefined();
    expect(
      screen.getByText(/A-Kunde · 4,2 Mio\. € Umsatz 2026 · 38 % eures Umsatzes in Leiterplatten/),
    ).toBeDefined();
    expect(screen.getByText('Mehr als 1,5 % nur mit Mengenzusage 2028')).toBeDefined();
    expect(screen.getAllByRole('button', { name: 'Löschen' })).toHaveLength(1);

    fireEvent.change(screen.getByLabelText('Neue Notiz'), {
      target: { value: 'Rüstzeiten SMT im Januar prüfen' },
    });
    fireEvent.change(screen.getByLabelText('Wofür (optional)'), {
      target: { value: 'für das JBP' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Notiz speichern' }));
    const list = await screen.findByRole('region', { name: 'Notizen · 3' });
    expect(within(list).getByText('Rüstzeiten SMT im Januar prüfen')).toBeDefined();
    expect(within(list).getByText(/Kim Kaiser · .* · für das JBP/)).toBeDefined();
    // Die eigene Notiz löschen: nach der Rückfrage ist sie weg
    fireEvent.click(within(list).getAllByRole('button', { name: 'Löschen' })[0] as HTMLElement);
    const question = await screen.findByText('Diese Notiz wirklich löschen?');
    fireEvent.click(
      within(question.closest('fieldset') as HTMLElement).getByRole('button', { name: 'Löschen' }),
    );
    expect(await screen.findByRole('region', { name: 'Notizen · 2' })).toBeDefined();
  });

  it('Kundenwert im Blatt ändern: ein Umsatz ohne Jahr wird nicht gespeichert', async () => {
    renderAt(`/kunden/${id}?sicht=privat`);
    fireEvent.click(await screen.findByRole('button', { name: 'Ändern' }));
    const sheet = await screen.findByRole('dialog', { name: 'Kundenwert' });
    fireEvent.change(within(sheet).getByLabelText('Jahr des Umsatzes (optional)'), {
      target: { value: '' },
    });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Speichern' }));
    expect(
      await within(sheet).findByText('Ein Umsatz gilt für ein Jahr. Bitte das Jahr angeben.'),
    ).toBeDefined();
  });

  it('Von Hollmann: was Hollmann geteilt hat und eure Pflichten aus den Spielregeln', async () => {
    renderAt(`/kunden/${id}?sicht=geteilt`);
    expect(await screen.findByText('Thema fürs JBP: Prognose gegen Preis')).toBeDefined();
    expect(screen.getByText('Liefertreue monatlich melden')).toBeDefined();
    expect(screen.getByText('Was ihr von Hollmann Antriebe nie seht')).toBeDefined();
  });

  it('die bisherigen Bereiche leiten in die Akte (K5-b.2)', () => {
    expect(movedTo(`/kunden/${id}/beziehung`)).toBe(`/kunden/${id}`);
    expect(movedTo(`/kunden/${id}/umsetzung`)).toBe(`/kunden/${id}`);
    expect(movedTo(`/kunden/${id}/eigene-sicht`)).toBe(`/kunden/${id}?sicht=privat#eigene-sicht`);
    // Seiten mit eigenen Funktionen bleiben, bis ihr Paket sie ersetzt
    for (const path of ['/plan', '/plan/freigabe', '/beziehung/team', '/umsetzung/termine']) {
      expect(movedTo(`/kunden/${id}${path}`), path).toBeNull();
    }
  });
});

describe('Rechnungen der Akte beim Lieferanten', () => {
  const base = { relationshipId: id, akte: shared, head, today: '2026-11-23' };
  it('Als Nächstes: Freigabe vor Unterschrift vor Termin in den nächsten 14 Tagen', () => {
    expect(customerNextStep({ ...base, approval })?.kind).toBe('plan');
    const signed = {
      ...shared,
      scorecard: {
        status: 'draft' as const,
        signed: { own: false, counterpart: true },
        period: null,
        kpis: [],
      },
    };
    expect(customerNextStep({ ...base, akte: signed, approval: null })?.kind).toBe('scorecard');
    expect(customerNextStep({ ...base, approval: null })).toMatchObject({
      kind: 'meeting',
      href: `/kunden/${id}/umsetzung/termine/${jbp}`,
    });
    expect(customerNextStep({ ...base, approval: null, today: '2026-11-01' })).toBeNull();
  });

  it('Kundenwert als Zeile, ohne Umsatz oder Anteil kürzer', () => {
    const money = (cents: number) => `${cents / 100_000_000} Mio. €`;
    expect(ratingParts(ratingRow, money, 'de')).toEqual([
      'A-Kunde',
      '4.2 Mio. € Umsatz 2026',
      '38 % eures Umsatzes in Leiterplatten',
    ]);
    expect(
      ratingParts(
        { ...ratingRow, revenue: null, sharePercent: null, productLine: null },
        money,
        'en',
      ),
    ).toEqual(['A customer']);
  });
});
