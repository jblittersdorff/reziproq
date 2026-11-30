// @vitest-environment jsdom

import type { FeedbackObject } from '@reziproq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actionsFor, api, renderAt, setUpApp, signedIn, tearDownApp } from '@/testing/app-harness';
import { expectPageLimits } from '@/testing/page-limits';

// AK-01 (K2-f.1, Vorlage K2-Feedback, T2-13, T2-I29): Feedback als Objekt der Beziehung unter
// /beziehungen/<id>/feedback, mit den Zahlen des Seeds Hollmann (E-K2-36).

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const uuid = (n: number) => `0190a0a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const rel = uuid(1);
const autumn = uuid(12);
const annual = uuid(11);
const spring = uuid(10);
const participant = uuid(20);
const focus = uuid(21);
const page = `/beziehungen/${rel}/feedback`;

const sample = (): FeedbackObject => ({
  relationship: { id: rel, name: 'Rheintal Elektronik' },
  current: {
    id: autumn,
    kind: 'pulse',
    createdAt: '2026-11-09T08:00:00.000Z',
    dueDate: '2026-11-28',
    revealOn: '2026-11-29',
    turnout: { buyer: { invited: 5, completed: 4 }, supplier: { invited: 5, completed: 1 } },
    threshold: 3,
    mine: { href: `/feedback/${participant}`, focusId: focus },
    manage: {
      invite: `/lieferanten/${rel}/beziehung/feedback/${autumn}/einladen`,
      extend: `/lieferanten/${rel}/beziehung/feedback/${autumn}/frist`,
      canClose: true,
    },
  },
  shown: {
    id: annual,
    kind: 'annual',
    createdAt: '2026-09-14T08:00:00.000Z',
    revealedAt: '2026-10-12T06:00:00.000Z',
    responses: { buyer: 9, supplier: 8 },
    dimension: 'transparency',
    dimensions: [
      { dimension: 'transparency', buyer: 4.11, supplier: 3.21, delta: 0.9 },
      { dimension: 'integration', buyer: 3.67, supplier: 3.5, delta: 0.17 },
      { dimension: 'trust', buyer: 4, supplier: 3.88, delta: 0.12 },
    ],
    questions: [
      {
        key: 'h_prognosen',
        labelDe: 'Prognosen werden früh geteilt.',
        labelEn: 'Forecasts are shared early.',
        buyer: 3.89,
        supplier: 2.63,
        delta: 1.26,
      },
      {
        key: 'h_aenderungen',
        labelDe: 'Änderungen werden rechtzeitig angekündigt.',
        labelEn: 'Changes are announced in good time.',
        buyer: 4.22,
        supplier: 3.38,
        delta: 0.84,
      },
      {
        key: 'h_plaene',
        labelDe: 'Wir kennen die Pläne des anderen.',
        labelEn: "We know each other's plans.",
        buyer: 4.22,
        supplier: 3.63,
        delta: 0.59,
      },
    ],
    outcomes: [
      {
        id: uuid(30),
        kind: 'commitment',
        title: 'Prognose monatlich teilen',
        side: 'buyer',
        ownerName: 'Ida Roth',
        dueDate: '2026-12-15',
        status: 'open',
        visibility: 'shared',
        href: `/beziehungen/${rel}#zusagen`,
      },
      {
        id: uuid(31),
        kind: 'topic',
        title: 'Prognosen früher teilen',
        side: 'supplier',
        ownerName: 'Kim Kaiser',
        dueDate: null,
        status: 'proposed',
        visibility: 'shared',
        href: `/lieferanten/${rel}/umsetzung/termine/${uuid(32)}`,
      },
    ],
    newCommitment: `/lieferanten/${rel}/umsetzung/massnahmen/neu?luecke=${uuid(33)}&dimension=transparency`,
    freeText: {
      withText: 6,
      themes: [
        {
          tone: 'issue',
          text: 'Prognosen kommen zu kurzfristig: meist 4 Wochen, gebraucht werden 12 Monate',
        },
        { tone: 'issue', text: 'Abrufe ändern sich ohne Vorwarnung, vor allem bei Baureihe X' },
        { tone: 'good', text: 'Schnelle Reaktion bei Reklamationen' },
        { tone: 'good', text: 'Ansprechpartner Qualität erreichbar' },
      ],
      draft: null,
      canSummarize: false,
    },
    pdf: `/suppliers/${rel}/feedback/${annual}/pdf`,
  },
  earlier: [
    {
      id: annual,
      kind: 'annual',
      createdAt: '2026-09-14T08:00:00.000Z',
      state: 'revealed',
      responses: { buyer: 9, supplier: 8 },
    },
    {
      id: spring,
      kind: 'pulse',
      createdAt: '2026-03-02T08:00:00.000Z',
      state: 'revealed',
      responses: { buyer: 5, supplier: 4 },
    },
  ],
  invited: { count: 10, names: ['Sara Ost', 'Tom Berg', 'Kim Kaiser', 'Nils Ott'] },
  prepared: null,
  nextWave: null,
  canPrepare: false,
});

/** K2-f.2: vorbereitete Welle, wie das Objekt sie liefert */
const prepared = (ready: boolean): NonNullable<FeedbackObject['prepared']> => ({
  draftId: uuid(40),
  kind: 'pulse',
  name: 'Puls Frühjahr 2027',
  dueDate: '2027-04-07',
  sendBy: '2027-03-24',
  occasion: {
    meetingId: uuid(41),
    title: 'QBR Q1 2027',
    startsAt: '2027-04-14T08:00:00.000Z',
    type: 'quarterly_review',
  },
  questions: [
    {
      key: 'pulse_trust',
      labelDe: 'Wie sehr vertrauen wir einander?',
      labelEn: 'How much do we trust each other?',
    },
  ],
  participants: {
    buyer: ['Sara Ost', 'Tom Berg', 'Jan-Luka von Blittersdorff', 'Ida Roth', 'Jonas Feld'],
    supplier: ['Kim Kaiser', 'Nils Ott', 'Tom Weber', 'Lea Brandt', 'Mia Kuhn'],
  },
  mail: {
    subject: 'Deine Einschätzung zur Zusammenarbeit: Hollmann · Rheintal',
    text: 'Hallo Kim,\n\nDeine Antworten bleiben anonym.',
  },
  ready,
  canRelease: ready,
  review: ready ? null : `/kurz-pruefen?entwurf=${uuid(40)}`,
  adjust: `/lieferanten/${rel}/beziehung/feedback/neu?entwurf=${uuid(40)}`,
});

let data: FeedbackObject;
let sent: { method: string; url: string; body?: unknown }[];

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.permissions = [...actionsFor.admin, 'feedback.sehen', 'feedback.verwalten'];
  data = sample();
  sent = [];
  api.handle = (request) => {
    if (request.method === 'GET' && request.url.startsWith(`/api/beziehungen/${rel}/feedback`)) {
      return Response.json(data);
    }
    if (request.method === 'POST') {
      sent.push({ method: request.method, url: request.url, body: request.body });
      if (request.url.endsWith('/feedback/freigabe-token')) {
        return Response.json({ release: uuid(42) });
      }
      if (request.url.endsWith('/feedback/freigeben')) {
        data = { ...data, prepared: null };
        return Response.json({ waveId: uuid(43) });
      }
      if (request.url.endsWith('/feedback/vorbereiten')) {
        return Response.json({ draftId: uuid(44) });
      }
      if (request.url === `/api/heute/${focus}/morgen`) {
        return Response.json({ snoozedUntil: '2026-11-24T05:00:00.000Z' });
      }
    }
    return undefined;
  };
});

afterEach(tearDownApp);

describe('AK-01 Feedback als Objekt (Vorlage K2-Feedback)', () => {
  it('Kopf, Als Nächstes mit der fehlenden Antwort, Spiegel je Frage und Rücklauf mit Schwelle', async () => {
    renderAt(page);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Feedback mit Rheintal Elektronik' }),
    ).toBeTruthy();
    expect(
      screen.getByText('Jahres-Feedback 2026 aufgedeckt · Puls Herbst 2026 läuft bis Sa 28.11.'),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Rheintal Elektronik' }).getAttribute('href')).toBe(
      `/beziehungen/${rel}`,
    );
    // Als Nächstes: die eigene Antwort fehlt, Antworten in der App
    const next = document.querySelector('[data-slot="next-card"]') as HTMLElement;
    expect(next.textContent).toContain('Als Nächstes · Puls Herbst 2026 · 2 Minuten');
    expect(next.textContent).toContain('Deine Antwort fehlt noch');
    expect(next.textContent).toContain(
      'Bei euch fehlt nur noch deine. Ohne 3 Antworten je Seite bleibt das Ergebnis für beide verdeckt.',
    );
    expect(within(next).getByRole('link', { name: 'Jetzt antworten' }).getAttribute('href')).toBe(
      `/feedback/${participant}`,
    );
    // Zusammengefasst von Reziproq: Aussage, Quellen, Spiegel je Frage (Skala 1 bis 5)
    const summary = document.querySelector('[data-slot="so-what"]') as HTMLElement;
    expect(summary.textContent).toContain('Zusammengefasst von Reziproq');
    expect(summary.textContent).toContain('9 und 8 Antworten');
    expect(summary.textContent).toContain(
      'Rheintal Elektronik sieht die Transparenz deutlich schlechter als ihr: 3,2 zu 4,1.',
    );
    expect(
      screen.getByRole('img', {
        name: 'Prognosen werden früh geteilt.: ihr 3,9, Rheintal Elektronik 2,6',
      }),
    ).toBeTruthy();
    expect(screen.getAllByRole('img', { name: /: ihr \d,\d, Rheintal/ })).toHaveLength(3);
    // Rücklauf mit Schwelle und Tag der Aufdeckung (Tag nach der Frist)
    expect(
      screen.getByRole('img', { name: 'Rücklauf: ihr 4 von 5, Rheintal Elektronik 1 von 5' }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Schwelle: 3 Antworten je Seite. Aufgedeckt wird am So 29.11., für beide gleichzeitig.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Weitere einladen' }).getAttribute('href')).toBe(
      `/lieferanten/${rel}/beziehung/feedback/${autumn}/einladen`,
    );
    expectPageLimits();
  });

  it('Daraus geworden geteilt in Mint, Freitext nur zusammengefasst, frühere Wellen, Eingeladene privat', async () => {
    renderAt(page);
    const outcomes = await screen.findByRole('region', { name: 'Daraus geworden' });
    const rows = within(outcomes).getAllByRole('link');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Zusage: Prognose monatlich teilen'),
      expect.stringContaining('Thema im JBP: Prognosen früher teilen'),
      expect.stringContaining('Zusage zu dieser Lücke anlegen'),
    ]);
    expect(rows[0]?.textContent).toContain('eure Seite · Ida Roth · bis Di 15.12.');
    expect(rows[0]?.textContent).toContain('offen');
    expect(rows[1]?.textContent).toContain(
      'von Rheintal Elektronik eingebracht · wird im JBP zur Zusage',
    );
    expect(rows[1]?.textContent).toContain('im JBP');
    // Freitext: Ton als Text, Fußnote ohne Zitate
    const free = screen.getByRole('region', {
      name: 'Was Rheintal Elektronik im Freitext schreibt',
    });
    expect(within(free).getAllByText('Hakt')).toHaveLength(2);
    expect(within(free).getAllByText('Gut')).toHaveLength(2);
    expect(
      screen.getByText('6 von 8 Antworten mit Text · keine Zitate, damit niemand erkennbar ist.'),
    ).toBeTruthy();
    // Frühere Wellen: die gezeigte ohne Link, die andere öffnet sie
    const earlier = screen.getByRole('region', { name: 'Frühere Wellen' });
    expect(earlier.textContent).toContain('Jahres-Feedback 2026');
    expect(earlier.textContent).toContain('aufgedeckt · 9 und 8 Antworten');
    expect(
      within(earlier)
        .getByRole('link', { name: /Puls Frühjahr 2026/ })
        .getAttribute('href'),
    ).toBe(`${page}?welle=${spring}`);
    // Eingeladene: nur eure Seite, privat
    const invited = document.querySelector('[data-slot="private-note"]') as HTMLElement;
    expect(invited.textContent).toContain('Eingeladene Personen · 10');
    expect(invited.textContent).toContain('privat');
    expect(invited.textContent).toContain(
      'Sara Ost, Tom Berg, Kim Kaiser, Nils Ott und 6 weitere. Die Liste sieht nur eure Seite.',
    );
    // T2-I29: Ergebnis je Thema; ein Thema öffnet seinen Spiegel
    const themes = screen.getByRole('region', { name: 'Alle Themen der Welle' });
    expect(
      within(themes)
        .getByRole('link', { name: /Vertrauen/ })
        .getAttribute('href'),
    ).toBe(`${page}?welle=${annual}&thema=trust`);
  });

  it('„Morgen erinnern“ stellt das Thema in Heute zurück', async () => {
    renderAt(page);
    fireEvent.click(await screen.findByRole('button', { name: 'Morgen erinnern' }));
    await waitFor(() =>
      expect(sent.map(({ method, url }) => ({ method, url }))).toEqual([
        { method: 'POST', url: `/api/heute/${focus}/morgen` },
      ]),
    );
    expect(await screen.findByText('Reziproq erinnert dich morgen früh.')).toBeTruthy();
  });

  it('T2-13: bei 1 von 5 bleibt das Ergebnis verdeckt; die Welle steht als verdeckt in den früheren', async () => {
    data = {
      ...sample(),
      current: null,
      shown: null,
      earlier: [
        {
          id: autumn,
          kind: 'pulse',
          createdAt: '2026-11-09T08:00:00.000Z',
          state: 'hidden',
          responses: { buyer: 4, supplier: 1 },
        },
      ],
    };
    renderAt(page);
    expect(await screen.findByText('Noch kein Ergebnis')).toBeTruthy();
    expect(
      screen.getByText(
        'Reziproq deckt auf, wenn beide Seiten mindestens 3 Antworten haben, für beide gleichzeitig.',
      ),
    ).toBeTruthy();
    const earlier = screen.getByRole('region', { name: 'Frühere Wellen' });
    expect(earlier.textContent).toContain(
      'verdeckt · 4 und 1 Antworten, zu wenige für ein Ergebnis',
    );
    expect(within(earlier).queryByRole('link')).toBeNull();
    expect(document.querySelector('[role="img"]')).toBeNull();
  });

  it('ohne Zusammenfassung: SRO lässt zusammenfassen, der Entwurf kommt in Kurz prüfen', async () => {
    const base = sample();
    const shown = base.shown as NonNullable<FeedbackObject['shown']>;
    data = {
      ...base,
      shown: { ...shown, freeText: { ...shown.freeText, themes: [], canSummarize: true } },
    };
    renderAt(page);
    fireEvent.click(await screen.findByRole('button', { name: 'Zusammenfassen lassen' }));
    await waitFor(() =>
      expect(sent.map(({ method, url }) => ({ method, url }))).toEqual([
        { method: 'POST', url: `/api/suppliers/${rel}/feedback/${annual}/themen` },
      ]),
    );
  });

  it('die alten Seiten des Käufers leiten auf das Objekt Feedback (E-K2-38)', async () => {
    const router = renderAt(`/lieferanten/${rel}/beziehung/feedback/${annual}`);
    await waitFor(() => expect(router.state.location.pathname).toBe(page));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Feedback mit Rheintal Elektronik' }),
    ).toBeTruthy();
  });

  it('K2-f.2 (E-K2-40): Als Nächstes „Puls Frühjahr 2027 freigeben“; Freigeben holt den Token, dann gehen die Einladungen hinaus', async () => {
    data = { ...sample(), current: null, prepared: prepared(true), canPrepare: false };
    renderAt(page);
    const next = (await screen.findByText('Puls Frühjahr 2027 freigeben')).closest(
      '[data-slot="next-card"]',
    ) as HTMLElement;
    expect(next.textContent).toContain(
      'Als Nächstes · vorbereitet von Reziproq · freigeben bis Mi 24.03.',
    );
    expect(next.textContent).toContain(
      'Frist Mi 07.04. · 5 Personen bei euch, 5 bei Rheintal Elektronik.',
    );
    expect(
      within(next).getByRole('link', { name: 'Im Ablauf anpassen' }).getAttribute('href'),
    ).toBe(`/lieferanten/${rel}/beziehung/feedback/neu?entwurf=${uuid(40)}`);
    // T2-I28: die bereitliegende Welle mit Fragen, Personen, Frist und Mail-Vorschau
    const details = document.querySelector('[data-slot="wave-preview"]') as HTMLElement;
    expect(details.textContent).toContain('Wie sehr vertrauen wir einander?');
    expect(details.textContent).toContain('Bei Rheintal Elektronik · 5 Personen');
    expect(details.textContent).toContain('Deine Einschätzung zur Zusammenarbeit');
    expect(screen.getByText(/Übernommen · Puls Frühjahr 2027 wartet aufs Freigeben/)).toBeTruthy();
    fireEvent.click(within(next).getByRole('button', { name: 'Freigeben' }));
    await waitFor(() =>
      expect(sent.map(({ url }) => url)).toEqual([
        `/api/beziehungen/${rel}/feedback/freigabe-token`,
        `/api/beziehungen/${rel}/feedback/freigeben`,
      ]),
    );
    expect(sent[1]?.body).toEqual({ draftId: uuid(40), token: uuid(42) });
    expect(await screen.findByText('Freigegeben: Die Einladungen sind unterwegs.')).toBeTruthy();
    expectPageLimits();
  });

  it('K2-f.2: auch ohne frühere Welle steht „Freigeben“ als Nächstes', async () => {
    data = {
      ...sample(),
      current: null,
      shown: null,
      earlier: [],
      invited: null,
      prepared: prepared(true),
      canPrepare: false,
    };
    renderAt(page);
    const next = (await screen.findByText('Puls Frühjahr 2027 freigeben')).closest(
      '[data-slot="next-card"]',
    ) as HTMLElement;
    expect(within(next).getByRole('button', { name: 'Freigeben' })).toBeTruthy();
    expect(screen.queryByText('Noch kein Feedback mit Rheintal Elektronik')).toBeNull();
  });

  it('K2-f.2: Liegt der Entwurf noch in Kurz prüfen, führt „Nächste Welle“ dorthin', async () => {
    data = { ...sample(), current: null, prepared: prepared(false), canPrepare: false };
    renderAt(page);
    const next = await screen.findByRole('region', { name: 'Nächste Welle' });
    expect(
      within(next)
        .getByRole('link', { name: /Puls Frühjahr 2027 liegt als Entwurf in Kurz prüfen/ })
        .getAttribute('href'),
    ).toBe(`/kurz-pruefen?entwurf=${uuid(40)}`);
    expect(screen.getByText(/Vorbereitet von Reziproq · Puls Frühjahr 2027/)).toBeTruthy();
    // Kein Freigeben, solange er nicht übernommen ist
    expect(screen.queryByRole('button', { name: 'Freigeben' })).toBeNull();
  });

  it('K2-f.2 (E-K2-39, E-K2-41): „Nächste Welle“ nennt die Regel; „Welle vorbereiten“ öffnet den Entwurf in Kurz prüfen', async () => {
    data = {
      ...sample(),
      current: null,
      prepared: null,
      nextWave: {
        kind: 'pulse',
        name: 'Puls Frühjahr 2027',
        occasion: { title: 'QBR Q1 2027', startsAt: '2027-04-14T08:00:00.000Z' },
        from: '2027-03-03',
      },
      canPrepare: true,
    };
    const router = renderAt(page);
    const next = await screen.findByRole('region', { name: 'Nächste Welle' });
    expect(next.textContent).toContain(
      'Reziproq bereitet ihn vor dem Termin „QBR Q1 2027“ am Mi 14.04. vor: Fragen, Personen, Frist · als Entwurf',
    );
    expect(next.textContent).toContain('ab März');
    fireEvent.click(within(next).getByRole('button', { name: 'Welle vorbereiten' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/kurz-pruefen'));
    expect(router.state.location.search).toEqual({ entwurf: uuid(44) });
    expect(sent.map(({ url }) => url)).toEqual([`/api/beziehungen/${rel}/feedback/vorbereiten`]);
  });
});
