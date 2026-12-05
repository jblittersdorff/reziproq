// @vitest-environment jsdom
import type { MailCommitmentsView } from '@reziproq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, renderAt, setUpApp, signedIn, tearDownApp } from '@/testing/app-harness';

// PO-01 (K2-d.3b, K2-d.4b): Seite „Zusagen aus Mail“ nach der Vorlage K2-Mail-Zusage, aus Heute
// geöffnet (E-K0-27); Freigeben und senden mit den Tokens eines Menschen (T2-07).

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const draftId = '0190a0a0-0000-7000-8000-0000000d0001';
const reply =
  'Guten Tag Kim Kaiser,\n\ndanke für die Rückmeldung. So halten wir es fest:\n- Musterteile Starrflex bis Fr 11.12. (Kim Kaiser)\n\nViele Grüße\nJan-Luka von Blittersdorff';
const view = (): MailCommitmentsView => ({
  draftId,
  status: 'draft',
  createdAt: '2026-11-23T08:13:00.000Z',
  relationship: { id: '0190a0a0-0000-7000-8000-0000000d0002', name: 'Rheintal Elektronik' },
  ownOrganization: 'Hollmann Antriebe',
  mail: {
    id: '0190a0a0-0000-7000-8000-0000000d0003',
    subject: 'Musterteile Starrflex und 8D 4711',
    fromName: 'Kim Kaiser',
    fromEmail: 'kim.kaiser@rheintal.example',
    sentAt: '2026-11-23T08:12:00.000Z',
    summary: 'Rheintal liefert die Musterteile bis 11.12., wenn die Zeichnung bis 30.11. da ist.',
    assignedBy: 'reziproq',
  },
  commitments: [
    {
      title: '8D-Bericht Charge 4711',
      side: 'supplier',
      ownerName: 'Nils Ott',
      ownerUserId: null,
      dueOn: '2026-11-27',
      quote: 'Den 8D-Bericht zur Charge 4711 schickt Herr Ott bis Freitag',
      span: [120, 179],
      replaces: {
        id: '0190a0a0-0000-7000-8000-0000000d0004',
        title: '8D-Bericht Charge 4711',
        dueOn: '2026-11-05',
      },
    },
    {
      title: 'Zeichnung Rev. C',
      side: 'buyer',
      ownerName: 'Jan-Luka von Blittersdorff',
      ownerUserId: 'hollmann-jan-luka',
      dueOn: '2026-11-30',
      quote: 'wenn wir Ihre Zeichnung Rev. C bis 30.11. haben',
      span: [80, 119],
      replaces: null,
    },
  ],
  reply: { to: 'kim.kaiser@rheintal.example', subject: 'AW: Musterteile', text: reply },
  mandate: null,
  offer: null,
  fulfilled: null,
  canDecide: true,
  outcome: null,
});

const tokenSend = '0190a0a0-0000-7000-8000-0000000d0010';
const tokenBuyer = '0190a0a0-0000-7000-8000-0000000d0011';
let current: MailCommitmentsView;
let sent: { method: string; url: string; body: unknown }[];

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  current = view();
  sent = [];
  api.handle = (request) => {
    if (!request.url.startsWith(`/api/postfach/entwuerfe/${draftId}`)) return undefined;
    sent.push(request);
    if (request.method === 'GET') return Response.json(current);
    if (request.url.endsWith('/freigabe-token')) {
      return Response.json({ send: tokenSend, createBuyer: tokenBuyer });
    }
    if (request.url.endsWith('/freigeben')) {
      current = {
        ...current,
        status: 'accepted',
        canDecide: false,
        outcome: {
          commitments: 2,
          replyTo: 'kim.kaiser@rheintal.example',
          links: [
            {
              id: '0190a0a0-0000-7000-8000-0000000d0021',
              name: 'Kim Kaiser',
              count: 1,
              status: 'open',
              at: null,
              reason: null,
              handled: false,
            },
            {
              id: '0190a0a0-0000-7000-8000-0000000d0022',
              name: 'Nils Ott',
              count: 1,
              status: 'open',
              at: null,
              reason: null,
              handled: false,
            },
          ],
          withoutAddress: [],
        },
      };
      return Response.json(current);
    }
    if (request.url.endsWith('/antwort')) {
      current = { ...current, reply: { ...current.reply, text: 'Hello Kim Kaiser,\n\nthanks.' } };
    } else if (request.url.endsWith('/verwerfen')) {
      current = { ...current, status: 'discarded', canDecide: false };
    } else {
      current = { ...current, reply: { ...current.reply, text: 'Guten Tag Kim Kaiser,\n\nok.' } };
    }
    return Response.json(current);
  };
});
afterEach(tearDownApp);

const page = `/mappe/mail/${draftId}`;

describe('PO-01 Zusagen aus Mail (K2-d.3b)', () => {
  it('Titel mit der Aufgabe, Mail nur für dich, was in die Mitte kommt, Antwort im Ton', async () => {
    renderAt(page);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Zusagen aus der Mail von Kim Kaiser freigeben',
      }),
    ).toBeTruthy();
    expect(
      screen.getByText('Rheintal Elektronik · Postfach · zugeordnet von Reziproq'),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', {
        name: 'Zwei Zusagen aus der Mail von Kim Kaiser eintragen und antworten',
      }),
    ).toBeTruthy();
    const middle = screen.getByRole('region', { name: 'Das kommt in die Mitte' });
    expect(middle.textContent).toContain('8D-Bericht Charge 4711 bis Fr 27.11.');
    expect(middle.textContent).toContain('Nils Ott · ersetzt die überfällige Zusage vom Do 05.11.');
    expect(middle.textContent).toContain('eure Seite · Jan-Luka von Blittersdorff · neue Zusage');
    expect(screen.getByText(/Rheintal liefert die Musterteile bis 11\.12\./)).toBeTruthy();
    expect(screen.getByText('Antwort im Ton von Hollmann Antriebe')).toBeTruthy();
    expect(screen.getByText(/Guten Tag Kim Kaiser,/)).toBeTruthy();
    const approve = screen.getByRole('button', { name: 'Freigeben und senden' });
    expect(approve.hasAttribute('disabled')).toBe(false);
    expect(
      screen.getByText(
        /Die Antwort geht in deinem Namen an kim\.kaiser@rheintal\.example; Antworten kommen zu dir\./,
      ),
    ).toBeTruthy();
    // Rechts: So geht es weiter, Was sich in Heute ändert, Leitplanke
    expect(screen.getByText('Nils Ott und Kim Kaiser bekommen einen Link')).toBeTruthy();
    expect(screen.getByText(/„8D-Bericht Charge 4711“ hat wieder eine Frist/)).toBeTruthy();
    expect(
      screen.getByText('Bis Fr 27.11.; verstreicht sie, meldet Reziproq sich erneut.'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /Jan-Luka von Blittersdorff bekommt sie nach der Freigabe als Aufgabe in Heute\./,
      ),
    ).toBeTruthy();
  });

  it('Ton ändern, anpassen und verwerfen mit Grund', async () => {
    renderAt(page);
    fireEvent.click(await screen.findByRole('button', { name: 'Auf Englisch' }));
    expect(await screen.findByText(/Hello Kim Kaiser,/)).toBeTruthy();
    expect(sent.some((request) => request.url.endsWith('/antwort'))).toBe(true);
    expect(sent.find((request) => request.url.endsWith('/antwort'))?.body).toEqual({
      variant: 'englisch',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Anpassen' }));
    fireEvent.change(screen.getByLabelText('Frist: Zeichnung Rev. C'), {
      target: { value: '2026-12-01' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() =>
      expect(sent.find((request) => request.method === 'PATCH')?.body).toEqual({
        commitments: [{ index: 1, dueOn: '2026-12-01' }],
      }),
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Verwerfen' }));
    const yes = screen.getByRole('button', { name: 'Ja, verwerfen' });
    expect(yes.hasAttribute('disabled')).toBe(true);
    fireEvent.change(screen.getByLabelText('Warum verwerfen?'), {
      target: { value: 'schon telefonisch geklärt' },
    });
    fireEvent.click(yes);
    expect(await screen.findByText('Verworfen: schon telefonisch geklärt')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Anpassen' })).toBeNull();
  });

  it('Freigeben und senden: erst die Tokens, dann die Freigabe; danach steht da, was gesendet wurde (K2-d.4b)', async () => {
    renderAt(page);
    fireEvent.click(await screen.findByRole('button', { name: 'Freigeben und senden' }));
    expect(await screen.findByText('Freigegeben und gesendet.')).toBeTruthy();
    const posts = sent.filter((request) => request.method === 'POST');
    expect(posts.map((request) => request.url.split('/').at(-1))).toEqual([
      'freigabe-token',
      'freigeben',
    ]);
    expect(posts[1]?.body).toEqual({ tokens: { send: tokenSend, createBuyer: tokenBuyer } });
    expect(
      screen.getByText(
        'Freigegeben. Die Zusagen stehen in der Mitte und zählen, sobald Rheintal Elektronik bestätigt.',
      ),
    ).toBeTruthy();
    const group = screen.getByRole('region', { name: 'Gesendet' });
    expect(group.textContent).toContain('Antwort an Kim Kaiser');
    expect(group.textContent).toContain('kim.kaiser@rheintal.example · in deinem Namen');
    expect(group.textContent).toContain('Link an Nils Ott');
    expect(group.textContent).toContain('eine Zusage zum Bestätigen · gilt 14 Tage');
    expect(screen.queryByRole('button', { name: 'Freigeben und senden' })).toBeNull();
    // Rechts: Schritt 2 erledigt, die Links sind raus; die eigene Zusage ist freigegeben
    expect(screen.getByText('Antwort und Links sind raus')).toBeTruthy();
    expect(screen.getByText('Kim Kaiser und Nils Ott haben den Link, 14 Tage gültig')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Das kommt in die Mitte' }).textContent).toContain(
      'neue Zusage, freigegeben',
    );
    expect(
      screen.getByText(/Sie steht jetzt in Heute von Jan-Luka von Blittersdorff\./),
    ).toBeTruthy();
  });

  it('ohne gültiges Token sagt die Seite, dass die Freigabe nicht durchging (T2-07)', async () => {
    const handle = api.handle;
    api.handle = (request) =>
      request.url.endsWith('/freigeben')
        ? Response.json({ statusCode: 403, code: 'token_fehlt' }, { status: 403 })
        : handle?.(request);
    renderAt(page);
    fireEvent.click(await screen.findByRole('button', { name: 'Freigeben und senden' }));
    expect(
      await screen.findByText(
        'Die Freigabe ist nicht durchgegangen. Bitte noch einmal „Freigeben und senden“.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Freigeben und senden' })).toBeTruthy();
  });

  it('K2-d.5c: Stand der Links; „Etwas stimmt nicht“ mit Grund lässt sich als geklärt markieren', async () => {
    const link = (
      name: string,
      extra: {
        status: 'open' | 'confirmed' | 'declined' | 'expired';
        reason?: string;
        handled?: boolean;
      },
    ) => ({
      id:
        name === 'Kim Kaiser'
          ? '0190a0a0-0000-7000-8000-0000000d0021'
          : '0190a0a0-0000-7000-8000-0000000d0022',
      name,
      count: 1,
      at: '2026-11-23T09:30:00.000Z',
      reason: null,
      handled: false,
      ...extra,
    });
    const accepted = (handled: boolean): MailCommitmentsView => ({
      ...view(),
      status: 'accepted',
      canDecide: false,
      outcome: {
        commitments: 2,
        replyTo: 'kim.kaiser@rheintal.example',
        links: [
          link('Kim Kaiser', { status: 'confirmed' }),
          link('Nils Ott', {
            status: 'declined',
            reason: 'Der 8D-Bericht kommt erst am 4.12.',
            handled,
          }),
        ],
        withoutAddress: [],
      },
    });
    api.handle = (request) => {
      if (!request.url.startsWith(`/api/postfach/entwuerfe/${draftId}`)) return undefined;
      sent.push(request);
      return Response.json(accepted(request.url.endsWith('/geklaert')));
    };
    renderAt(page);
    const group = await screen.findByRole('region', { name: 'Gesendet' });
    expect(group.textContent).toContain('bestätigt am Mo 23.11.');
    expect(group.textContent).toContain('Etwas stimmt nicht: Der 8D-Bericht kommt erst am 4.12.');
    fireEvent.click(screen.getByRole('button', { name: 'Geklärt' }));
    expect(await screen.findByText('Als geklärt markiert.')).toBeTruthy();
    expect(sent.at(-1)?.url).toBe(
      `/api/postfach/entwuerfe/${draftId}/links/0190a0a0-0000-7000-8000-0000000d0022/geklaert`,
    );
    expect(screen.queryByRole('button', { name: 'Geklärt' })).toBeNull();
    expect(group.textContent).toContain('· geklärt');
  });

  it('K2-g.3 (T2-12): außerhalb des Mandats keine Antwort; die Mappe nennt Grenze und Abstand', async () => {
    current = {
      ...view(),
      reply: { ...view().reply, text: '' },
      mandate: {
        blocked: true,
        missing: false,
        version: 1,
        lead: 'Sara Ost',
        checks: [
          {
            key: 'price',
            label: 'Preis',
            value: -4,
            unit: 'percent',
            quote: 'für 2027 können wir den Stückpreis um 4 % senken',
            status: 'outside',
            distance: 1,
            limit: 'Zielkorridor −1,5 bis −3 %',
          },
        ],
      },
    };
    renderAt(page);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Mail von Kim Kaiser klären: außerhalb des Mandats',
      }),
    ).toBeTruthy();
    expect(screen.getByText('Antwort nicht vorbereitet')).toBeTruthy();
    expect(
      screen.getByText('Preis −4 %: 1 Punkt außerhalb (Zielkorridor −1,5 bis −3 %)'),
    ).toBeTruthy();
    expect(screen.getByText('Außerhalb des Mandats nimmt nur Sara Ost an.')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: /Mandat für Rheintal Elektronik/ }).getAttribute('href'),
    ).toBe('/beziehungen/0190a0a0-0000-7000-8000-0000000d0002/mandat');
    // Keine Antwort, kein Freigeben
    expect(screen.queryByRole('button', { name: 'Freigeben und senden' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Kürzer' })).toBeNull();
  });

  it('ein unbekannter Entwurf hat einen eigenen Zustand', async () => {
    api.handle = (request) =>
      request.url.startsWith('/api/postfach/entwuerfe/')
        ? Response.json({ statusCode: 404, code: 'nicht_gefunden' }, { status: 404 })
        : undefined;
    renderAt(page);
    expect(
      await screen.findByText('Diesen Entwurf gibt es nicht oder nicht für dich.'),
    ).toBeTruthy();
    expect(within(document.body).queryByRole('button', { name: 'Erneut versuchen' })).toBeNull();
  });
});
