// @vitest-environment jsdom

import type { ValueReportPage } from '@reziproq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  actionsFor,
  anna,
  api,
  renderAt,
  setUpApp,
  signedIn,
  tearDownApp,
} from '@/testing/app-harness';

// WB-01 (K4-f.2) in der Oberfläche: Wertbericht nach Vorlage K4-Wertbericht. Der Entwurf zeigt den
// Stand der Engine als Entwurf von Reziproq mit Quellen; Senden (Admin, Lead) mit dem Token des
// Stands; alle anderen lesen, wer bis wann sendet (E-K4-32). Die gesendete Fassung ohne Entwurf.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const figures = {
  period: '2026-10-01',
  fiscalYear: 2026,
  currency: 'EUR',
  securedEbitCents: 41_200_000,
  reviewEbitCents: 2_399_000,
  costAvoidanceCents: 8_500_000,
  cashCents: 12_000_000,
  targetCents: 60_000_000,
  previous: null,
  review: null,
  potentials: [],
  friction: null,
  supplierEstimate: null,
  strategy: null,
};
const draft: ValueReportPage = {
  period: '2026-10-01',
  status: 'entwurf',
  draftedAt: '2026-11-02T05:00:00.000Z',
  updatedAt: '2026-11-23T05:00:00.000Z',
  dueOn: '2026-11-30',
  body: {
    statement:
      '69 % des Jahresziels gesichert. Bis zum Jahresende fehlen 188 T€; 24 T€ sind in Prüfung.',
    points: [
      {
        key: 'gesichert',
        title: 'Gesichert',
        text: '412 T€ EBIT; 24 T€ in Prüfung · Kostenvermeidung 85 T€ · Cash 120 T€ einmalig, getrennt',
      },
      {
        key: 'entscheidung',
        title: 'Entscheidung nötig',
        text: 'Wirkung „Preis Leiterplatten“ bei Rheintal Elektronik freigeben, 24 T€ EBIT warten darauf',
      },
    ],
    figures,
  },
  facts: [],
  recipient: { userId: 'hollmann-mara-weiss', name: 'Mara Weiß' },
  sentAt: null,
  sentByName: null,
  canSend: true,
  senders: ['Sara Ost'],
  token: 'stand-oktober',
  earlier: [
    {
      period: '2026-09-01',
      status: 'gesendet',
      sentAt: '2026-10-05T07:12:00.000Z',
      recipientName: 'Mara Weiß',
    },
  ],
  today: '2026-11-23',
};

let current: ValueReportPage = draft;
const posted: { url: string; body: unknown }[] = [];

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.me = { ...anna, orgRole: 'admin' };
  api.permissions = actionsFor.admin;
  current = draft;
  posted.length = 0;
  api.handle = (request) => {
    if (request.url === '/api/wert/bericht/2026-10') return Response.json(current);
    if (request.url === '/api/wert/bericht/2026-08') {
      return Response.json({ statusCode: 404, code: 'bericht_fehlt' }, { status: 404 });
    }
    if (request.method === 'POST' && request.url === '/api/wert/bericht/2026-10/senden') {
      posted.push({ url: request.url, body: request.body });
      return Response.json({
        ...draft,
        status: 'gesendet',
        sentAt: '2026-11-23T08:00:00.000Z',
        sentByName: 'Sara Ost',
        canSend: false,
        token: null,
      } satisfies ValueReportPage);
    }
    return undefined;
  };
});

afterEach(tearDownApp);

describe('WB-01 Wertbericht', () => {
  it('Entwurf: Als Nächstes mit Frist, Entwurf von Reziproq mit Quellen, Senden mit dem Token', async () => {
    renderAt('/wert/bericht/2026-10');
    expect(
      await screen.findByText(
        'Entwurf von Reziproq · für Mara Weiß · erscheint monatlich am ersten Montag',
      ),
    ).toBeDefined();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Wertbericht Oktober 2026' }),
    ).toBeDefined();
    const main = screen.getByRole('main');
    // Zurück-Link „‹ Ergebnisse“ (die Seitenleiste nennt Ergebnisse auch)
    expect(
      within(main)
        .getAllByRole('link', { name: /Ergebnisse/ })
        .map((link) => link.getAttribute('href')),
    ).toContain('/wert');
    const next = document.querySelector('[data-slot="next-step"]') as HTMLElement;
    expect(next.textContent).toMatch(/Als Nächstes · bis Mo\.?, 30\.11\./);
    expect(next.textContent).toContain('Bericht prüfen und an Mara Weiß senden');
    expect(main.textContent).toMatch(/Entwurf von Reziproq · 23\.11\.2026, 06:00/);
    expect(main.textContent).toContain('Wertkonto · Controlling');
    expect(main.textContent).toContain(
      '69 % des Jahresziels gesichert. Bis zum Jahresende fehlen 188 T€; 24 T€ sind in Prüfung.',
    );
    expect(main.textContent).toMatch(/1 · Gesichert\s*412 T€ EBIT/);
    expect(main.textContent).toMatch(/2 · Entscheidung nötig\s*Wirkung „Preis Leiterplatten“/);
    const earlier = screen.getByRole('region', { name: 'Frühere Berichte' });
    expect(earlier.textContent).toMatch(/September 2026\s*gesendet 05\.10\.2026 an Mara Weiß/);
    expect(within(earlier).getByRole('link').getAttribute('href')).toBe('/wert/bericht/2026-09');
    expect(main.textContent).toContain('Für Lieferanten gibt es keinen Wertbericht mit Zahlen.');
    fireEvent.click(within(next).getByRole('button', { name: 'Senden' }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual({
      url: '/api/wert/bericht/2026-10/senden',
      body: { token: 'stand-oktober' },
    });
    expect(await screen.findByText('Gesendet an Mara Weiß.')).toBeDefined();
  });

  it('wer nicht senden darf, liest, wer bis wann sendet (E-K4-32)', async () => {
    current = { ...draft, canSend: false, token: null };
    renderAt('/wert/bericht/2026-10');
    expect(
      await screen.findByText(/Sara Ost sendet bis Mo\.?, 30\.11\. an Mara Weiß\./),
    ).toBeDefined();
    expect(document.querySelector('[data-slot="next-step"]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Senden' })).toBeNull();
  });

  it('gesendete Fassung: wer wann an wen, kein Entwurf von Reziproq', async () => {
    current = {
      ...draft,
      status: 'gesendet',
      sentAt: '2026-11-25T09:00:00.000Z',
      sentByName: 'Sara Ost',
      canSend: false,
      token: null,
    };
    renderAt('/wert/bericht/2026-10');
    expect(
      await screen.findByText('Gesendet am 25.11.2026 von Sara Ost an Mara Weiß'),
    ).toBeDefined();
    expect(screen.getByRole('main').textContent).not.toContain('Entwurf von Reziproq ·');
    expect(screen.getByRole('region', { name: 'Gesendete Fassung' }).textContent).toContain(
      '69 % des Jahresziels gesichert.',
    );
  });

  it('eine Adresse ohne Monat zeigt den leeren Zustand, ohne Anfrage', async () => {
    renderAt('/wert/bericht/0190a0a0-0000-7000-8000-000000000001');
    expect(await screen.findByRole('heading', { level: 1, name: 'Wertbericht' })).toBeDefined();
    expect(screen.getByText('Für diesen Monat gibt es keinen Wertbericht.')).toBeDefined();
  });

  it('ohne Bericht für den Monat ein leerer Zustand', async () => {
    renderAt('/wert/bericht/2026-08');
    expect(await screen.findByText('Für diesen Monat gibt es keinen Wertbericht.')).toBeDefined();
  });
});
