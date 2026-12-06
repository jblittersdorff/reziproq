// @vitest-environment jsdom

import type { PlanPage } from '@reziproq/shared';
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

// GP-01 (K4-e.3) in der Oberfläche: Seite des Gemeinsamen Plans nach Vorlage P-Freigabe, ohne Kopf
// der Akte (E-K0-25). Geltende Version mit Freigaben beider Seiten; Entwurf von Reziproq mit
// Änderungen und „Zur Freigabe an <Sponsor>“; interne Freigabe mit Token oder Rückgabe mit Grund
// (E-K4-27); nie Werte.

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
const uuid = (n: number) => `0190a0a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const approval = {
  hasPlan: true,
  ownSide: 'buyer' as const,
  status: 'approved' as const,
  version: 2,
  decisions: [],
  approvedAt: '2026-01-12T11:00:00.000Z',
  canSubmit: false,
  canDecide: false,
  canNewVersion: true,
  step: 'approved' as const,
  sponsorName: 'Mara Weiß',
  requestedAt: null,
  token: 'stand-2',
  canRelease: false,
  canReturn: false,
};
const valid: PlanPage = {
  relationshipId: rel,
  supplier: 'Rheintal Elektronik',
  hasPlan: true,
  year: 2026,
  version: 2,
  approval,
  draft: null,
  changes: [],
  initiatives: [
    {
      id: uuid(10),
      title: 'Preis Leiterplatten',
      buyerName: 'Sara Ost',
      supplierName: 'Tom Weber',
      status: 'running',
      isNew: false,
      startsOn: '2026-01-01',
      endsOn: '2026-12-31',
      next: { title: 'Rahmenvertrag', dueOn: '2027-03-31' },
    },
    {
      id: uuid(11),
      title: 'Digitaler Lieferschein',
      buyerName: 'Ida Roth',
      supplierName: 'Mia Kuhn',
      status: 'done',
      isNew: false,
      startsOn: '2026-01-01',
      endsOn: '2026-06-30',
      next: null,
    },
  ],
  topics: [
    {
      id: uuid(20),
      title: 'Prognosen früher teilen',
      side: 'supplier',
      byName: 'Kim Kaiser',
      status: 'proposed',
      parkReason: null,
      parkedInVersion: null,
    },
  ],
  scorecard: { kpis: [] },
  valid: {
    version: 2,
    year: 2026,
    approvedAt: '2026-01-12T11:00:00.000Z',
    buyerName: 'Mara Weiß',
    buyerAt: '2026-01-09T11:00:00.000Z',
    supplierName: 'Kim Kaiser',
  },
  supplierContact: 'Kim Kaiser',
  canEdit: false,
  today: '2026-11-23',
};
const draft: PlanPage = {
  ...valid,
  year: 2027,
  version: 3,
  approval: {
    ...approval,
    status: 'draft',
    version: 3,
    approvedAt: null,
    canSubmit: true,
    canNewVersion: false,
    step: 'draft',
    token: 'stand-3',
  },
  draft: {
    byReziproq: true,
    byName: null,
    at: '2026-12-04T11:20:00.000Z',
    meeting: { id: uuid(30), title: 'JBP 2027', startsAt: '2026-12-04T09:00:00.000Z' },
  },
  changes: [
    {
      kind: 'neu',
      title: 'Initiative „Prognose gegen Preis“',
      detail: null,
      source: {
        objectType: 'meeting_decision',
        objectId: null,
        label: 'Entscheidung im JBP 04.12.',
      },
    },
    {
      kind: 'strenger',
      title: 'Ziel Liefertreue 97 % statt 95 %',
      detail: null,
      source: { objectType: 'meeting_capture', objectId: null, label: 'Protokoll 04.12.' },
    },
  ],
};

let current: PlanPage = valid;
const posted: { url: string; body: unknown }[] = [];

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.me = { ...anna, orgRole: 'admin' };
  api.permissions = actionsFor.admin;
  current = valid;
  posted.length = 0;
  api.handle = (request) => {
    if (request.url === `/api/beziehungen/${rel}/plan`) return Response.json(current);
    if (request.method === 'POST' && request.url.startsWith(`/api/suppliers/${rel}/jbp/freigabe`)) {
      posted.push({ url: request.url, body: request.body });
      return Response.json({ ...current.approval, step: 'sponsor' });
    }
    return undefined;
  };
});

afterEach(tearDownApp);

describe('GP-01 Gemeinsamer Plan', () => {
  it('geltende Version: Zurück-Link statt Akte-Kopf, Initiativen, Themen, Freigaben beider Seiten', async () => {
    renderAt(`/beziehungen/${rel}/plan`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Gemeinsamer Plan 2026' }),
    ).toBeDefined();
    const main = screen.getByRole('main');
    expect(main.textContent).toContain(
      'Version 2 · gilt · freigegeben 12.01.2026 von beiden Seiten',
    );
    expect(screen.getByRole('link', { name: /Rheintal Elektronik/ }).getAttribute('href')).toBe(
      `/beziehungen/${rel}`,
    );
    const initiatives = screen.getByRole('region', { name: 'Initiativen 2026 · 1' });
    expect(initiatives.textContent).toMatch(
      /Preis Leiterplatten\s*Sara Ost · Tom Weber · Rahmenvertrag bis 31\.03\.\s*läuft/,
    );
    expect(initiatives.textContent).toContain('Fertig: Digitaler Lieferschein');
    expect(screen.getByRole('region', { name: 'Themen ohne Initiative' }).textContent).toMatch(
      /Prognosen früher teilen\s*von Rheintal Elektronik, Kim Kaiser · ins nächste JBP\s*später/,
    );
    const steps = screen.getByRole('region', { name: 'Freigabe' });
    expect(steps.textContent).toMatch(/Interne Freigabe\s*Sponsor Mara Weiß · 09\.01\.2026/);
    expect(steps.textContent).toMatch(/Freigabe Rheintal Elektronik\s*Kim Kaiser · 12\.01\.2026/);
    expect(main.textContent).toContain('Werte der Initiativen stehen im Wertkonto.');
    expect(main.textContent).not.toMatch(/T€|EBIT/);
    expect(screen.queryByRole('button', { name: /Zur Freigabe/ })).toBeNull();
    // GP-01 Regel 2: Alle Versionen bleiben lesbar; ohne Recht zum Bearbeiten kein „Im Plan
    // arbeiten“ (E-K4-30)
    expect(screen.getByRole('link', { name: /Alle Versionen/ }).getAttribute('href')).toBe(
      `/lieferanten/${rel}/plan/versionen`,
    );
    expect(screen.queryByRole('region', { name: 'Im Plan arbeiten' })).toBeNull();
  });

  it('mit Recht zum Bearbeiten: „Im Plan arbeiten“ führt zu Themen, Initiative und Freigaben (E-K4-30)', async () => {
    current = { ...valid, canEdit: true };
    renderAt(`/beziehungen/${rel}/plan`);
    const work = await screen.findByRole('region', { name: 'Im Plan arbeiten' });
    const links = within(work)
      .getAllByRole('link')
      .map((link) => [link.textContent, link.getAttribute('href')]);
    expect(links).toEqual([
      ['Themen sammeln und parken', `/lieferanten/${rel}/plan/themen`],
      ['Initiative anlegen', `/lieferanten/${rel}/plan/initiativen/neu`],
      ['Freigaben und neue Version', `/lieferanten/${rel}/plan/freigabe`],
    ]);
  });

  it('T4-06: Entwurf von Reziproq: Änderungen mit Quelle und „Zur Freigabe an Mara Weiß“', async () => {
    current = draft;
    renderAt(`/beziehungen/${rel}/plan`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Gemeinsamer Plan 2027' }),
    ).toBeDefined();
    const next = document.querySelector('[data-slot="next-step"]') as HTMLElement;
    expect(next.textContent).toContain('Als Nächstes · für Mara Weiß, dann Kim Kaiser');
    expect(next.textContent).toContain(
      'Gemeinsamer Plan 2027, Version 3: Reziproq hat die Ergebnisse aus dem JBP eingearbeitet',
    );
    expect(next.textContent).toContain('Neu sind Initiative „Prognose gegen Preis“.');
    expect(screen.getByRole('main').textContent).toMatch(
      /Entwurf von Reziproq aus dem Protokoll vom 04\.12\./,
    );
    expect(screen.getByRole('main').textContent).toMatch(
      /Strenger\s*Ziel Liefertreue 97 % statt 95 %\s*Protokoll 04\.12\./,
    );
    // Wie die Vorlage: rechts die geltende Version, sie führt zu den Versionen
    expect(screen.getByRole('link', { name: /Version 2 · gilt/ }).getAttribute('href')).toBe(
      `/lieferanten/${rel}/plan/versionen`,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Zur Freigabe an Mara Weiß' }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]?.url).toBe(`/api/suppliers/${rel}/jbp/freigabe/einreichen`);
  });

  it('beim Sponsor: Freigeben mit dem Token des Stands, Zurückgeben nur mit Grund', async () => {
    current = {
      ...draft,
      approval: {
        ...draft.approval,
        status: 'in_review',
        step: 'sponsor',
        canSubmit: false,
        canRelease: true,
        canReturn: true,
      },
    };
    renderAt(`/beziehungen/${rel}/plan`);
    fireEvent.click(await screen.findByRole('button', { name: 'Freigeben' }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual({
      url: `/api/suppliers/${rel}/jbp/freigabe/intern`,
      body: { token: 'stand-3' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Zurückgeben' }));
    const form = screen.getByRole('region', { name: 'Zurückgeben' });
    const send = within(form).getByRole('button', { name: 'Zurückgeben' });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(form).getByLabelText('Warum gibst du die Version zurück?'), {
      target: { value: 'Kupferklausel fehlt' },
    });
    fireEvent.click(send);
    await waitFor(() => expect(posted).toHaveLength(2));
    expect(posted[1]).toEqual({
      url: `/api/suppliers/${rel}/jbp/freigabe/intern/zurueck`,
      body: { comment: 'Kupferklausel fehlt' },
    });
  });
});
