// @vitest-environment jsdom
import {
  defaultAiSettings,
  defaultBriefLeadDays,
  type MeetingBrief,
  type MeetingDetail,
} from '@reziproq/shared';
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

// Tests zu docs/specs/KI-07.md in der Oberfläche (Termin-Briefing): Reiter Vorbereitung mit Lage,
// nächstem Schritt, Zielen „nur für euch“, Agenda mit Zeiten, Fragen in drei Gruppen, Risiken und
// offenen Punkten; Agenda übernehmen, Frage senden, Bearbeiten rechnet die Zeiten neu.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const uuid = (n: number) => `0190a0a0-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`;
const rel = uuid(1);
const mid = uuid(10);
const supplier = {
  relationshipId: rel,
  name: 'Rheintal Elektronik GmbH (Demo)',
  organizationName: 'Rheintal Elektronik GmbH (Demo)',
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
};
const meeting = (): MeetingDetail => ({
  meeting: {
    id: mid,
    type: 'jbp',
    title: 'JBP mit Rheintal',
    startsAt: '2099-12-04T09:00:00Z',
    durationMinutes: 120,
    location: 'Teams',
    status: 'planned',
    ownerSide: 'buyer',
    protocol: null,
    createdByName: 'Sara Ost',
  },
  participants: [],
  agenda: [],
  decisions: [],
  note: null,
  canEditMeeting: true,
  canContribute: true,
  live: { sections: [], frozenAt: null },
  canClose: true,
});
const source = {
  id: uuid(80),
  kind: 'own_data' as const,
  title: 'Liefertreue',
  objectType: 'scorecard_kpi',
  objectId: uuid(81),
  url: null,
  publishedAt: '2026-10-01',
  excerpt: null,
};
const draft = (id: number, data: unknown, status: 'draft' | 'accepted' = 'draft') => ({
  id: uuid(id),
  status,
  content: JSON.stringify(data),
  model: 'reziproq',
  createdAt: '2099-11-27T05:10:00Z',
  decidedAt: null,
  claims: [{ key: '1', text: 'Aussage', sources: [source], thinlySupported: false }] as [
    { key: string; text: string; sources: (typeof source)[]; thinlySupported: boolean },
  ],
  data,
});
const empty = { draft: null, accepted: null };
const agendaData = {
  items: [
    {
      key: 'a0',
      kind: 'welcome',
      start: '10:00',
      minutes: 10,
      title: 'Begrüßung und Ziele des Termins',
      subline: null,
      leads: ['Sara Ost'],
      goalKey: null,
    },
    {
      key: 'a1',
      kind: 'topic',
      start: '10:10',
      minutes: 95,
      title: 'Liefertreue: Stand und Maßnahmen',
      subline: 'Stand 82 %, Zielwert 95 %',
      leads: ['Sara Ost', 'Tom Weber'],
      goalKey: 'g1',
    },
    {
      key: 'close',
      kind: 'closing',
      start: '11:45',
      minutes: 15,
      title: 'Zusagen und nächste Schritte',
      subline: 'Wer macht was bis wann',
      leads: ['Sara Ost'],
      goalKey: null,
    },
  ],
  omitted: [
    { topic: 'Transparenz (Feedback-Lücke 0,9)', reason: 'Vorschlag: ein eigener Termin.' },
  ],
};
const full = (): MeetingBrief =>
  ({
    canDecide: true,
    leadDays: 7,
    durationMinutes: 120,
    parts: {
      situation: {
        draft: draft(60, { sentences: ['Rheintal hat 4,82 Mio. € Spend.', 'Liefertreue 82 %.'] }),
        accepted: null,
      },
      goals: {
        draft: draft(61, {
          goals: [
            {
              key: 'g1',
              title: '„Liefertreue“ wieder auf Kurs bringen',
              reachedWhen: 'Rheintal nennt die Ursachen und einen Termin.',
              ref: { objectType: 'scorecard_kpi', objectId: uuid(81), title: 'Liefertreue' },
            },
          ],
        }),
        accepted: null,
      },
      agenda: { draft: draft(62, agendaData), accepted: null },
      internalQuestions: {
        draft: draft(63, {
          questions: [
            {
              key: 'q1',
              text: 'Wer erledigt „Forecast teilen“ bis zum Termin?',
              occasion: 'Zusage eurer Seite, fällig 01.12.',
              addressee: { userId: 'u-jonas', name: 'Jonas Feld' },
              actionId: null,
              answer: null,
            },
          ],
        }),
        accepted: null,
      },
      supplierQuestions: {
        draft: draft(64, {
          questions: [
            {
              key: 's1',
              text: 'Was sind die Ursachen bei Liefertreue?',
              goalKey: 'g1',
              about: null,
            },
          ],
        }),
        accepted: null,
      },
      expectedQuestions: {
        draft: draft(65, {
          questions: [
            {
              key: 'e1',
              text: 'Wie steht ihr zu unserem Thema „Planbarkeit“?',
              origin: 'Thema von Rheintal im Gemeinsamen Plan',
              answer: 'Wir prüfen es gemeinsam mit euch.',
            },
          ],
        }),
        accepted: null,
      },
      risks: {
        draft: draft(66, {
          risks: [{ key: 'r1', text: '„Liefertreue“ liegt bei 82 %, Ziel 95 %.' }],
        }),
        accepted: null,
      },
      openPoints: {
        draft: draft(67, {
          points: [
            {
              key: 'o1',
              title: 'Kapazitätsplan liefern',
              side: 'supplier',
              dueOn: '2099-11-01',
              overdue: true,
            },
          ],
        }),
        accepted: null,
      },
    },
    participants: [
      { name: 'Sara Ost', side: 'buyer' },
      { name: 'Tom Weber', side: 'supplier' },
    ],
    sourceCounts: [
      { kind: 'value', count: 3 },
      { kind: 'activities', count: 12 },
    ],
    freshness: {
      runId: uuid(70),
      preparedAt: '2099-11-27T05:10:00Z',
      unchanged: true,
      running: false,
    },
    agendaShared: false,
    agendaDue: '2099-11-27T11:00:00Z',
    // BE-01 (K3-c.1): Beiträge zu Punkt 2, ihr automatisch, Rheintal angefragt; Punkt 3 liegt vor
    contributions: [
      {
        id: 'a1-buyer',
        agendaPosition: 2,
        side: 'buyer',
        status: 'automatisch',
        title: 'Liefertreue aus der Scorecard',
        person: null,
        found: null,
        dueAt: null,
      },
      {
        id: 'a1-supplier',
        agendaPosition: 2,
        side: 'supplier',
        status: 'offen',
        title: 'Ursachen bei Liefertreue',
        person: 'Tom Weber',
        found: null,
        dueAt: null,
      },
      {
        id: 'close-supplier',
        agendaPosition: 3,
        side: 'supplier',
        status: 'liegt_vor',
        title: 'Kapazitätsmeldung Q4',
        person: null,
        found: { title: 'Kapazitätsmeldung Q4 von Rheintal', date: '2099-11-18' },
        dueAt: null,
      },
    ],
    mirror: { buyer: { done: 0, total: 0 }, supplier: { done: 1, total: 2 } },
  }) as unknown as MeetingBrief;

let brief: MeetingBrief;
let sent: { url: string; method: string; body: unknown }[];

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.permissions = actionsFor.admin;
  // TE-01 (K3-a.2): Kopf der Seite /termine/<id>
  api.meetingObjects[mid] = meetingObject(mid, rel, {
    title: 'JBP mit Rheintal',
    phase: 'vorbereiten',
  });
  brief = full();
  sent = [];
  api.handle = (request) => {
    if (request.url === `/api/suppliers/${rel}`) return Response.json(supplier);
    if (request.url.startsWith(`/api/suppliers/${rel}/overview`)) {
      return Response.json({
        head: { segment: null, sro: null, nextMeeting: null },
        metrics: [],
        cycle: null,
        canStartCycle: false,
        canSetJbpDate: false,
      });
    }
    if (request.url.startsWith(`/api/suppliers/${rel}/termine/${mid}/zusammenfassung`)) {
      return Response.json({ canDraft: true, draft: null, accepted: null });
    }
    // PR-01 (K3-e.1): Im Termin festhalten; der Termin hat noch nicht begonnen
    if (request.url === `/api/suppliers/${rel}/termine/${mid}/punkte`) {
      return Response.json({
        meetingId: mid,
        title: 'JBP mit Rheintal',
        startsAt: '2099-12-04T09:00:00.000Z',
        durationMinutes: 120,
        now: '2099-11-23T06:45:00.000Z',
        agenda: [],
        currentAgendaItemId: null,
        people: [],
        openCommitments: [],
        points: [],
        counts: { zusage: 0, entscheidung: 0, frage: 0, aenderung: 0 },
        transcript: false,
        canCapture: false,
        started: false,
      });
    }
    const briefPath = `/api/suppliers/${rel}/termine/${mid}/briefing`;
    // BE-01 (K3-c.2): Dialog „Agenda freigeben“ und die Freigabe mit Token
    if (request.url === `${briefPath}/freigabe`) {
      if (request.method === 'GET') {
        return Response.json({
          token: '00000000-0000-7000-8000-0000000000aa',
          supplier: 'Rheintal Elektronik GmbH (Demo)',
          agenda: [
            { position: 1, start: '10:00', minutes: 10, title: 'Begrüßung', leads: ['Sara Ost'] },
            {
              position: 2,
              start: '10:10',
              minutes: 95,
              title: 'Liefertreue: Stand und Maßnahmen',
              leads: ['Sara Ost', 'Tom Weber'],
            },
          ],
          requests: [
            {
              key: '2-supplier',
              side: 'supplier',
              title: 'Ursachen bei Liefertreue',
              person: 'Tom Weber',
              question: 'Was sind die Ursachen?',
              dueAt: '2099-11-27T11:00:00Z',
              reachable: true,
            },
            {
              key: '2-buyer',
              side: 'buyer',
              title: 'Eure Linie',
              person: 'Jonas Feld',
              question: null,
              dueAt: '2099-11-27T11:00:00Z',
              reachable: true,
            },
          ],
        });
      }
      sent.push({ url: '/freigabe', method: request.method, body: request.body });
      brief = { ...brief, agendaShared: true } as MeetingBrief;
      return Response.json(brief);
    }
    if (request.url.startsWith(briefPath)) {
      if (request.method !== 'GET') {
        sent.push({
          url: request.url.slice(briefPath.length),
          method: request.method,
          body: request.body,
        });
        if (request.url.endsWith(`${uuid(62)}/uebernehmen`)) {
          // K3-b.1 (E-K3-12, E-K3-13): Übernehmen schreibt die Agenda intern in den Termin
          brief = {
            ...brief,
            agendaShared: false,
            parts: {
              ...brief.parts,
              agenda: { draft: null, accepted: draft(62, agendaData, 'accepted') },
            },
            agenda: agendaData.items.map((item, index) => ({
              id: uuid(90 + index),
              position: index + 1,
              start: item.start,
              minutes: item.minutes,
              title: item.title,
              detail: item.subline,
              leads: item.leads.map((name) => ({
                name,
                side: name === 'Tom Weber' ? 'supplier' : 'buyer',
              })),
              goal: item.goalKey ? 1 : null,
              shared: false,
            })),
          } as unknown as MeetingBrief;
        }
      }
      return Response.json(brief);
    }
    if (request.url === '/api/ki/agenten') {
      return Response.json({
        agents: [{ id: uuid(90), key: 'meeting_brief', enabled: true, version: 2, runCount: 1 }],
        recentRuns: [],
        canManage: false,
      });
    }
    if (request.url === `/api/suppliers/${rel}/termine/${mid}`) return Response.json(meeting());
    return undefined;
  };
});

afterEach(tearDownApp);

const page = `/termine/${mid}`;

describe('KI-07 Termin-Briefing', () => {
  it('T3-I02, T3-I03, T3-I04, T3-I05, T3-I06, T3-I08: TE-01 Vorbereiten (K3-b.2, Vorlage Termin-Briefing): Als Nächstes, Das Wichtigste, Ziele privat, Agenda mit Zeiten und die rechte Spalte', async () => {
    renderAt(page);
    // Als Nächstes: Agenda prüfen und senden, bis zur Frist der Beiträge (E-K3-13)
    expect(
      await screen.findByRole('heading', {
        name: 'Agenda prüfen und an Rheintal Elektronik GmbH (Demo) senden',
      }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /^Als Nächstes · Agenda an Rheintal Elektronik GmbH \(Demo\) bis .* 27\.11\.$/,
      ),
    ).toBeTruthy();
    // Das Wichtigste: Aussage aus Zielen und Werten, Lage mit Quelle, Risiko als Zeile (T3-I02, T3-I05)
    const important = screen.getByRole('region', { name: 'Das Wichtigste' });
    expect(within(important).getByText('Briefing von Reziproq · 27.11., 06:10')).toBeTruthy();
    expect(within(important).getByText('Ein Ziel, keins davon mit Wert.')).toBeTruthy();
    expect(
      within(important).getByText('Rheintal hat 4,82 Mio. € Spend. Liefertreue 82 %.'),
    ).toBeTruthy();
    expect(within(important).getByText('Risiko')).toBeTruthy();
    expect(within(important).getByText('Liefertreue')).toBeTruthy();
    // Ziele: privat, mit „Erreicht, wenn“ und Wert (T3-I02)
    const goals = screen.getByRole('region', { name: 'Ziele für das Gespräch' });
    expect(within(goals).getByText('privat')).toBeTruthy();
    expect(within(goals).getByText('Ziel 1 · „Liefertreue“ wieder auf Kurs bringen')).toBeTruthy();
    expect(
      within(goals).getByText('Erreicht, wenn Rheintal nennt die Ursachen und einen Termin.'),
    ).toBeTruthy();
    expect(within(goals).getByText('kein Wert')).toBeTruthy();
    // Agenda: Zeit, Punkt mit Dauer, wer führt und Ziel; Fußnote „Nicht aufgenommen“ (T3-I03)
    const agenda = screen.getByRole('region', {
      name: 'Agenda · Entwurf, wird nach Freigabe geteilt',
    });
    expect(within(agenda).getByText('10:10')).toBeTruthy();
    expect(within(agenda).getByText('Liefertreue: Stand und Maßnahmen · 95 Min.')).toBeTruthy();
    expect(
      within(agenda).getByText(
        'führen Sara Ost und Tom Weber · Ziel 1 · Stand 82 %, Zielwert 95 %',
      ),
    ).toBeTruthy();
    expect(screen.getByText('120 von 120 Minuten verplant.')).toBeTruthy();
    expect(screen.getByText(/Transparenz \(Feedback-Lücke 0,9\)/)).toBeTruthy();
    // Rechts: intern klären, was Rheintal fragen wird, offen bis zum Termin (T3-I04 bis T3-I06)
    const internal = screen.getByRole('region', { name: 'Vorher intern klären' });
    expect(
      within(internal).getByText('Wer erledigt „Forecast teilen“ bis zum Termin?'),
    ).toBeTruthy();
    expect(within(internal).getByRole('button', { name: 'An Jonas Feld senden' })).toBeTruthy();
    const expected = screen.getByRole('region', {
      name: 'Was Rheintal Elektronik GmbH (Demo) fragen wird',
    });
    expect(
      within(expected).getByText('Antwortvorschlag: Wir prüfen es gemeinsam mit euch.'),
    ).toBeTruthy();
    const open = screen.getByRole('region', { name: 'Offen bis zum Termin' });
    expect(within(open).getByText('überfällig')).toBeTruthy();
    const people = screen.getByRole('region', { name: 'Teilnehmende' });
    expect(within(people).getByText('Tom Weber')).toBeTruthy();
    const sources = screen.getByRole('region', {
      name: 'Woraus das Briefing entsteht · 2 Quellen',
    });
    expect(within(sources).getByText('seit 27.11., 06:10 unverändert')).toBeTruthy();
    // Neu vorbereiten gibt es erst, wenn sich Eingaben geändert haben
    expect(within(sources).queryByRole('button', { name: 'Neu vorbereiten' })).toBeNull();
    // BE-01 (K3-c.1): Spiegel der Beiträge, Fehlt mit Person, Chips je Seite, Fundstelle mit Datum
    expect(
      within(important).getByRole('img', {
        name: 'Beiträge: ihr 0 von 0, Rheintal Elektronik GmbH (Demo) 1 von 2',
      }),
    ).toBeTruthy();
    expect(
      within(important).getByText(
        'Ursachen bei Liefertreue (Tom Weber) · Reziproq fragt mit der Agenda an',
      ),
    ).toBeTruthy();
    expect(within(agenda).getByText('automatisch')).toBeTruthy();
    expect(within(agenda).getByText('offen · Tom Weber')).toBeTruthy();
    expect(within(agenda).getByText('liegt vor')).toBeTruthy();
    expect(
      within(agenda).getByText(
        /Beitrag von Rheintal Elektronik GmbH \(Demo\): Kapazitätsmeldung Q4 von Rheintal vom 18\.11\./,
      ),
    ).toBeTruthy();
    expect(screen.getByText('Je Punkt höchstens ein Beitrag pro Seite.')).toBeTruthy();
    // Fragen an Rheintal stehen nach der Freigabe am Agendapunkt (T3-I04), nicht hier
    expect(screen.queryByText('Was sind die Ursachen bei Liefertreue?')).toBeNull();
  });

  it('Agenda übernehmen hält sie intern (E-K3-13); Senden macht eine Frage zur Aufgabe', async () => {
    renderAt(page);
    await screen.findByRole('heading', {
      name: 'Agenda prüfen und an Rheintal Elektronik GmbH (Demo) senden',
    });
    // Übernehmen steht am Entwurf der Agenda; die Tinte-Karte gibt frei (K3-c.2)
    fireEvent.click(screen.getByRole('button', { name: 'Agenda übernehmen' }));
    await waitFor(() => expect(sent[0]?.url).toBe(`/${uuid(62)}/uebernehmen`));
    expect(
      await screen.findByText(
        'Übernommen. Die Agenda steht im Termin und bleibt intern, bis ihr sie freigebt.',
      ),
    ).toBeTruthy();
    // Danach: die Agenda aus dem Termin, weiter intern
    expect(
      await screen.findByRole('heading', {
        name: 'Agenda an Rheintal Elektronik GmbH (Demo) senden',
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('region', { name: 'Agenda · übernommen, wird nach Freigabe geteilt' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'An Jonas Feld senden' }));
    await waitFor(() => expect(sent[1]?.url).toBe('/fragen/q1/senden'));
  });

  it('BE-01 (K3-c.2, E-K3-2): „Agenda freigeben“ zeigt Agenda und Anfragen; eine abgewählte geht nicht raus', async () => {
    renderAt(page);
    const next = (
      await screen.findByRole('heading', {
        name: 'Agenda prüfen und an Rheintal Elektronik GmbH (Demo) senden',
      })
    ).closest('[data-slot="next-card"]') as HTMLElement;
    fireEvent.click(within(next).getByRole('button', { name: 'Agenda freigeben' }));
    const dialog = await screen.findByRole('dialog', { name: 'Agenda freigeben' });
    expect(within(dialog).getByText('Liefertreue: Stand und Maßnahmen · 95 Min.')).toBeTruthy();
    const tom = within(dialog).getByRole('checkbox', {
      name: /Ursachen bei Liefertreue · an Tom Weber/,
    });
    const jonas = within(dialog).getByRole('checkbox', { name: /Eure Linie · an Jonas Feld/ });
    expect(tom.getAttribute('data-state')).toBe('checked');
    fireEvent.click(jonas);
    expect(jonas.getAttribute('data-state')).toBe('unchecked');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Freigeben' }));
    await waitFor(() =>
      expect(sent[0]).toEqual({
        url: '/freigabe',
        method: 'POST',
        body: { token: '00000000-0000-7000-8000-0000000000aa', skip: ['2-buyer'] },
      }),
    );
    expect(
      await screen.findByText('Freigegeben. Die Agenda ist geteilt, 1 Anfrage ist gesendet.'),
    ).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Agenda freigeben' })).toBeNull();
  });

  it('T3-I10: K3-d.1 (KI-18 schlank): Unterlagen hochladen, Reziproq ordnet zu, umhängen über die Auswahl', async () => {
    const path = `/api/suppliers/${rel}/termine/${mid}/unterlagen`;
    const agenda = [
      { id: uuid(80), position: 2, title: 'Liefertreue und Qualität' },
      { id: uuid(81), position: 6, title: 'Kapazität 2028 und zweite SMT-Linie' },
    ];
    const plan = {
      id: uuid(82),
      title: 'Kapazitätsplan 2028',
      fileName: 'Rheintal_Kapazitaet_2028.pptx',
      kind: 'pptx' as const,
      pages: 6,
      shownPages: 5,
      status: 'ready' as const,
      uploadedByName: 'Jan-Luka',
      uploadedBySide: 'buyer' as const,
      uploadedAt: '2026-11-25T08:00:00.000Z',
      shared: false,
      agendaItemId: uuid(81),
      agendaPosition: 6,
      agendaTitle: 'Kapazität 2028 und zweite SMT-Linie',
      assignedBy: 'reziproq' as const,
      fontPages: [3],
    };
    let documents = { canUpload: true, documents: [] as (typeof plan)[], agenda };
    const calls: string[] = [];
    const handle = api.handle;
    api.handle = (request) => {
      if (request.url === path && request.method === 'GET') return Response.json(documents);
      if (request.url === path && request.method === 'POST') {
        calls.push('upload');
        documents = { ...documents, documents: [plan] };
        return Response.json(documents);
      }
      if (request.url === `${path}/${plan.id}` && request.method === 'PUT') {
        calls.push(JSON.stringify(request.body));
        documents = {
          ...documents,
          documents: [
            {
              ...plan,
              agendaItemId: uuid(80),
              agendaPosition: 2,
              agendaTitle: 'Liefertreue und Qualität',
              assignedBy: 'human' as unknown as 'reziproq',
            },
          ],
        };
        return Response.json(documents);
      }
      return handle?.(request);
    };
    renderAt(page);
    expect(await screen.findByText('Noch keine Unterlagen')).toBeTruthy();
    const group = screen.getByRole('region', { name: 'Unterlagen' });
    const input = group.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.accept).toContain('.pptx');
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'Rheintal_Kapazitaet_2028.pptx')] },
    });
    expect(await within(group).findByText('Kapazitätsplan 2028')).toBeTruthy();
    expect(
      within(group).getByText(
        'PowerPoint · 5 von 6 Folien · Punkt 6 · zugeordnet von Reziproq · Folie 3: Schrift ersetzt, prüfen',
      ),
    ).toBeTruthy();
    // Privat mit Schloss: nur Hollmann sieht die Datei
    expect(within(group).getByText('privat')).toBeTruthy();
    fireEvent.change(within(group).getByLabelText('Punkt für Kapazitätsplan 2028'), {
      target: { value: uuid(80) },
    });
    expect(
      await within(group).findByText(
        'PowerPoint · 5 von 6 Folien · Punkt 2 · Folie 3: Schrift ersetzt, prüfen',
      ),
    ).toBeTruthy();
    expect(calls).toEqual(['upload', JSON.stringify({ agendaItemId: uuid(80) })]);
  });

  it('Bearbeiten rechnet die Zeiten neu und speichert nur, wenn die Summe stimmt', async () => {
    renderAt(page);
    fireEvent.click(await screen.findByRole('button', { name: 'Bearbeiten' }));
    fireEvent.change(screen.getByLabelText('Dauer von Punkt 2 in Minuten'), {
      target: { value: '90' },
    });
    expect(screen.getByText(/115 von 120 Minuten verplant/)).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Agenda speichern' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Dauer von Punkt 1 in Minuten'), {
      target: { value: '15' },
    });
    expect(screen.getByText('11:45')).toBeTruthy();
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(sent[0]).toMatchObject({ url: '/agenda', method: 'PUT' }));
    const body = sent[0]?.body as { items: { key: string; minutes: number }[] };
    expect(body.items.map((item) => item.minutes)).toEqual([15, 90, 15]);
  });

  it('ohne Briefing nennt Vorbereiten den Vorlauf; Im Termin zeigt die Agenda', async () => {
    brief = {
      ...full(),
      parts: Object.fromEntries(
        Object.keys(full().parts).map((key) => [key, empty]),
      ) as MeetingBrief['parts'],
      freshness: { runId: null, preparedAt: null, unchanged: false, running: false },
    };
    renderAt(page);
    // TE-01 (K3-a.2): vor dem Termin steht die Seite in Vorbereiten, auch ohne Briefing
    expect(
      await screen.findByText('Reziproq bereitet diesen Termin 7 Tage vorher vor.'),
    ).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Jetzt vorbereiten' })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Im Termin' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Agenda' })).toBeTruthy();
  });

  it('Admins stellen in den Einstellungen KI den Vorlauf je Termintyp ein', async () => {
    let saved: unknown = null;
    const handle = api.handle;
    api.handle = (request) => {
      if (request.url === '/api/einstellungen/termin-briefing') {
        if (request.method === 'PUT') {
          saved = request.body;
          return Response.json(request.body);
        }
        return Response.json({ leadDays: defaultBriefLeadDays });
      }
      if (request.url === '/api/einstellungen/ki')
        return Response.json({ settings: defaultAiSettings, euOnly: true, canEdit: true });
      if (request.url === '/api/ki/kontingent')
        return Response.json({
          month: '2099-11',
          budgetMonthCents: 15_000,
          usedCents: 0,
          calls: 0,
          byFeature: [],
        });
      return handle?.(request);
    };
    renderAt('/einstellungen/ki');
    const field = (await screen.findByLabelText('Verhandlung: Tage vorher')) as HTMLInputElement;
    expect(field.value).toBe('3');
    expect((screen.getByLabelText('Anderer Termin: Tage vorher') as HTMLInputElement).value).toBe(
      '',
    );
    fireEvent.change(field, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Vorlauf speichern' }));
    await waitFor(() =>
      expect(saved).toMatchObject({ leadDays: { negotiation: 5, escalation: 0, other: null } }),
    );
  });
});
