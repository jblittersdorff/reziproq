// @vitest-environment jsdom
import type { SegmentMappe } from '@reziproq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, renderAt, setUpApp, signedIn, tearDownApp } from '@/testing/app-harness';

// BZ-01 (K2-e.3b, Vorlage K2-Segment-Mappe, T2-11, T2-I18): Kessler mit Qualität 2, 4 und 5.
// Empfehlung 3 (E-K2-20), Folge je Option, Festlegen mit Begründung und Token, danach entschieden.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const id = '0190a0a0-0000-7000-8000-000000000303';
const token = '0190a0a0-0000-7000-8000-00000000aaaa';
let mappe: SegmentMappe;
let status: number;
let sent: { url: string; body: unknown }[];

const openMappe = (): SegmentMappe => ({
  relationship: {
    id,
    name: 'Kessler Präzision',
    groups: ['Drehteile'],
    spend: { amountCents: 160_000_000, currency: 'EUR' },
  },
  round: {
    id: '0190a0a0-0000-7000-8000-000000001400',
    name: 'Bewertungsrunde 2027',
    dueDate: '2026-12-19',
  },
  state: 'open',
  threshold: 2,
  submitted: 3,
  total: 3,
  lastSubmittedOn: '2026-11-19',
  criteria: [
    { key: 'versorgungsrisiko', label: 'Versorgungsrisiko', mean: 4, min: 4, max: 4, span: 0 },
    { key: 'qualitaet', label: 'Qualität', mean: 3.7, min: 2, max: 5, span: 3 },
  ],
  disputed: {
    key: 'qualitaet',
    label: 'Qualität',
    ratings: [
      {
        rater: 'Ida Roth',
        function: 'quality',
        value: 2,
        rationale: 'Reklamationen 2026 doppelt so hoch wie das Ziel, zwei 8D-Berichte überfällig.',
      },
      { rater: 'Sara Ost', function: 'purchasing', value: 4, rationale: null },
      {
        rater: 'Tom Berg',
        function: 'engineering',
        value: 5,
        rationale: 'Bei Neuteilen kaum Ausfälle, sehr gute Muster.',
      },
    ],
  },
  current: { segment: 'Entwickeln', impactLevel: 2 },
  recommendation: {
    value: 3,
    sentence: 'Abgerundet aus dem Mittel 3,7. Mit 3 bleibt Kessler Präzision in „Entwickeln“.',
    facts: [],
  },
  options: [
    {
      value: 3,
      segment: 'Entwickeln',
      description: 'Den Lieferanten gezielt entwickeln.',
      rulesKept: true,
      changesSegment: false,
      recommended: true,
    },
    {
      value: 4,
      segment: 'Strategisch',
      description: 'Gemeinsam planen und entwickeln.',
      rulesKept: true,
      changesSegment: true,
      recommended: false,
    },
  ],
  outcomes: [1, 2, 3, 4, 5].map((value) => ({
    value,
    segment: value >= 4 ? 'Strategisch' : 'Entwickeln',
    rulesKept: true,
  })),
  decision: null,
  proposal: null,
  settle: null,
  // K2-e.5b: alle Bewertungen je Kriterium und der Verlauf der Entscheidungen
  criteriaRatings: [
    {
      key: 'versorgungsrisiko',
      label: 'Versorgungsrisiko',
      ratings: [
        { rater: 'Ida Roth', function: 'quality', value: 4, rationale: null },
        {
          rater: 'Sara Ost',
          function: 'purchasing',
          value: 4,
          rationale: 'Einziger Lieferant der Wellen.',
        },
        { rater: 'Tom Berg', function: 'engineering', value: 4, rationale: null },
      ],
    },
  ],
  history: [
    {
      version: 1,
      decidedAt: '2026-03-20T11:00:00.000Z',
      by: 'Sara Ost',
      segment: 'Entwickeln',
      reason: 'Bewertungsrunde 2026',
      origin: 'round',
    },
  ],
  canDecide: true,
});

/** K2-e.4b (E-K2-23): Vorschlag für Alpen Kunststofftechnik, Qualität 5 statt 3 aus Zusagen */
const proposalMappe = (): SegmentMappe => ({
  ...openMappe(),
  relationship: {
    id,
    name: 'Alpen Kunststofftechnik',
    groups: ['Kunststoff'],
    spend: { amountCents: 130_000_000, currency: 'EUR' },
  },
  round: {
    id: '0190a0a0-0000-7000-8000-000000001420',
    name: 'Bewertungsrunde 2026',
    dueDate: '2026-03-13',
  },
  state: 'proposal',
  disputed: null,
  current: { segment: 'Entwickeln', impactLevel: 2 },
  recommendation: null,
  options: [],
  outcomes: [],
  decision: {
    value: null,
    segment: 'Entwickeln',
    by: 'Sara Ost',
    at: '2026-03-20T11:00:00.000Z',
    reason: 'Bewertungsrunde 2026',
  },
  proposal: {
    draftId: '0190a0a0-0000-7000-8000-000000001500',
    createdOn: '2026-10-01',
    from: 'Entwickeln',
    to: 'Strategisch',
    toDescription: 'Gemeinsam planen und entwickeln.',
    rulesKept: true,
    criteria: [
      { key: 'versorgungsrisiko', label: 'Versorgungsrisiko', from: 4, to: 4, basis: 'decision' },
      { key: 'wertbeitrag', label: 'Wertbeitrag', from: 2, to: 2, basis: 'decision' },
      { key: 'qualitaet', label: 'Qualität', from: 3, to: 5, basis: 'commitments' },
      { key: 'innovation', label: 'Innovation', from: 2, to: 2, basis: 'decision' },
    ],
    commitments: { kept: 11, due: 12 },
    spendChange: null,
  },
  canDecide: true,
});

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  mappe = openMappe();
  status = 200;
  sent = [];
  api.handle = (request) => {
    if (!request.url.startsWith(`/api/mappe/segment/${id}`)) return undefined;
    if (request.method === 'GET') {
      return status === 200
        ? Response.json(mappe)
        : Response.json({ statusCode: status, code: 'keine_berechtigung' }, { status });
    }
    sent.push({ url: request.url, body: request.body });
    if (request.url.endsWith('/freigabe-token')) return Response.json({ decide: token });
    if (request.url.endsWith('/festlegen')) {
      const body = request.body as { reason: string };
      mappe = {
        ...mappe,
        state: 'decided',
        canDecide: false,
        settle: null,
        decision: {
          value: null,
          segment: 'Absichern',
          by: 'Sara Ost',
          at: '2026-11-23T08:30:00.000Z',
          reason: body.reason,
        },
      };
      return Response.json(mappe);
    }
    if (request.url.endsWith('/vorschlag')) {
      const body = request.body as { decision: string; reason: string };
      const accepted = body.decision === 'uebernehmen';
      mappe = {
        ...mappe,
        state: 'decided',
        canDecide: false,
        proposal: null,
        decision: {
          value: null,
          segment: accepted ? 'Strategisch' : 'Entwickeln',
          by: 'Jan-Luka von Blittersdorff',
          at: '2026-11-23T08:30:00.000Z',
          reason: accepted ? body.reason : 'Bewertungsrunde 2026',
        },
      };
      return Response.json(mappe);
    }
    if (request.url.endsWith('/entscheiden')) {
      const body = request.body as { value: number; reason: string };
      // Wie die API: danach liefert auch das Lesen den entschiedenen Stand
      mappe = {
        ...mappe,
        state: 'decided',
        canDecide: false,
        recommendation: null,
        options: [],
        outcomes: [],
        decision: {
          value: body.value,
          segment: body.value >= 4 ? 'Strategisch' : 'Entwickeln',
          by: 'Jan-Luka von Blittersdorff',
          at: '2026-11-23T08:30:00.000Z',
          reason: body.reason,
        },
      };
      return Response.json(mappe);
    }
    return undefined;
  };
});
afterEach(tearDownApp);

describe('BZ-01 Segment-Mappe (K2-e.3b)', () => {
  it('T2-I18: Empfehlung, Zusammengefasst, Mittel je Kriterium, Optionen und Begründungen der Bewertenden', async () => {
    renderAt(`/mappe/segment/${id}`);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Kessler Präzision: Qualität festlegen',
      }),
    ).toBeTruthy();
    expect(
      screen.getByText('Bewertungsrunde 2027 · Drehteile · 1,6 Mio. € · Frist Sa 19.12.'),
    ).toBeTruthy();
    const card = document.querySelector('[data-slot="next-card"]') as HTMLElement;
    expect(within(card).getByText('Als Nächstes · Empfehlung von Reziproq')).toBeTruthy();
    expect(within(card).getByRole('heading', { name: 'Qualität mit 3 festlegen' })).toBeTruthy();
    expect(
      within(card).getByText(
        'Abgerundet aus dem Mittel 3,7. Mit 3 bleibt Kessler Präzision in „Entwickeln“.',
      ),
    ).toBeTruthy();
    expect(within(card).getByRole('link', { name: '3 festlegen' }).getAttribute('href')).toBe(
      '#festlegen',
    );
    expect(within(card).getByRole('button', { name: 'Anders entscheiden' })).toBeTruthy();
    expect(
      screen.getByText('Nur bei Qualität liegen die Bewertungen weit auseinander: 2, 4 und 5.'),
    ).toBeTruthy();
    expect(screen.getByText('Qualität: Ida Roth 2, Sara Ost 4, Tom Berg 5')).toBeTruthy();
    expect(screen.getByText('mit 3: Entwickeln · mit 4: Strategisch')).toBeTruthy();
    expect(screen.getByText('3,7 · Spanne 3')).toBeTruthy();
    expect(screen.getByText('4,0 · einig')).toBeTruthy();
    expect(screen.getByText('A · Qualität 3, bleibt „Entwickeln“')).toBeTruthy();
    expect(screen.getByText('B · Qualität 4, wird „Strategisch“')).toBeTruthy();
    expect(screen.getByText('Empfohlen')).toBeTruthy();
    expect(screen.getByText('Ida Roth, Qualität · 2')).toBeTruthy();
    expect(screen.getByText('Sara Ost, Einkauf · 4')).toBeTruthy();
    expect(screen.getByText('ohne Begründung')).toBeTruthy();
    expect(screen.getByText('Drei Bewertungen da')).toBeTruthy();
    expect(
      screen.getByText(
        'Kessler Präzision sieht weder Bewertungen noch Segment, nur die Spielregeln, die daraus folgen.',
      ),
    ).toBeTruthy();
  });

  it('T2-11: Festlegen mit Begründung holt erst ein Token, dann ist entschieden', async () => {
    renderAt(`/mappe/segment/${id}`);
    const form = (await screen.findByRole('region', { name: 'Festlegen' })) as HTMLElement;
    fireEvent.click(
      within(within(form).getByRole('group', { name: 'Qualität, Wert 1 bis 5' })).getByRole(
        'radio',
        { name: '4' },
      ),
    );
    expect(
      within(form).getByText(
        'Mit 4 wird Kessler Präzision „Strategisch“; die Spielregeln bleiben.',
      ),
    ).toBeTruthy();
    const submit = within(form).getByRole('button', { name: 'Qualität 4 festlegen' });
    expect(submit.hasAttribute('disabled')).toBe(true);
    expect(within(form).getByText('Ohne Begründung lässt sich nichts festlegen.')).toBeTruthy();
    fireEvent.change(within(form).getByLabelText('Begründung'), {
      target: { value: 'Technisch führend, die Reklamationen gehen wir im JBP an.' },
    });
    fireEvent.click(submit);
    expect(await screen.findByText('Qualität 4 festgelegt: Strategisch')).toBeTruthy();
    expect(sent.map((entry) => entry.url.split('/').at(-1))).toEqual([
      'freigabe-token',
      'entscheiden',
    ]);
    expect(sent[1]?.body).toEqual({
      value: 4,
      reason: 'Technisch führend, die Reklamationen gehen wir im JBP an.',
      token,
    });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Festlegen' })).toBeNull());
  });

  it('ohne Recht: ein eigener Zustand statt der Mappe', async () => {
    status = 403;
    renderAt(`/mappe/segment/${id}`);
    expect(
      await screen.findByText(
        'Die Segment-Mappe sehen die verantwortliche Person (SRO) und Admins.',
      ),
    ).toBeTruthy();
  });
  it('K2-e.4b: Vorschlag „Strategisch“ mit Grund in Zahlen; Festlegen holt ein Token (E-K2-24)', async () => {
    mappe = proposalMappe();
    renderAt(`/mappe/segment/${id}`);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Alpen Kunststofftechnik: Segment „Strategisch“ prüfen',
      }),
    ).toBeTruthy();
    const card = document.querySelector('[data-slot="next-card"]') as HTMLElement;
    expect(within(card).getByText('Als Nächstes · Vorschlag von Reziproq')).toBeTruthy();
    expect(within(card).getByRole('heading', { name: '„Strategisch“ festlegen' })).toBeTruthy();
    expect(
      within(card).getByText(
        'Qualität 5 statt 3: 11 von 12 Zusagen in 12 Monaten gehalten. Damit wird Alpen Kunststofftechnik „Strategisch“; die Spielregeln bleiben.',
      ),
    ).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Bleibt „Entwickeln“' })).toBeTruthy();
    expect(screen.getByText('3 → 5 · aus Zusagen')).toBeTruthy();
    expect(screen.getByText('4 · wie entschieden')).toBeTruthy();
    expect(
      screen.getByText('„Entwickeln“ wird „Strategisch“: Gemeinsam planen und entwickeln.'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        '11 von 12 gehalten, fällig in den letzten 12 Monaten, beidseitig bestätigt',
      ),
    ).toBeTruthy();
    const form = screen.getByRole('region', { name: 'Festlegen' });
    const submit = within(form).getByRole('button', { name: '„Strategisch“ festlegen' });
    expect(submit.hasAttribute('disabled')).toBe(true);
    fireEvent.change(within(form).getByLabelText('Begründung'), {
      target: { value: 'Alpen hält seine Zusagen; wir planen die Baureihe gemeinsam.' },
    });
    fireEvent.click(submit);
    expect(await screen.findByText('Festgelegt: Strategisch')).toBeTruthy();
    expect(sent.map((entry) => entry.url.split('/').at(-1))).toEqual([
      'freigabe-token',
      'vorschlag',
    ]);
    expect(sent[1]?.body).toEqual({
      decision: 'uebernehmen',
      reason: 'Alpen hält seine Zusagen; wir planen die Baureihe gemeinsam.',
      token,
    });
  });

  it('K2-e.4b: „Bleibt Entwickeln“ verwirft den Vorschlag mit Begründung, ohne Token', async () => {
    mappe = proposalMappe();
    renderAt(`/mappe/segment/${id}`);
    const form = (await screen.findByRole('region', { name: 'Festlegen' })) as HTMLElement;
    fireEvent.click(
      within(within(form).getByRole('group', { name: 'Segment' })).getByRole('radio', {
        name: 'Bleibt Entwickeln',
      }),
    );
    expect(
      within(form).getByText(
        'Alpen Kunststofftechnik bleibt „Entwickeln“. Reziproq schlägt erst nach der nächsten Entscheidung wieder etwas vor.',
      ),
    ).toBeTruthy();
    fireEvent.change(within(form).getByLabelText('Begründung'), {
      target: { value: 'Die neue Baureihe läuft erst 2028 an.' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Vorschlag verwerfen' }));
    expect(await screen.findByText('Festgelegt: Entwickeln')).toBeTruthy();
    expect(sent).toEqual([
      {
        url: `/api/mappe/segment/${id}/vorschlag`,
        body: { decision: 'verwerfen', reason: 'Die neue Baureihe läuft erst 2028 an.' },
      },
    ]);
  });
  it('K2-e.5b: Bewertungen je Kriterium mit Begründung und der Verlauf der Entscheidungen', async () => {
    renderAt(`/mappe/segment/${id}`);
    const ratings = (await screen.findByText('Bewertungen je Kriterium · Skala 1 bis 5')).closest(
      'section, div',
    ) as HTMLElement;
    expect(ratings).toBeTruthy();
    expect(
      screen.getByText(
        'Ida Roth 4 · Sara Ost 4 · Tom Berg 4 · Sara Ost: Einziger Lieferant der Wellen.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Version 1 · Entwickeln')).toBeTruthy();
    expect(screen.getByText('Sara Ost am Fr 20.03. · Bewertungsrunde 2026')).toBeTruthy();
    expect(screen.getByText('Runde')).toBeTruthy();
  });

  it('K2-e.5b (E-K2-32): einig, aber nicht festgelegt: „Absichern“ festlegen mit Begründung und Token', async () => {
    mappe = {
      ...openMappe(),
      relationship: {
        id,
        name: 'Baltic Logistics',
        groups: ['Logistik'],
        spend: { amountCents: 110_000_000, currency: 'EUR' },
      },
      state: 'agreed',
      disputed: null,
      recommendation: null,
      options: [],
      outcomes: [],
      current: { segment: 'Absichern', impactLevel: 1 },
      settle: {
        segment: 'Absichern',
        description: 'Versorgung sichern.',
        rulesKept: true,
        changesSegment: false,
      },
    };
    renderAt(`/mappe/segment/${id}`);
    const card = (await screen.findByText('Als Nächstes · Segment festlegen')).closest(
      '[data-slot="next-card"]',
    ) as HTMLElement;
    expect(within(card).getByRole('heading', { name: '„Absichern“ festlegen' })).toBeTruthy();
    expect(
      within(card).getByText(
        'Die Bewertungen liegen nah beieinander. Aus den Mitteln ergibt sich „Absichern“, wie bisher; die Spielregeln bleiben.',
      ),
    ).toBeTruthy();
    const form = screen.getByRole('region', { name: 'Festlegen' });
    fireEvent.change(within(form).getByLabelText('Begründung'), {
      target: { value: 'Alle drei einig, wie 2026.' },
    });
    fireEvent.click(within(form).getByRole('button', { name: '„Absichern“ festlegen' }));
    expect(await screen.findByText('Festgelegt: Absichern')).toBeTruthy();
    expect(sent.map((entry) => entry.url.split('/').at(-1))).toEqual([
      'freigabe-token',
      'festlegen',
    ]);
    expect(sent[1]?.body).toEqual({ reason: 'Alle drei einig, wie 2026.', token });
  });
});
