// @vitest-environment jsdom
import type { CallPoints, NextAction } from '@reziproq/shared';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { akteCounterpartSample } from '@/testing/akte-counterpart-sample';
import { aktePrivateSample } from '@/testing/akte-private-sample';
import { akteSheetsRelationship, akteSheetsSample } from '@/testing/akte-sheets-sample';
import { api, renderAt, setUpApp, signedIn, tearDownApp } from '@/testing/app-harness';

// K2-d.7b (E-K2-16, AK-01): „Gespräch statt Mail“. Die Akte zeigt als Nächstes „Ruf Nils Ott an“
// mit Grund, „Gesprächspunkte“ und „Doch eine Mail“ (Vorlage L-Ueberblick); das Blatt nennt den
// Grund, drei Punkte als Entwurf von Reziproq mit Quellen und die Person.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const id = akteSheetsRelationship;
const commitmentId = '0190a0a0-0000-7000-8000-000000000840';
let sheet: CallPoints;

const callNext: NextAction = {
  scope: 'relationship',
  item: {
    id: commitmentId,
    kind: 'call',
    supplier: 'Rheintal Elektronik',
    detail: '8D-Bericht Charge 4711',
    person: 'Nils Ott',
    reminders: 2,
    dueDate: '2026-11-05',
    href: `/beziehungen/${id}/gespraech/${commitmentId}`,
    relationshipId: id,
  },
  overdueDays: 18,
  minutes: null,
};

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.akteSheets = akteSheetsSample();
  api.aktePrivate = aktePrivateSample();
  api.akteCounterpart = akteCounterpartSample();
  sheet = {
    relationship: { id, name: 'Rheintal Elektronik' },
    commitment: { id: commitmentId, title: '8D-Bericht Charge 4711', dueOn: '2026-11-05' },
    person: {
      name: 'Nils Ott',
      function: 'Qualität',
      email: 'nils@rheintal.example',
      direct: false,
    },
    open: true,
    reminders: ['2026-11-09', '2026-11-16'],
    why: {
      sentence:
        'Seit 05.11. überfällig, 2 Erinnerungen ohne neuen Termin. Mit Nils Ott (Qualität) habt ihr noch nie direkt gesprochen.',
      facts: [],
    },
    points: [
      {
        key: 'stand',
        text: 'Stand klären: „8D-Bericht Charge 4711“ war am 05.11. fällig. Reziproq hat am 09.11. und 16.11. erinnert, ohne neuen Termin.',
        sources: [
          { key: commitmentId, label: '8D-Bericht Charge 4711' },
          { key: 'erinnerungen', label: 'Erinnerungen von Reziproq' },
        ],
      },
      {
        key: 'termin',
        text: 'Einen neuen Termin vereinbaren, der hält, und fragen, was Rheintal Elektronik dafür von euch braucht.',
        sources: [{ key: commitmentId, label: '8D-Bericht Charge 4711' }],
      },
      {
        key: 'quote',
        text: 'Gehaltene Zusagen 2026: ihr 90 %, Rheintal Elektronik 78 %. Bleibt „8D-Bericht Charge 4711“ aus, sinkt die Quote von Rheintal Elektronik.',
        sources: [{ key: 'quote', label: 'Zusagen 2026' }],
      },
    ],
  };
  api.handle = (request) => {
    if (request.url === `/api/beziehungen/${id}/gespraech/${commitmentId}`) {
      return Response.json(sheet);
    }
    if (request.url === `/api/start/als-naechstes?beziehung=${id}`) {
      return Response.json({ next: callNext });
    }
    return undefined;
  };
});
afterEach(tearDownApp);

describe('AK-01 Gespräch statt Mail (K2-d.7b, E-K2-16)', () => {
  it('Akte: Als Nächstes nennt den Grund, „Gesprächspunkte“ öffnet das Blatt, „Doch eine Mail“ Schreiben an Nils Ott', async () => {
    renderAt(`/beziehungen/${id}`);
    expect(await screen.findByText('Als Nächstes · Gespräch statt Mail')).toBeTruthy();
    const card = screen
      .getByText('Als Nächstes · Gespräch statt Mail')
      .closest('[data-slot="next-card"]') as HTMLElement;
    expect(
      within(card).getByRole('heading', { name: 'Ruf Nils Ott an: 8D-Bericht Charge 4711' }),
    ).toBeTruthy();
    expect(
      await within(card).findByText(
        'Seit 05.11. überfällig, 2 Erinnerungen ohne neuen Termin. Mit Nils Ott (Qualität) habt ihr noch nie direkt gesprochen. Drei Gesprächspunkte liegen bereit.',
      ),
    ).toBeTruthy();
    expect(within(card).getByRole('link', { name: 'Gesprächspunkte' }).getAttribute('href')).toBe(
      `/beziehungen/${id}/gespraech/${commitmentId}`,
    );
    expect(within(card).getByRole('link', { name: 'Doch eine Mail' }).getAttribute('href')).toBe(
      `/beziehungen/${id}/schreiben?an=nils%40rheintal.example`,
    );
  });

  it('Blatt: Grund, drei Punkte als Entwurf von Reziproq mit Quellen, die Person und „Doch eine Mail“', async () => {
    renderAt(`/beziehungen/${id}/gespraech/${commitmentId}`);
    const dialog = await screen.findByRole('dialog', { name: 'Ruf Nils Ott an' });
    expect(within(dialog).getByText('8D-Bericht Charge 4711 · Rheintal Elektronik')).toBeTruthy();
    expect(within(dialog).getByRole('heading', { name: 'Warum ein Gespräch' })).toBeTruthy();
    expect(within(dialog).getByText(sheet.why.sentence)).toBeTruthy();
    expect(within(dialog).getByText('Entwurf von Reziproq · 3 Gesprächspunkte')).toBeTruthy();
    const items = within(dialog).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(sheet.points.map((point) => point.text));
    // Quellen ohne Doppel
    expect(within(dialog).getAllByText('8D-Bericht Charge 4711')).toHaveLength(1);
    expect(within(dialog).getByText('Erinnerungen von Reziproq')).toBeTruthy();
    expect(within(dialog).getByText('Zusagen 2026')).toBeTruthy();
    expect(within(dialog).getByText('Qualität · nils@rheintal.example')).toBeTruthy();
    expect(within(dialog).getByRole('link', { name: 'Doch eine Mail' }).getAttribute('href')).toBe(
      `/beziehungen/${id}/schreiben?an=nils%40rheintal.example`,
    );
    expect(
      within(dialog).getByText(
        'Grund und Gesprächspunkte bleiben auf eurer Seite; Rheintal Elektronik sieht sie nicht.',
      ),
    ).toBeTruthy();
  });

  it('T2-09: hat die Zusage einen neuen Termin, sagt das Blatt, dass kein Gespräch mehr nötig ist', async () => {
    sheet = {
      ...sheet,
      open: false,
      points: [],
      why: {
        sentence:
          '„8D-Bericht Charge 4711“ hat einen neuen Termin: 27.11. Ein Gespräch ist nicht mehr nötig.',
        facts: [],
      },
    };
    renderAt(`/beziehungen/${id}/gespraech/${commitmentId}`);
    const dialog = await screen.findByRole('dialog', { name: 'Ruf Nils Ott an' });
    expect(await within(dialog).findByText('Kein Gespräch nötig')).toBeTruthy();
    expect(within(dialog).getByText(sheet.why.sentence)).toBeTruthy();
    expect(within(dialog).queryByRole('link', { name: 'Doch eine Mail' })).toBeNull();
  });
});
