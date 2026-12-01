// @vitest-environment jsdom
import type { DanachView, MeetingPoint, ProtocolSharePreview } from '@reziproq/shared';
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

// PR-01 Danach (K3-e.3b, Vorlage Termin-Ergebnisse, T3-11, T3-14): Als Nächstes die Ergänzungen
// prüfen; zusammengefasst mit Spiegel der Zusagen und Ziel-Abgleich nur für euch; Ergänzungen als
// Entwurf von Reziproq mit Zitat und Uhrzeit, Übernehmen und Verwerfen; Zusagen und Entscheidungen,
// wie sie ins Protokoll gehen; So geht es weiter, So sieht Rheintal das Protokoll, Bleibt bei euch.

const uuid = (n: number) => `0190a0a0-0000-7000-8000-0000000006${String(n).padStart(2, '0')}`;
const rel = uuid(1);
const mid = uuid(2);

const point = (n: number, extra: Partial<MeetingPoint>): MeetingPoint => ({
  id: uuid(20 + n),
  kind: 'zusage',
  text: `Punkt ${n}`,
  people: [],
  side: 'supplier',
  dueOn: null,
  dueFrom: false,
  agendaItemId: null,
  agendaPosition: null,
  agendaTitle: null,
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
  capturedAt: '2026-12-04T09:12:00.000Z',
  capturedByName: 'Jan-Luka',
  ...extra,
});

const captured = [
  point(1, {
    text: 'Liefertreue-Bericht monatlich bis zum 5. Werktag',
    people: [{ name: 'Tom Weber', side: 'supplier' }],
    dueOn: '2027-01-08',
    dueFrom: true,
  }),
  point(2, {
    text: 'Angebot Preisgleitklausel Kupfer, Basis 10/2026',
    people: [{ name: 'Lea Brandt', side: 'supplier' }],
    dueOn: '2026-12-19',
    capturedAt: '2026-12-04T10:18:00.000Z',
    note: 'Preisgrenze: höchstens 2 % über Index, nicht nennen.',
  }),
  point(3, {
    text: 'Starrflex-Muster freigeben',
    side: 'buyer',
    dueOn: '2026-12-18',
    capturedAt: '2026-12-04T10:47:00.000Z',
  }),
  point(4, {
    kind: 'entscheidung',
    text: 'Hollmann teilt ab Januar eine rollierende Prognose für 12 Monate.',
    people: [{ name: 'Sara Ost', side: 'buyer' }],
    side: 'both',
    capturedAt: '2026-12-04T09:36:00.000Z',
  }),
];
const supplements = [
  point(5, {
    kind: 'aenderung',
    text: '8D-Bericht Charge 4711: erledigt',
    side: null,
    origin: 'transcript',
    accepted: null,
    quote: 'Den 8D-Bericht habt ihr seit Freitag im Portal.',
    quoteAt: '10:14',
    quoteBy: 'Tom Weber',
    agendaPosition: 2,
    target: {
      id: uuid(40),
      title: '8D-Bericht Charge 4711',
      dueOn: '2026-11-27',
      side: 'supplier',
    },
    change: { status: 'kept' },
    capturedAt: '2026-12-04T11:05:00.000Z',
  }),
  point(6, {
    kind: 'frage',
    text: 'Wer gibt die Muster bei euch frei?',
    side: 'buyer',
    origin: 'transcript',
    accepted: null,
    quote: 'Wer gibt die Muster bei euch frei?',
    quoteAt: '11:46',
    quoteBy: 'Tom Weber',
    related: { id: uuid(23), text: 'Starrflex-Muster freigeben' },
    capturedAt: '2026-12-04T11:05:00.000Z',
  }),
];

const view = (points: MeetingPoint[]): DanachView => ({
  meetingId: mid,
  title: 'JBP mit Rheintal Elektronik',
  supplier: 'Rheintal Elektronik',
  startsAt: '2026-12-04T09:00:00.000Z',
  durationMinutes: 120,
  heldFrom: '2026-12-04T09:02:00.000Z',
  heldUntil: '2026-12-04T10:51:00.000Z',
  after: true,
  points,
  counts: {
    captured: points.filter((entry) => entry.origin === 'human').length,
    supplements: points.filter((entry) => entry.origin !== 'human').length,
    open: points.filter((entry) => entry.accepted === null).length,
    internal: 0,
    privateNotes: 1,
  },
  goals: [
    {
      id: uuid(50),
      position: 1,
      title: 'Prognose gegen Preis und Lieferzeit',
      status: 'partly',
      reason: 'Prognose entschieden, Preis und Lieferzeit in Prüfung bis 12.12.',
    },
    {
      id: uuid(51),
      position: 2,
      title: 'Preisgleitklausel Kupfer anstoßen',
      status: 'reached',
      reason: 'Angebot Preisgleitklausel Kupfer, Basis 10/2026 bis 19.12.',
    },
  ],
  transcript: {
    status: 'fetched',
    blocked: null,
    fetchedAt: '2026-12-04T11:05:00.000Z',
    deleteAfter: '2027-03-04T11:05:00.000Z',
    durationS: 6540,
  },
  consent: { total: 7, missing: [] },
  participants: [
    { name: 'Jan-Luka', side: 'buyer' },
    { name: 'Tom Weber', side: 'supplier' },
    { name: 'Lea Brandt', side: 'supplier' },
  ],
  draftAt: '2026-12-04T11:05:00.000Z',
  notes: null,
  canDecide: true,
  protocol: null,
  links: [],
});

let current: DanachView;
let decided: string[];
let bodies: unknown[];
let open: MeetingPoint[];

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.permissions = actionsFor.admin;
  api.meetingObjects[mid] = meetingObject(mid, rel, {
    title: 'JBP mit Rheintal Elektronik',
    phase: 'danach',
    status: 'held',
    heldFrom: '2026-12-04T09:02:00.000Z',
    heldUntil: '2026-12-04T10:51:00.000Z',
  });
  open = [...supplements];
  current = view([...captured, ...open]);
  decided = [];
  bodies = [];
  api.handle = (request) => {
    const base = `/api/suppliers/${rel}/termine/${mid}`;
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
    if (request.url === base) {
      return Response.json({
        meeting: {
          id: mid,
          type: 'jbp',
          title: 'JBP mit Rheintal Elektronik',
          startsAt: '2026-12-04T09:00:00Z',
          durationMinutes: 120,
          location: null,
          status: 'held',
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
      });
    }
    if (request.url === `${base}/danach`) return Response.json(current);
    const decide = request.url.match(/\/punkte\/([0-9a-f-]+)\/(uebernehmen|verwerfen)$/);
    if (decide && request.method === 'POST') {
      decided.push(`${decide[1]}:${decide[2]}`);
      bodies.push(request.body);
      open = open.flatMap((entry) =>
        entry.id === decide[1]
          ? decide[2] === 'uebernehmen'
            ? [{ ...entry, accepted: true }]
            : []
          : [entry],
      );
      current = view([...captured, ...open]);
      return Response.json(current);
    }
    return undefined;
  };
});

afterEach(tearDownApp);

describe('PR-01 Danach (K3-e.3b)', () => {
  it('Kopf mit den tatsächlichen Zeiten, Als Nächstes und zusammengefasst mit Ziel-Abgleich nur für euch', async () => {
    renderAt(`/termine/${mid}`);
    expect(
      await screen.findByRole('heading', {
        name: '2 Ergänzungen aus dem Transkript prüfen, dann das Protokoll teilen',
      }),
    ).toBeTruthy();
    expect(screen.getByText(/10:02 bis 11:51/)).toBeTruthy();
    expect(screen.getByText('Als Nächstes · Protokoll an Rheintal Elektronik')).toBeTruthy();
    // 4 festgehalten (eine Entscheidung) und 2 Ergänzungen: 6 Punkte fürs Protokoll
    expect(
      screen.getByText(
        '6 Punkte: 1 Entscheidung, 3 Zusagen, 1 offene Frage, 1 Änderung an einer Zusage. Rheintal Elektronik trägt 2 Zusagen, ihr 1.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'teilweise: Prognose entschieden, Preis und Lieferzeit in Prüfung bis 12.12.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText('erreicht: Angebot Preisgleitklausel Kupfer, Basis 10/2026 bis 19.12.'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Der Abgleich mit euren Zielen ist nur für euch und geht nicht ins Protokoll.',
      ),
    ).toBeTruthy();
  });

  it('T3-11: Ergänzungen mit Zitat und Uhrzeit; Übernehmen und Verwerfen', async () => {
    renderAt(`/termine/${mid}`);
    const draft = await screen.findByText('Aus dem Transkript ergänzt · 2 · Entwurf von Reziproq');
    const block = draft.closest('section') as HTMLElement;
    expect(within(block).getByText('Die Zusage war bis 27.11.2026 offen.')).toBeTruthy();
    expect(within(block).getByText('8D-Bericht Charge 4711: erledigt')).toBeTruthy();
    expect(
      within(block).getByText(
        '„Den 8D-Bericht habt ihr seit Freitag im Portal.“ · Tom Weber, 10:14',
      ),
    ).toBeTruthy();
    expect(
      within(block).getByText('Offene Frage · zur Zusage Starrflex-Muster freigeben'),
    ).toBeTruthy();
    fireEvent.click(
      within(block).getByRole('button', { name: '„8D-Bericht Charge 4711: erledigt“ übernehmen' }),
    );
    await waitFor(() => expect(decided).toEqual([`${uuid(25)}:uebernehmen`]));
    expect(await screen.findByText('Übernommen.')).toBeTruthy();
    // Die Änderung steht jetzt bei Entscheidungen und Fragen
    const decisions = screen.getByRole('region', { name: 'Entscheidungen und Fragen' });
    expect(within(decisions).getByText('8D-Bericht Charge 4711: erledigt')).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: '„Wer gibt die Muster bei euch frei?“ verwerfen' }),
    );
    await waitFor(() => expect(decided).toHaveLength(2));
    expect(await screen.findByText('Verworfen.')).toBeTruthy();
    expect(screen.queryByText('Aus dem Transkript ergänzt · 1 · Entwurf von Reziproq')).toBeNull();
  });

  it('Zusagen und Entscheidungen fürs Protokoll; rechts So geht es weiter und Bleibt bei euch', async () => {
    renderAt(`/termine/${mid}`);
    const commitments = await screen.findByRole('region', {
      name: 'Zusagen · 3 · gehen nach Bestätigung durch Rheintal Elektronik in die Akte',
    });
    expect(
      within(commitments).getByText(
        'Rheintal Elektronik · Tom Weber · ab Januar 2027 · festgehalten 10:12',
      ),
    ).toBeTruthy();
    expect(
      within(commitments).getByText(
        'eure Seite · verantwortlich offen · bis 18.12.2026 · festgehalten 11:47',
      ),
    ).toBeTruthy();
    const next = screen.getByRole('region', { name: 'So geht es weiter' });
    expect(within(next).getByText('Tom Weber, Lea Brandt per Link')).toBeTruthy();
    expect(within(next).getByText('2 Ergänzungen, dann teilen')).toBeTruthy();
    const protocol = screen.getByRole('region', {
      name: 'So sieht Rheintal Elektronik das Protokoll',
    });
    expect(within(protocol).getByText('6 Punkte')).toBeTruthy();
    const own = screen.getByRole('region', { name: 'Bleibt bei euch' });
    expect(within(own).getByText('1 private Notiz an festgehaltenen Punkten')).toBeTruthy();
    expect(within(own).getByText('Abgleich mit euren Zielen')).toBeTruthy();
    expect(within(own).getByText('Transkript, Rohtext privat bis 04.03.2027')).toBeTruthy();
    // Kein Knopf aus den Entwürfen von KI-17 mehr (E-K3-29)
    expect(screen.queryByRole('button', { name: 'Auswerten' })).toBeNull();
  });

  it('K3-f.3b (E-K3-34): eine ergänzte Zusage ohne Frist bekommt beim Übernehmen ihre Frist', async () => {
    open = [
      point(7, {
        text: 'Herkunft des Laminats aus zwei Werken klären',
        people: [{ name: 'Lea Brandt', side: 'supplier' }],
        origin: 'transcript',
        accepted: null,
        quote: 'Das Laminat kommt aus zwei Werken, das kläre ich.',
        quoteAt: '11:09',
        quoteBy: 'Lea Brandt',
      }),
    ];
    current = view([...captured, ...open]);
    renderAt(`/termine/${mid}`);
    const accept = await screen.findByRole('button', {
      name: '„Herkunft des Laminats aus zwei Werken klären“ übernehmen',
    });
    fireEvent.click(accept);
    expect(
      await screen.findByText('Bitte wähle eine Frist, sonst geht die Zusage nicht in die Mitte.'),
    ).toBeTruthy();
    expect(decided).toEqual([]);
    fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '2026-12-18' } });
    fireEvent.click(accept);
    await waitFor(() => expect(bodies).toEqual([{ dueOn: '2026-12-18' }]));
  });

  it('vor dem Ende sagt Danach, wann es beginnt', async () => {
    current = { ...view([]), after: false };
    renderAt(`/termine/${mid}?phase=danach`);
    expect(await screen.findByText('Danach beginnt, wenn der Termin beendet ist')).toBeTruthy();
  });
});

// PR-01 Teilen (K3-e.4b, T3-12, T3-13, E-K3-33 bis E-K3-36): Sind alle Ergänzungen entschieden,
// führt Als Nächstes zu „So teilen“; Teilen mit Token schließt den Termin ab, danach stehen die
// Links mit ihrem Stand rechts.
describe('PR-01 Protokoll teilen (K3-e.4b)', () => {
  const shareToken = '0190a0a0-0000-7000-8000-0000000006f1';
  const preview = (extra: Partial<ProtocolSharePreview> = {}): ProtocolSharePreview => ({
    token: shareToken,
    supplier: 'Rheintal Elektronik',
    items: current.points
      .filter((entry) => !entry.internal)
      .map((entry) => ({
        kind: entry.kind,
        text: entry.text,
        people: entry.people,
        side: entry.side,
        dueOn: entry.dueOn,
        dueFrom: entry.dueFrom,
        agendaPosition: entry.agendaPosition,
        agendaTitle: entry.agendaTitle,
        change: null,
        related: null,
        origin: entry.origin === 'human' ? 'festgehalten' : 'ergaenzt',
      })),
    recipients: [
      { name: 'Tom Weber', count: 1, result: null },
      { name: 'Lea Brandt', count: 1, result: null },
    ],
    withoutAddress: [],
    blocked: null,
    missingDue: [],
    changes: [{ title: '8D-Bericht Charge 4711', dueOn: null }],
    internal: 0,
    ...extra,
  });
  let shared: unknown[];
  let nextPreview: ProtocolSharePreview;

  beforeEach(() => {
    // Beide Ergänzungen entschieden: die Änderung übernommen, die Frage verworfen
    open = [];
    current = view([...captured, { ...supplements[0], accepted: true } as MeetingPoint]);
    shared = [];
    nextPreview = preview();
    const inner = api.handle;
    api.handle = (request) => {
      const base = `/api/suppliers/${rel}/termine/${mid}/danach/teilen`;
      if (request.url === base && request.method === 'GET') return Response.json(nextPreview);
      if (request.url === base && request.method === 'POST') {
        shared.push(request.body);
        current = {
          ...current,
          canDecide: false,
          protocol: {
            version: 1,
            sharedAt: '2026-12-04T11:20:00.000Z',
            sharedByName: 'Jan-Luka',
            heldFrom: current.heldFrom,
            heldUntil: current.heldUntil,
            items: nextPreview.items,
            participants: [],
          },
          links: [
            { name: 'Tom Weber', count: 1, result: 'confirmed' },
            { name: 'Lea Brandt', count: 1, result: null },
          ],
        };
        return Response.json(current);
      }
      return inner?.(request);
    };
  });

  it('T3-12: So teilen zeigt Inhalt, wer bestätigt und was gebucht wird; Teilen mit Token', async () => {
    renderAt(`/termine/${mid}`);
    expect(
      await screen.findByRole('heading', { name: 'Protokoll mit Rheintal Elektronik teilen' }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        '5 Punkte gehen ins Protokoll; Tom Weber und Lea Brandt bestätigen die Zusagen per Link.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'So teilen' }));
    const dialog = await screen.findByRole('dialog', { name: 'So teilen' });
    expect(within(dialog).getByText('Geht an Rheintal Elektronik · Protokoll')).toBeTruthy();
    expect(within(dialog).getByText('5 Punkte')).toBeTruthy();
    expect(
      within(dialog).getByText(
        '3 Zusagen, 1 Entscheidung, 0 Fragen, 1 Änderung · Ohne Zitate und Uhrzeiten aus dem Transkript, ohne interne Punkte und Notizen',
      ),
    ).toBeTruthy();
    const who = within(dialog).getByRole('region', { name: 'Wer bestätigt' });
    expect(within(who).getAllByText('1 Zusage per Link mit Mail')).toHaveLength(2);
    const booked = within(dialog).getByRole('region', { name: 'Mit dem Teilen gebucht' });
    expect(within(booked).getByText('8D-Bericht Charge 4711: erledigt')).toBeTruthy();
    expect(
      within(dialog).getByText(
        'Danach ist der Termin abgeschlossen; Festhalten, Ergänzungen und Notizen sind gesperrt.',
      ),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Teilen' }));
    await waitFor(() => expect(shared).toEqual([{ token: shareToken }]));
    expect(
      await screen.findByRole('heading', {
        name: 'Das Protokoll ist mit Rheintal Elektronik geteilt',
      }),
    ).toBeTruthy();
    expect(
      screen.getByText('Geteilt. Tom Weber und Lea Brandt bekommen je einen Link.'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Tom Weber und Lea Brandt bestätigen per Link; bestätigte Zusagen stehen mit Herkunft „Termin 04.12.“ in der Akte.',
      ),
    ).toBeTruthy();
    // Rechts: Links mit Stand als Text, So geht es weiter rückt nach
    const links = screen.getByRole('region', { name: 'Links zum Bestätigen' });
    expect(within(links).getByText('bestätigt')).toBeTruthy();
    expect(within(links).getByText('offen')).toBeTruthy();
    const next = screen.getByRole('region', { name: 'So geht es weiter' });
    expect(within(next).getByText('geteilt Fr, 04.12., 12:20')).toBeTruthy();
    expect(within(next).getByText('Tom Weber bestätigt, Lea Brandt offen')).toBeTruthy();
    const protocol = screen.getByRole('region', {
      name: 'So sieht Rheintal Elektronik das Protokoll',
    });
    expect(within(protocol).getByText('geteilt am Fr, 04.12., 12:20 von Jan-Luka')).toBeTruthy();
    // E-K3-36: keine Notizen mehr auswerten
    expect(screen.queryByRole('button', { name: 'Notizen auswerten' })).toBeNull();
  });

  it('E-K3-34: Fehlt einer Zusage die Frist, bleibt Teilen gesperrt', async () => {
    nextPreview = preview({
      token: null,
      blocked: 'frist_fehlt',
      missingDue: ['Starrflex-Muster freigeben'],
    });
    renderAt(`/termine/${mid}`);
    fireEvent.click(await screen.findByRole('button', { name: 'So teilen' }));
    const dialog = await screen.findByRole('dialog', { name: 'So teilen' });
    expect(
      within(dialog).getByText(
        'Diese Zusagen brauchen noch eine Frist: Starrflex-Muster freigeben. Ohne Frist geht keine Zusage in die Mitte.',
      ),
    ).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Teilen' }).hasAttribute('disabled')).toBe(
      true,
    );
  });
});
