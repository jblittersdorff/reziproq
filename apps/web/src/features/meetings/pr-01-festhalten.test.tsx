// @vitest-environment jsdom
import type { LiveCapture, MeetingDetail, MeetingPoint } from '@reziproq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  actionsFor,
  api,
  meetingObject,
  renderAt,
  setUpApp,
  signedIn,
  tearDownApp,
} from '@/testing/app-harness';

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

// PR-01 Im Termin (K3-e.1, T3-10): Festhalten mit den Knöpfen Zusage, Entscheidung, Offene Frage und
// Änderung, ohne Knopf „Maßnahme“; jeder Punkt zeigt Zeit, Person, Punkt und Seite, Zusagen als
// Entwurf; die private Notiz steht gestrichelt mit Schloss.

const uuid = (n: number) => `0190a0a0-0000-7000-8000-0000000004${String(n).padStart(2, '0')}`;
const rel = uuid(1);
const mid = uuid(2);
const items = [uuid(11), uuid(12), uuid(13)];

const detail: MeetingDetail = {
  meeting: {
    id: mid,
    type: 'jbp',
    title: 'JBP mit Rheintal Elektronik',
    startsAt: '2026-12-04T09:00:00Z',
    durationMinutes: 120,
    location: null,
    status: 'planned',
    ownerSide: 'buyer',
    protocol: null,
    createdByName: 'Jan-Luka',
  },
  participants: [],
  agenda: [],
  decisions: [],
  note: null,
  canEditMeeting: true,
  canContribute: true,
  live: { sections: [], frozenAt: null },
  canClose: false,
} as unknown as MeetingDetail;

const decision: MeetingPoint = {
  id: uuid(21),
  kind: 'entscheidung',
  text: 'Hollmann teilt ab Januar eine rollierende Prognose für 12 Monate.',
  people: [{ name: 'Sara Ost', side: 'buyer' }],
  side: 'both',
  dueOn: null,
  dueFrom: false,
  agendaItemId: items[2] ?? null,
  agendaPosition: 3,
  agendaTitle: 'Prognose, Preis und Lieferzeit',
  origin: 'human',
  quote: null,
  quoteAt: null,
  quoteBy: null,
  sourceText: null,
  internal: false,
  accepted: true,
  target: null,
  change: null,
  related: null,
  note: 'Sara will die Abweichung auf 15 % begrenzen.',
  capturedAt: '2026-12-04T09:36:00.000Z',
  capturedByName: 'Jan-Luka',
};

const live = (points: MeetingPoint[]): LiveCapture => ({
  meetingId: mid,
  title: 'JBP mit Rheintal Elektronik',
  startsAt: '2026-12-04T09:00:00.000Z',
  durationMinutes: 120,
  now: '2026-12-04T09:41:00.000Z',
  agenda: [
    {
      id: items[0] ?? '',
      position: 1,
      title: 'Rückblick 2026 in Zahlen',
      start: '10:00',
      minutes: 10,
      leads: [],
      points: 0,
    },
    {
      id: items[1] ?? '',
      position: 2,
      title: 'Liefertreue und Qualität',
      start: '10:10',
      minutes: 20,
      leads: [],
      points: 0,
    },
    {
      id: items[2] ?? '',
      position: 3,
      title: 'Prognose, Preis und Lieferzeit',
      start: '10:30',
      minutes: 25,
      leads: [],
      points: points.length,
    },
  ],
  currentAgendaItemId: items[2] ?? null,
  people: [
    { name: 'Jan-Luka', side: 'buyer', participant: true },
    { name: 'Sara Ost', side: 'buyer', participant: true },
    { name: 'Tom Weber', side: 'supplier', participant: true },
    { name: 'Nils Ott', side: 'supplier', participant: false },
  ],
  openCommitments: [
    {
      id: uuid(30),
      title: '8D-Bericht Charge 4711',
      ownerName: 'Nils Ott',
      side: 'supplier',
      dueOn: '2026-11-27',
    },
  ],
  points,
  counts: {
    zusage: points.filter((point) => point.kind === 'zusage').length,
    entscheidung: points.filter((point) => point.kind === 'entscheidung').length,
    frage: 0,
    aenderung: 0,
  },
  transcript: true,
  canCapture: true,
  started: true,
});

let current: LiveCapture;
let posted: unknown[];

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.permissions = actionsFor.admin;
  api.meetingObjects[mid] = meetingObject(mid, rel, { phase: 'im_termin' });
  current = live([decision]);
  posted = [];
  api.handle = (request) => {
    if (request.url === `/api/suppliers/${rel}`) {
      return Response.json({
        relationshipId: rel,
        name: 'Rheintal Elektronik',
        organizationName: 'Rheintal Elektronik',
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
    if (request.url === `/api/suppliers/${rel}/termine/${mid}`) return Response.json(detail);
    if (request.url === `/api/suppliers/${rel}/termine/${mid}/punkte`) {
      if (request.method === 'POST') {
        posted.push(request.body);
        current = live([
          decision,
          {
            ...decision,
            id: uuid(22),
            kind: 'zusage',
            text: 'Rheintal prüft 1,5 % Preis und 6 Wochen Lieferzeit ab Q2 2027',
            people: [{ name: 'Tom Weber', side: 'supplier' }],
            side: 'supplier',
            dueOn: '2026-12-12',
            note: null,
            capturedAt: '2026-12-04T09:41:00.000Z',
          },
        ]);
      }
      return Response.json(current);
    }
    return undefined;
  };
});

afterEach(tearDownApp);

describe('PR-01 Im Termin festhalten (K3-e.1)', () => {
  it('T3-10: vier Knöpfe, kein „Maßnahme“; der Punkt trägt Zeit, Person, Punkt und Seite', async () => {
    renderAt(`/termine/${mid}`);
    const kinds = await screen.findByRole('group', { name: 'Art des Punkts' });
    expect(
      within(kinds)
        .getAllByRole('radio')
        .map((radio) => radio.closest('label')?.textContent),
    ).toEqual(['Zusage', 'Entscheidung', 'Offene Frage', 'Änderung']);
    expect(screen.queryByText(/Maßnahme/)).toBeNull();
    expect(screen.queryByText('Zusage oder Aufgabe aus dem Termin')).toBeNull();
    expect(screen.getByText('zu Punkt 3')).toBeTruthy();
    const list = screen.getByRole('region', { name: 'Festgehalten · 1' });
    const point = within(list).getByRole('article');
    expect(within(point).getByText('Entscheidung')).toBeTruthy();
    expect(within(point).getByText('Sara Ost · beide Seiten · Punkt 3 · 10:36')).toBeTruthy();
    // private Notiz mit Schloss, gestrichelt
    expect(
      within(point)
        .getByText('Sara will die Abweichung auf 15 % begrenzen.')
        .closest('[data-slot="captured-point-note"]'),
    ).toBeTruthy();
    // Agenda mit dem Punkt, der dran ist; Bisher im Termin
    const agenda = screen.getByRole('region', { name: 'Agenda' });
    expect(within(agenda).getByText('jetzt dran')).toBeTruthy();
    const sofar = screen.getByRole('region', { name: 'Bisher im Termin' });
    expect(within(sofar).getByText('Entscheidungen')).toBeTruthy();
  });

  it('eine Zusage festhalten: Wer, Frist und Punkt gehen mit; sie steht als Entwurf', async () => {
    renderAt(`/termine/${mid}`);
    await screen.findByRole('group', { name: 'Art des Punkts' });
    fireEvent.click(screen.getByRole('button', { name: 'Festhalten' }));
    expect(await screen.findByText('Bitte schreib, was festgehalten wird.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Neue Zusage'), {
      target: { value: 'Rheintal prüft 1,5 % Preis und 6 Wochen Lieferzeit ab Q2 2027' },
    });
    fireEvent.change(screen.getByLabelText('Wer'), { target: { value: 'supplier:Tom Weber' } });
    fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '2026-12-12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Festhalten' }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({
      kind: 'zusage',
      agendaItemId: items[2],
      people: [{ name: 'Tom Weber', side: 'supplier' }],
      dueOn: '2026-12-12',
      internal: false,
    });
    const list = await screen.findByRole('region', { name: 'Festgehalten · 2' });
    expect(within(list).getByText('Zusage · Entwurf')).toBeTruthy();
    expect(
      within(list).getByText('Rheintal Elektronik · Tom Weber · bis 12.12.2026 · Punkt 3 · 10:41'),
    ).toBeTruthy();
  });
});
