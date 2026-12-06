// @vitest-environment jsdom
import type { DemoRegie, DemoSession } from '@reziproq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveDemoSession } from '@/lib/demo-session';
import { api, renderAt, setUpApp, signedIn, tearDownApp } from '@/testing/app-harness';

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

// DM-01 Demo-Regie (K1-g.4, Vorlage Demo-Regie): Uhr, Szenarien, Signal, Rolle, Modus und
// Zurücksetzen; was später kommt, steht als Text da. Außerhalb des Demo-Mandanten nur der Hinweis.

const session: DemoSession = {
  accessToken: 'demo-token',
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  person: {
    id: 'hollmann-jan-luka',
    name: 'Jan-Luka',
    orgId: '550e8400-e29b-41d4-a716-446655440001',
    orgName: 'Hollmann Antriebe',
    orgRole: 'member',
    buyer: true,
  },
};
const start: DemoRegie = {
  demoNow: '2026-11-23T06:30:00.000Z',
  mode: 'replay',
  runs: [],
  links: [{ person: 'rheintal-kim-kaiser', name: 'Kim Kaiser', count: 2, purpose: 'commitment' }],
};
let requests: { method: string; url: string; body: unknown }[];
let state: DemoRegie | 'none';
let linkOpen: boolean;

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  window.sessionStorage.clear();
  saveDemoSession(session);
  requests = [];
  state = start;
  linkOpen = true;
  api.handle = (request) => {
    if (!request.url.startsWith('/api/demo/regie')) return undefined;
    requests.push({ method: request.method, url: request.url, body: request.body });
    if (state === 'none') return Response.json({ statusCode: 404 }, { status: 404 });
    if (request.url === '/api/demo/regie/zeit') {
      return Response.json({
        demoNow: '2026-11-24T05:00:00.000Z',
        mode: 'replay',
        runs: [
          { key: 'briefing', at: '2026-11-24T05:00:00.000Z' },
          { key: 'triage', at: '2026-11-24T05:00:00.000Z' },
        ],
      });
    }
    if (request.url === '/api/demo/regie/signal') {
      const key = (request.body as { key: string }).key;
      return Response.json({
        key,
        status: 'applied',
        objectType: key === 'eilabruf_rheintal' ? 'friction_event' : 'inbound_item',
      });
    }
    if (request.url === '/api/demo/regie/link') {
      return linkOpen
        ? Response.json({ href: `/b/${'k'.repeat(43)}`, name: 'Kim Kaiser', count: 2 })
        : Response.json({ statusCode: 404, code: 'kein_link' }, { status: 404 });
    }
    if (request.url === '/api/demo/regie/monat-vorspulen') {
      return Response.json({
        demoNow: '2026-12-21T06:30:00.000Z',
        mode: 'replay',
        runs: [{ key: 'wertbericht', at: '2026-12-07T05:00:00.000Z' }],
        links: [],
        monthForward: {
          closedMonths: ['2026-10', '2026-11'],
          rushOrders: 2,
          controlling: 'bestaetigt',
        },
      });
    }
    if (request.url === '/api/demo/regie/stand-laden') {
      return Response.json({
        demoNow: '2026-12-21T06:30:00.000Z',
        mode: 'replay',
        runs: [],
        links: [],
        stand: { key: 'k4_2112', built: true },
      });
    }
    if (request.url === '/api/demo/regie/modus') {
      return Response.json({ ...start, mode: (request.body as { mode: DemoRegie['mode'] }).mode });
    }
    return Response.json(state);
  };
});

afterEach(() => {
  window.sessionStorage.clear();
  tearDownApp();
});

describe('DM-01 Demo-Regie', () => {
  it('zeigt Uhr, Szenarien mit Stand, die aktive Rolle und den Modus', async () => {
    renderAt('/demo');
    expect(await screen.findByRole('heading', { level: 1, name: 'Demo-Regie' })).toBeTruthy();
    expect(await screen.findByText('Mo 23.11., 07:30')).toBeTruthy();
    const scenario = screen.getByRole('region', { name: 'Szenario' });
    expect(within(scenario).getByText('Morgen mit Reziproq')).toBeTruthy();
    // Seit Z sind alle elf Drehbücher bereit (Z-b, F3); keines steht mehr als „folgt mit …“
    expect(within(scenario).getAllByText('bereit')).toHaveLength(11);
    expect(within(scenario).queryAllByText(/^folgt mit/)).toHaveLength(0);
    const role = screen.getByRole('region', { name: 'Rolle' });
    expect(
      within(role).getByRole('link', { name: 'Jan-Luka · SRO' }).getAttribute('aria-current'),
    ).toBe('true');
    expect(
      within(role).getByRole('link', { name: 'Kim Kaiser · Rheintal' }).getAttribute('href'),
    ).toBe('/demo/als/rheintal-kim-kaiser');
    // Z-b (S20): Personen der Drehbücher K4, K6 und K8 ohne getippte Adresse
    expect(
      within(role)
        .getByRole('link', { name: 'Jonas Feld · Commodity Manager' })
        .getAttribute('href'),
    ).toBe('/demo/als/hollmann-jonas-feld');
    expect(within(role).getByRole('link', { name: 'Lena Schuster · Saar Circuits' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Abspielen' })).toHaveProperty('checked', true);
  });

  // K4-d.4c (E-K4-25, Drehbuch K1 Schritt 7): Abruf aus dem ERP
  it('Signal „Eilabruf Rheintal“ geht an die API und meldet die Reibung', async () => {
    renderAt('/demo');
    fireEvent.click(await screen.findByRole('button', { name: 'Eilabruf Rheintal' }));
    expect(
      await screen.findByText(
        'Eilabruf Rheintal ist da: als Reibung gebucht, „Prognose gegen Preis“ ist nachgerechnet.',
      ),
    ).toBeTruthy();
    expect(requests).toContainEqual({
      method: 'POST',
      url: '/api/demo/regie/signal',
      body: { key: 'eilabruf_rheintal' },
    });
  });

  // K4-f.4 (E-K4-35, Drehbuch K4 Schritt 4)
  it('Monat vorspulen geht an die API und meldet Abschluss, Eilabrufe und Controlling', async () => {
    renderAt('/demo');
    fireEvent.click(await screen.findByRole('button', { name: 'Monat vorspulen (bis Mo 21.12.)' }));
    expect(
      await screen.findByText(
        /Uhr auf Mo 21\.12\., 07:30\. 2 Monate aus dem ERP abgeschlossen, 2 Eilabrufe Rheintal, das Controlling hat Q3 bestätigt\./,
      ),
    ).toBeTruthy();
    expect(requests).toContainEqual({
      method: 'POST',
      url: '/api/demo/regie/monat-vorspulen',
      body: {},
    });
  });

  // K4-f.5 (E-K4-36): Stand laden fragt nach wie Zurücksetzen und meldet, ob er neu entstand
  it('Stand laden: Mo 21.12. fragt nach, geht an die API und meldet die Uhr', async () => {
    renderAt('/demo');
    fireEvent.click(await screen.findByRole('button', { name: 'Stand laden: Mo 21.12.' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, laden' }));
    expect(
      await screen.findByText(
        'Stand vom 21.12. aus den Schritten 2 bis 4 erzeugt und geladen, Uhr auf Mo 21.12., 07:30.',
      ),
    ).toBeTruthy();
    expect(requests).toContainEqual({
      method: 'POST',
      url: '/api/demo/regie/stand-laden',
      body: { stand: 'k4_2112' },
    });
  });

  it('nach Mo 21.12., 07:30 gibt es Monat vorspulen nicht mehr', async () => {
    state = { ...start, demoNow: '2026-12-21T06:30:00.000Z' };
    renderAt('/demo');
    expect(await screen.findByText('Mo 21.12., 07:30')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Monat vorspulen (bis Mo 21.12.)' })).toBeNull();
  });

  it('Neuer Tag, Signal und Modus gehen an die API und melden, was geschah', async () => {
    renderAt('/demo');
    fireEvent.click(await screen.findByRole('button', { name: 'Neuer Tag (06:00-Lauf)' }));
    expect(await screen.findByText('Uhr auf Di 24.11., 06:00, 2 Läufe ausgeführt.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mail von Kim Kaiser' }));
    expect(
      await screen.findByText('Mail von Kim Kaiser ist da: Die Zuordnung wartet in Kurz prüfen.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Live' }));
    await waitFor(() =>
      expect(requests).toContainEqual({
        method: 'PUT',
        url: '/api/demo/regie/modus',
        body: { mode: 'live' },
      }),
    );
    expect(requests).toContainEqual({
      method: 'POST',
      url: '/api/demo/regie/zeit',
      body: { aktion: 'neuer_tag' },
    });
  });

  it('K3-f.1: Sprungmarken der JBP-Woche; was vorbei ist, ist ausgegraut', async () => {
    state = { ...start, demoNow: '2026-11-27T11:05:00.000Z' };
    renderAt('/demo');
    const marks = (await screen.findByText('Sprungmarken JBP-Woche')).closest(
      'fieldset',
    ) as HTMLElement;
    const mark = (name: string) => within(marks).getByRole('button', { name });
    expect(mark('Mi 25.11., 08:00 · Beiträge und Erinnerungen').hasAttribute('disabled')).toBe(
      true,
    );
    expect(mark('Fr 27.11., 12:05 · Frist erreicht').hasAttribute('disabled')).toBe(true);
    expect(mark('Mo 30.11., 07:30 · Deck teilen').hasAttribute('disabled')).toBe(false);
    fireEvent.click(mark('Fr 04.12., 10:30 · Im Termin'));
    await waitFor(() =>
      expect(requests).toContainEqual({
        method: 'POST',
        url: '/api/demo/regie/zeit',
        body: { aktion: 'marke', marke: 'termin' },
      }),
    );
  });

  it('E-K2-18: „Link von Kim Kaiser öffnen“ holt ein neues Token und öffnet ihre Link-Seite im zweiten Fenster', async () => {
    const target = { opener: {} as unknown, location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(target as unknown as Window);
    renderAt('/demo');
    fireEvent.click(await screen.findByRole('button', { name: 'Link von Kim Kaiser öffnen' }));
    expect(
      await screen.findByText(
        'Die Link-Seite von Kim Kaiser ist im zweiten Fenster offen: 2 Zusagen.',
      ),
    ).toBeTruthy();
    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(target.location.href).toBe(`/b/${'k'.repeat(43)}`);
    expect(target.opener).toBeNull();
    expect(requests.at(-1)).toMatchObject({
      method: 'POST',
      url: '/api/demo/regie/link',
      body: { person: 'rheintal-kim-kaiser' },
    });
    // Ohne offenen Link: Hinweis, das leere Fenster schließt sich
    linkOpen = false;
    fireEvent.click(screen.getByRole('button', { name: 'Link von Kim Kaiser öffnen' }));
    expect(await screen.findByText('Kim Kaiser hat keinen offenen Link mehr.')).toBeTruthy();
    expect(target.close).toHaveBeenCalled();
    open.mockRestore();
  });

  it('K3-f.2 (E-K3-37): Rollen von Rheintal und je Person mit offenem Link eine Pille', async () => {
    state = {
      ...start,
      links: [
        { person: 'rheintal-lea-brandt', name: 'Lea Brandt', count: 1, purpose: 'commitment' },
        { person: 'rheintal-tom-weber', name: 'Tom Weber', count: 1, purpose: 'contribution' },
      ],
    };
    renderAt('/demo');
    const role = await screen.findByRole('region', { name: 'Rolle' });
    expect(
      within(role).getByRole('link', { name: 'Tom Weber · Rheintal' }).getAttribute('href'),
    ).toBe('/demo/als/rheintal-tom-weber');
    expect(
      within(role).getByRole('link', { name: 'Mia Kuhn · Rheintal' }).getAttribute('href'),
    ).toBe('/demo/als/rheintal-mia-kuhn');
    expect(within(role).queryByRole('button', { name: 'Link von Kim Kaiser öffnen' })).toBeNull();
    expect(within(role).getByRole('button', { name: 'Link von Lea Brandt öffnen' })).toBeTruthy();
    fireEvent.click(within(role).getByRole('button', { name: 'Link von Tom Weber öffnen' }));
    await waitFor(() =>
      expect(requests).toContainEqual({
        method: 'POST',
        url: '/api/demo/regie/link',
        body: { person: 'rheintal-tom-weber' },
      }),
    );
  });

  it('ohne offene Links sagt die Regie, woher sie kommen', async () => {
    state = { ...start, links: [] };
    renderAt('/demo');
    expect(
      await screen.findByText(
        'Gerade hat niemand einen offenen Link. Links entstehen mit Zusagen aus einer Mail, Anfragen für Beiträge, dem geteilten Protokoll und „An das Controlling geben“.',
      ),
    ).toBeTruthy();
  });

  it('Zurücksetzen fragt nach und meldet die Uhr', async () => {
    renderAt('/demo');
    fireEvent.click(await screen.findByRole('button', { name: 'Zurücksetzen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ja, zurücksetzen' }));
    expect(await screen.findByText('Zurückgesetzt auf Mo 23.11., 07:30.')).toBeTruthy();
    expect(requests.map((entry) => entry.url)).toContain('/api/demo/regie/zuruecksetzen');
  });

  it('außerhalb des Demo-Mandanten nur der Hinweis', async () => {
    state = 'none';
    renderAt('/demo');
    expect(await screen.findByText('Die Demo-Regie gibt es nur im Demo-Mandanten.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Zurücksetzen' })).toBeNull();
  });
});
