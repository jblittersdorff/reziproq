// @vitest-environment jsdom
import type { DeckView, SlideView } from '@reziproq/shared';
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

// DK-01 (K3-d.3, T3-08, Vorlage J-Deck): Seite Deck mit Kopf, Als Nächstes (Lücken), Folienliste mit
// Status als Text, gewählter Folie 16:10, privater Sprechernotiz und den Uploads.

const uuid = (n: number) => `0190a0a0-0000-7000-8000-0000000003${String(n).padStart(2, '0')}`;
const rel = uuid(1);
const mid = uuid(2);

const slide = (position: number, extra: Partial<SlideView>): SlideView => ({
  id: uuid(10 + position),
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

const deck = (): DeckView => ({
  meeting: {
    id: mid,
    title: 'JBP mit Rheintal Elektronik',
    startsAt: '2026-12-04T09:00:00.000Z',
    contributionsDue: '2026-11-27T11:00:00.000Z',
    supplier: 'Rheintal Elektronik',
    relationshipId: rel,
  },
  canBuild: true,
  deck: {
    id: uuid(3),
    version: 1,
    status: 'draft',
    builtAt: '2026-11-27T11:05:00.000Z',
    builtByReziproq: true,
    slideCount: 4,
    uploadPages: 2,
    gaps: 1,
    contributions: 3,
    sharedAt: null,
    sharedBy: null,
    check: {
      hits: [],
      released: [],
      gaps: [{ position: 3, title: 'Machbarkeit 6 Wochen Lieferzeit' }],
      sourced: 2,
      contentSlides: 2,
    },
    slides: [
      slide(1, { kind: 'title', title: 'JBP mit Rheintal Elektronik', claim: 'Fr 04.12.2026' }),
      slide(2, {
        kind: 'chart',
        title: 'Liefertreue',
        agendaPosition: 2,
        agendaTitle: 'Liefertreue und Qualität',
        claim: 'Liefertreue im Oktober 94 %, Ziel 97 %.',
        chart: {
          type: 'columns',
          unit: '%',
          axisFrom: 80,
          target: 97,
          points: [
            { label: 'Aug', value: 94 },
            { label: 'Sep', value: 95 },
            { label: 'Okt', value: 94 },
          ],
        },
        sources: [{ title: 'Scorecard Rheintal Elektronik · Liefertreue', date: '2026-10-01' }],
        speakerNote: 'Ziel 1 · Prognose gegen Preis und Lieferzeit',
      }),
      slide(3, {
        kind: 'gap',
        title: 'Machbarkeit 6 Wochen Lieferzeit',
        agendaPosition: 3,
        gap: true,
        gapPerson: 'Tom Weber',
        claim: 'Beitrag fehlt · Tom Weber',
        lines: ['Sind 6 statt 8 Wochen Lieferzeit machbar?'],
      }),
      slide(4, {
        kind: 'upload',
        title: 'Kapazitätsplan 2028',
        agendaPosition: 6,
        upload: {
          fileName: 'Rheintal_Kapazitaet_2028.pptx',
          kind: 'pptx',
          by: 'Mia Kuhn',
          totalPages: 3,
          pages: [
            {
              page: 1,
              title: 'Kapazitätsplan 2028',
              text: 'Kapazitätsplan 2028\nStand 18.11.',
              fontsReplaced: [],
            },
            {
              page: 2,
              title: 'Zweite SMT-Linie ab Q3 2027',
              text: 'Zweite SMT-Linie ab Q3 2027\nKapazität plus 40 %',
              fontsReplaced: ['Rheintal Sans'],
            },
          ],
        },
      }),
    ],
  },
});

let current: DeckView;
let built = 0;

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.permissions = actionsFor.admin;
  api.meetingObjects[mid] = meetingObject(mid, rel);
  current = deck();
  built = 0;
  api.handle = (request) => {
    if (request.url === `/api/suppliers/${rel}/termine/${mid}/deck`) return Response.json(current);
    if (request.url === `/api/suppliers/${rel}/termine/${mid}/deck/bauen`) {
      built += 1;
      return Response.json(current);
    }
    if (request.url === `/api/suppliers/${rel}/termine/${mid}/unterlagen`) {
      return Response.json({ canUpload: true, documents: [], agenda: [] });
    }
    return undefined;
  };
});

afterEach(tearDownApp);

describe('DK-01 Seite Deck (K3-d.3)', () => {
  it('Kopf, Als Nächstes mit der Lücke, Folien mit Status als Text, Folie 1 gewählt', async () => {
    renderAt(`/termine/${mid}/deck`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Deck fürs JBP' })).toBeTruthy();
    expect(
      screen.getByText(
        'Deck fürs JBP · 4 Folien und 2 Seiten aus Uploads · Version 1, Entwurf · erstellt am Fr 27.11., 12:05 aus 3 Beiträgen',
      ),
    ).toBeTruthy();
    // K3-d.4: Als Nächstes ist das Prüfen und Teilen (Vorlage J-Deck)
    expect(
      screen.getByText('Als Nächstes · Mit Rheintal Elektronik teilen bis Di 01.12.'),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', {
        name: 'Deck prüfen und teilen: Reziproq hat nichts Privates gefunden',
      }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'So teilen' })).toBeTruthy();
    const checked = screen.getByRole('region', { name: 'Geprüft vor dem Teilen' });
    expect(
      within(checked).getByText('Nichts Privates: Ziele, Notizen und Mandat fehlen'),
    ).toBeTruthy();
    expect(within(checked).getByText('Folie 3 Machbarkeit 6 Wochen Lieferzeit')).toBeTruthy();
    const list = screen.getByRole('region', { name: 'Folien' });
    const rows = within(list).getAllByRole('link');
    expect(rows).toHaveLength(4);
    expect(rows[0]?.getAttribute('aria-current')).toBe('true');
    expect(within(rows[2] as HTMLElement).getByText('Lücke')).toBeTruthy();
    // Folie 4 hat eine ersetzte Schrift: „prüfen“ statt nur „Upload“
    expect(within(rows[3] as HTMLElement).getByText('prüfen')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Folie 1' })).toBeTruthy();
  });

  it('T3-I11: Folie 2: Säulen mit Ziellinie, Quelle, private Sprechernotiz', async () => {
    renderAt(`/termine/${mid}/deck?folie=2`);
    const slide2 = await screen.findByRole('region', { name: 'Folie 2' });
    expect(within(slide2).getByText('2 · Liefertreue und Qualität')).toBeTruthy();
    expect(
      within(slide2).getByRole('heading', { name: 'Liefertreue im Oktober 94 %, Ziel 97 %.' }),
    ).toBeTruthy();
    const chart = within(slide2).getByRole('list', { name: 'Liefertreue je Monat' });
    expect(within(chart).getAllByRole('listitem')).toHaveLength(3);
    expect(within(slide2).getByText('Ziel 97 %')).toBeTruthy();
    expect(
      within(slide2).getByText(
        'Liefertreue in %, Achse ab 80 % · Scorecard Rheintal Elektronik · Liefertreue · 01.10.',
      ),
    ).toBeTruthy();
    const note = screen.getByRole('region', { name: 'Sprechernotiz · nur für euch' });
    expect(within(note).getByText('privat')).toBeTruthy();
    expect(within(note).getByText('Ziel 1 · Prognose gegen Preis und Lieferzeit')).toBeTruthy();
  });

  it('Lücke gestrichelt mit Person; Upload als Textseiten mit ersetzter Schrift', async () => {
    renderAt(`/termine/${mid}/deck?folie=3`);
    const gap = await screen.findByRole('region', { name: 'Folie 3' });
    expect(gap.getAttribute('data-gap')).toBe('true');
    expect(within(gap).getByRole('heading', { name: 'Beitrag fehlt · Tom Weber' })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: /Kapazitätsplan 2028/ }));
    const upload = await screen.findByRole('region', { name: 'Folie 4' });
    expect(within(upload).getByText('Folie 2 · Zweite SMT-Linie ab Q3 2027')).toBeTruthy();
    expect(within(upload).getByText('Schrift ersetzt: Rheintal Sans. Bitte prüfen.')).toBeTruthy();
    expect(within(upload).getByText('Mia Kuhn · PowerPoint, 2 von 3 Folien')).toBeTruthy();
  });

  it('K3-d.4 (T3-09): Folie 2 anpassen und teilen; danach ist Version 1 geteilt', async () => {
    const hitKey = `${uuid(12)}:line:0:euro`;
    const base = deck();
    current = {
      ...base,
      deck: base.deck && {
        ...base.deck,
        check: {
          ...(base.deck.check as NonNullable<NonNullable<DeckView['deck']>['check']>),
          hits: [
            {
              key: hitKey,
              position: 2,
              slideTitle: 'Liefertreue',
              kind: 'euro',
              text: 'Spend 2025: 4,8 Mio. €',
            },
          ],
        },
      },
    };
    const calls: { url: string; body: unknown }[] = [];
    const handle = api.handle;
    api.handle = (request) => {
      const path = `/api/suppliers/${rel}/termine/${mid}/deck`;
      if (request.url === `${path}/treffer/entfernen`) {
        calls.push({ url: 'entfernen', body: request.body });
        const before = current.deck;
        current = {
          ...current,
          deck: before && { ...before, check: before.check && { ...before.check, hits: [] } },
        };
        return Response.json(current);
      }
      if (request.url === `${path}/teilen` && request.method === 'GET') {
        return Response.json({
          token: uuid(90),
          version: 1,
          slides: 4,
          check: current.deck?.check,
        });
      }
      if (request.url === `${path}/teilen` && request.method === 'POST') {
        calls.push({ url: 'teilen', body: request.body });
        const before = current.deck;
        current = {
          ...current,
          deck: before && {
            ...before,
            status: 'shared',
            sharedAt: '2026-11-30T08:12:00.000Z',
            sharedBy: 'jan-luka',
          },
        };
        return Response.json(current);
      }
      return handle?.(request);
    };
    renderAt(`/termine/${mid}/deck`);
    expect(
      await screen.findByRole('heading', {
        name: 'Deck prüfen und teilen: Reziproq hat nichts Privates gefunden, eine Folie solltest du ansehen',
      }),
    ).toBeTruthy();
    expect(
      within(screen.getByRole('region', { name: 'Geprüft vor dem Teilen' })).getByText(
        'Folie 2: Spend 2025: 4,8 Mio. €',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Folie 2 anpassen und teilen' }));
    const dialog = await screen.findByRole('dialog', { name: 'So teilen' });
    expect(within(dialog).getByText('Geht an Rheintal Elektronik · Version 1')).toBeTruthy();
    expect(within(dialog).getByText('ohne Sprechernotizen')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Teilen' }));
    expect(
      await screen.findByRole('heading', { name: 'Version 1 ist mit Rheintal Elektronik geteilt' }),
    ).toBeTruthy();
    expect(screen.getByText('Geteilt. Rheintal Elektronik sieht Version 1.')).toBeTruthy();
    expect(
      screen.getByText(
        'Deck fürs JBP · 4 Folien und 2 Seiten aus Uploads · Version 1, geteilt · erstellt am Fr 27.11., 12:05 aus 3 Beiträgen',
      ),
    ).toBeTruthy();
    expect(calls).toEqual([
      { url: 'entfernen', body: { keys: [hitKey] } },
      { url: 'teilen', body: { token: uuid(90), released: [] } },
    ]);
  });

  it('vor der Frist: Reziproq baut nach der Frist, „Jetzt bauen“ baut von Hand', async () => {
    current = { ...deck(), deck: null };
    renderAt(`/termine/${mid}/deck`);
    expect(
      await screen.findByRole('heading', { name: 'Reziproq baut das Deck nach der Frist' }),
    ).toBeTruthy();
    expect(screen.getByText('Als Nächstes · Beiträge bis Fr 27.11., 12:00')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Jetzt bauen' }));
    await waitFor(() => expect(built).toBe(1));
  });
});
