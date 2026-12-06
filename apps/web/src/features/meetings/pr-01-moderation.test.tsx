// @vitest-environment jsdom
import type { ModerationView, SlideView } from '@reziproq/shared';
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

// PR-01 Im Termin (K3-e.2, E-K3-28, Vorlage J-Moderation): Moderatoransicht im Vollbild. Die Folie
// bestimmt den Punkt der Agenda und den Punkt beim Festhalten; nur auf dem eigenen Bildschirm stehen
// Ziel mit Stand und die Fragen aus der Vorbereitung. Jede neue Folie geht an das Folienfenster.

const uuid = (n: number) => `0190a0a0-0000-7000-8000-0000000005${String(n).padStart(2, '0')}`;
const rel = uuid(1);
const mid = uuid(2);
const items = [uuid(11), uuid(12), uuid(13), uuid(14)];

const slide = (position: number, extra: Partial<SlideView>): SlideView => ({
  id: uuid(30 + position),
  position,
  kind: 'point',
  side: null,
  agendaPosition: null,
  agendaItemId: null,
  agendaTitle: null,
  title: `Folie ${position}`,
  claim: null,
  lines: [],
  sources: [],
  chart: null,
  gap: false,
  gapPerson: null,
  upload: null,
  speakerNote: null,
  ...extra,
});

const view = (): ModerationView => ({
  live: {
    meetingId: mid,
    title: 'JBP mit Rheintal Elektronik',
    startsAt: '2026-12-04T09:00:00.000Z',
    durationMinutes: 120,
    now: '2026-12-04T09:36:00.000Z',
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
        points: 1,
      },
      {
        id: items[3] ?? '',
        position: 4,
        title: 'Rohstoffe: Preisgleitklausel Kupfer',
        start: '11:00',
        minutes: 25,
        leads: [],
        points: 0,
      },
    ],
    currentAgendaItemId: items[2] ?? null,
    people: [
      { name: 'Sara Ost', side: 'buyer', participant: true },
      { name: 'Tom Weber', side: 'supplier', participant: true },
    ],
    openCommitments: [],
    points: [
      {
        id: uuid(40),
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
        note: null,
        capturedAt: '2026-12-04T09:36:00.000Z',
        capturedByName: 'Jan-Luka',
      },
    ],
    counts: { zusage: 0, entscheidung: 1, frage: 0, aenderung: 0 },
    transcript: true,
    canCapture: true,
    started: true,
  },
  deck: {
    version: 1,
    sharedAt: '2026-11-27T11:20:00.000Z',
    slides: [
      slide(1, { kind: 'title', title: 'JBP mit Rheintal Elektronik', claim: 'Fr 04.12.2026' }),
      slide(2, {
        kind: 'gap',
        gap: true,
        gapPerson: 'Tom Weber',
        title: 'Machbarkeit 6 Wochen Lieferzeit',
        claim: 'Beitrag fehlt · Tom Weber',
        agendaPosition: 3,
        agendaItemId: items[2] ?? null,
        agendaTitle: 'Prognose, Preis und Lieferzeit',
      }),
      slide(3, {
        title: 'Linie Kupfer',
        claim: 'Preisgleitklausel mit Basis 10/2026',
        agendaPosition: 5,
        agendaItemId: items[3] ?? null,
        agendaTitle: 'Rohstoffe: Preisgleitklausel Kupfer',
      }),
    ],
  },
  goals: [
    {
      id: uuid(50),
      position: 1,
      title: 'Prognose gegen Preis und Lieferzeit',
      achievedWhen: 'Rheintal ab Q2 2027 1,5 % Preis und 6 statt 8 Wochen zusagt',
      agendaItemIds: [items[2] ?? ''],
      captured: { zusage: 0, entscheidung: 1, frage: 0, aenderung: 0 },
    },
  ],
  questions: [
    {
      key: 's1',
      kind: 'ask',
      goalPosition: 1,
      text: 'Ab wann könnt ihr 1,5 % Preis und 6 statt 8 Wochen Lieferzeit zusagen?',
      answer: null,
    },
    {
      key: 'e1',
      kind: 'expected',
      goalPosition: 1,
      text: 'Wie verbindlich ist eure Prognose?',
      answer: 'rollierend 12 Monate, keine Abnahmegarantie',
    },
  ],
  location: null,
  online: true,
  participants: 7,
});

let received: unknown[];
let ended = 0;
let listener: BroadcastChannel | null = null;

beforeEach(() => {
  // Fachzeit Fr 04.12., 10:36 in Berlin (nur Date, Zeitgeber laufen echt)
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-04T09:36:00Z'));
  auth.state = signedIn;
  setUpApp();
  api.permissions = actionsFor.admin;
  api.meetingObjects[mid] = meetingObject(mid, rel, { phase: 'im_termin' });
  api.handle = (request) => {
    if (request.url === `/api/suppliers/${rel}/termine/${mid}/moderation`) {
      return Response.json(view());
    }
    if (request.url === `/api/suppliers/${rel}/termine/${mid}/beenden`) {
      ended += 1;
      return Response.json({ heldUntil: '2026-12-04T09:36:00.000Z', transcriptBlocked: null });
    }
    if (request.url === `/api/suppliers/${rel}/termine/${mid}/moderation/folien`) {
      return Response.json({ title: 'JBP mit Rheintal Elektronik', deck: view().deck });
    }
    return undefined;
  };
  received = [];
  ended = 0;
  listener = new BroadcastChannel(`reziproq-praesentation:${mid}`);
  listener.onmessage = (event) => received.push(event.data);
});

afterEach(() => {
  listener?.close();
  tearDownApp();
  vi.useRealTimers();
});

describe('PR-01 Moderatoransicht (K3-e.2)', () => {
  it('T3-I13: die Folie des Punkts, Agenda mit Restzeit, Ziel 1 mit Stand und Fragen nur für dich', async () => {
    renderAt(`/moderation/${mid}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'JBP mit Rheintal Elektronik' }),
    ).toBeTruthy();
    expect(
      screen.getByText('Joint Business Planning · Präsentationsmodus · Moderatoransicht'),
    ).toBeTruthy();
    expect(screen.getByText('Transkript: an')).toBeTruthy();
    expect(screen.getByText('In Teams nur das Fenster „Reziproq · Folien“ teilen')).toBeTruthy();
    // Die Folie zu Punkt 3 steht auf dem geteilten Bildschirm
    expect(screen.getByRole('region', { name: 'Folie 2' })).toBeTruthy();
    expect(screen.getByText('Folie 2 von 3')).toBeTruthy();
    expect(screen.getByText('Online · 7 Teilnehmende')).toBeTruthy();
    const agenda = screen.getByRole('region', { name: 'Agenda' });
    const current = within(agenda)
      .getAllByRole('listitem')
      .find((item) => item.getAttribute('aria-current') === 'step');
    expect(current?.textContent).toContain('Prognose, Preis und Lieferzeit');
    expect(current?.textContent).toContain('19 Min. von 25 übrig');
    const own = screen.getByRole('region', {
      name: 'Nur auf deinem Bildschirm · aus der Vorbereitung',
    });
    expect(within(own).getByText('Ziel 1')).toBeTruthy();
    expect(within(own).getByText('Prognose gegen Preis und Lieferzeit')).toBeTruthy();
    expect(within(own).getByText('Stand: 1 Entscheidung festgehalten')).toBeTruthy();
    expect(within(own).getByLabelText(/Wie verbindlich ist eure Prognose\?/)).toBeTruthy();
    expect(
      within(own).getByText('Antwort: rollierend 12 Monate, keine Abnahmegarantie'),
    ).toBeTruthy();
    // Festhalten zum Punkt der Folie, vier Knöpfe
    expect(screen.getByText('zu Punkt 3')).toBeTruthy();
    expect(
      within(screen.getByRole('group', { name: 'Art des Punkts' })).getAllByRole('radio'),
    ).toHaveLength(4);
    expect(screen.getByRole('region', { name: 'Zuletzt festgehalten' })).toBeTruthy();
  });

  it('weiter blättern: Punkt 4 ist dran, das Folienfenster bekommt Folie 3', async () => {
    renderAt(`/moderation/${mid}`);
    await screen.findByRole('region', { name: 'Folie 2' });
    fireEvent.click(screen.getByRole('button', { name: 'Weiter zu Folie 3' }));
    expect(await screen.findByRole('region', { name: 'Folie 3' })).toBeTruthy();
    expect(screen.getByText('zu Punkt 4')).toBeTruthy();
    expect(
      screen.getByText('Zu diesem Punkt gibt es kein Ziel aus der Vorbereitung.'),
    ).toBeTruthy();
    await waitFor(() => expect(received).toContainEqual({ type: 'folie', position: 3 }));
  });

  it('Folienfenster: „Reziproq · Folien“, meldet sich und folgt der Moderatoransicht', async () => {
    renderAt(`/folien/${mid}`);
    expect(await screen.findByRole('region', { name: 'Folie 1' })).toBeTruthy();
    await waitFor(() => expect(document.title).toBe('Reziproq · Folien'));
    await waitFor(() => expect(received).toContainEqual({ type: 'hallo' }));
    listener?.postMessage({ type: 'folie', position: 3 });
    expect(await screen.findByRole('region', { name: 'Folie 3' })).toBeTruthy();
    // Nichts aus der Moderatoransicht
    expect(screen.queryByText(/Ziel 1/)).toBeNull();
    expect(screen.queryByText(/Festhalten/)).toBeNull();
    listener?.postMessage({ type: 'ende' });
    expect(await screen.findByText('Präsentation beendet')).toBeTruthy();
  });

  it('E-K3-32: Beenden fragt auf der Seite; „Termin beendet“ setzt das Ende, sonst nur die Präsentation', async () => {
    renderAt(`/moderation/${mid}`);
    await screen.findByRole('region', { name: 'Folie 2' });
    fireEvent.click(screen.getByRole('button', { name: 'Beenden' }));
    const ending = screen.getByRole('group', { name: 'Was endet?' });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(within(ending).getByRole('button', { name: 'Weiter präsentieren' }));
    expect(screen.queryByRole('group', { name: 'Was endet?' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Beenden' }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Was endet?' })).getByRole('button', {
        name: 'Termin beendet',
      }),
    );
    await waitFor(() => expect(ended).toBe(1));
    await waitFor(() => expect(received).toContainEqual({ type: 'ende' }));
  });
});
