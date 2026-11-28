// @vitest-environment jsdom
import type { ConfirmLinkView } from '@reziproq/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, renderAt, setUpApp, tearDownApp } from '@/testing/app-harness';

// BL-01 (K2-d.5b): Seite /b/<token> nach der Vorlage K2-Bestaetigen-Mobil, ohne Konto. Erst der
// Einmalcode, dann der Passkey (hier ersetzt; geprüft wird er auf dem Server, bl-01.test.ts der
// API), erst dann die Zusagen; danach „bereits bestätigt“ (T2-08). Ersetzt Module (vi.mock) und
// läuft deshalb isoliert (isolatedTests).

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));
const webauthn = vi.hoisted(() => ({
  startRegistration: vi.fn(async () => ({ id: 'passkey-1', type: 'public-key' })),
  startAuthentication: vi.fn(async () => ({ id: 'passkey-1', type: 'public-key' })),
}));
vi.mock('@simplewebauthn/browser', () => ({
  browserSupportsWebAuthn: () => true,
  startRegistration: webauthn.startRegistration,
  startAuthentication: webauthn.startAuthentication,
}));

const token = 'b'.repeat(43);
const page = `/b/${token}`;
const session = 's'.repeat(43);
const base: ConfirmLinkView = {
  status: 'open',
  stage: 'code',
  name: 'Kim Kaiser',
  emailHint: 'k•••@rheintal.example',
  buyer: 'Hollmann Antriebe',
  supplier: 'Rheintal Elektronik',
  sender: 'Jan-Luka von Blittersdorff',
  mailSentAt: '2026-11-23T08:12:00.000Z',
  expiresAt: '2026-12-07T06:30:00.000Z',
  usedAt: null,
  result: null,
  commitments: null,
};
const commitments: ConfirmLinkView['commitments'] = [
  {
    id: '0190a0a0-0000-7000-8000-0000000e0001',
    title: '8D-Bericht Charge 4711',
    side: 'supplier',
    ownerName: 'Nils Ott',
    dueOn: '2026-11-27',
    confirmed: false,
  },
  {
    id: '0190a0a0-0000-7000-8000-0000000e0002',
    title: 'Musterteile Starrflex',
    side: 'supplier',
    ownerName: 'Kim Kaiser',
    dueOn: '2026-12-11',
    confirmed: false,
  },
  {
    id: '0190a0a0-0000-7000-8000-0000000e0003',
    title: 'Zeichnung Rev. C',
    side: 'buyer',
    ownerName: 'Tom Berg',
    dueOn: '2026-11-30',
    confirmed: false,
  },
];

let sent: { method: string; url: string; body: unknown; session: string | null }[];
let passkey = false;

function serve(overrides: Partial<ConfirmLinkView> = {}) {
  api.handle = (request) => {
    if (!request.url.startsWith(`/api/bestaetigen/${token}`)) return undefined;
    const withSession = request.headers.get('x-bestaetigen-sitzung');
    sent.push({
      method: request.method,
      url: request.url,
      body: request.body,
      session: withSession,
    });
    const rest = request.url.slice(`/api/bestaetigen/${token}`.length);
    if (request.method === 'GET') {
      if (withSession === session) return Response.json({ ...base, stage: 'ready', commitments });
      return Response.json({ ...base, stage: passkey ? 'login' : 'code', ...overrides });
    }
    if (rest === '/code') return Response.json({ emailHint: base.emailHint });
    if (rest === '/code/pruefen') {
      const body = request.body as { code: string };
      return body.code === '123456'
        ? Response.json({ registration: { challenge: 'c', rp: { id: 'localhost' } } })
        : Response.json({ statusCode: 422, code: 'code_falsch' }, { status: 422 });
    }
    if (rest === '/passkey') {
      passkey = true;
      return Response.json({ session });
    }
    if (rest === '/anmeldung') return Response.json({ authentication: { challenge: 'd' } });
    if (rest === '/anmelden') return Response.json({ session });
    if (rest === '/bestaetigen' || rest === '/ablehnen') {
      return Response.json({
        ...base,
        status: 'used',
        stage: 'login',
        usedAt: '2026-11-23T09:30:00.000Z',
        result: rest === '/bestaetigen' ? 'confirmed' : 'declined',
      });
    }
    return undefined;
  };
}

beforeEach(() => {
  auth.state = { isAuthenticated: false, isLoading: false, user: null };
  setUpApp();
  sent = [];
  passkey = false;
  sessionStorage.clear();
  webauthn.startRegistration.mockClear();
  webauthn.startAuthentication.mockClear();
});
afterEach(tearDownApp);

describe('BL-01 Seite /b/<token> (K2-d.5b)', () => {
  it('ohne Code und Passkey: wer bittet, wohin der Code geht, keine Zusagen', async () => {
    serve();
    renderAt(page);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Hollmann Antriebe bittet Sie, Zusagen zu bestätigen',
      }),
    ).toBeTruthy();
    expect(screen.getByText('Guten Tag Kim Kaiser')).toBeTruthy();
    expect(screen.getByText('für Rheintal Elektronik')).toBeTruthy();
    expect(
      screen.getByText(
        'Damit nur Sie Ihre Zusagen sehen, schicken wir einen Code an k•••@rheintal.example.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/8D-Bericht/)).toBeNull();
    // Kein Seitenrahmen der App
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('Code, Passkey, Zusagen mit Sitzung, „Alle drei bestätigen“, danach „bereits bestätigt“', async () => {
    serve();
    renderAt(page);
    fireEvent.click(await screen.findByRole('button', { name: 'Code senden' }));
    const field = await screen.findByLabelText('Code aus der Mail');
    fireEvent.change(field, { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    expect(
      await screen.findByText('Der Code stimmt nicht. Prüfen Sie die sechs Ziffern aus der Mail.'),
    ).toBeTruthy();
    fireEvent.change(field, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Passkey anlegen' }));
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Hollmann Antriebe hat 3 Zusagen aus Ihrer Mail eingetragen',
      }),
    ).toBeTruthy();
    expect(webauthn.startRegistration).toHaveBeenCalledWith({
      optionsJSON: { challenge: 'c', rp: { id: 'localhost' } },
    });
    // Die Zusagen kamen nur mit der Sitzung aus dem Passkey
    expect(sent.find((request) => request.method === 'GET' && request.session)?.session).toBe(
      session,
    );
    const group = screen.getByRole('region', { name: 'Gemeinsam mit Hollmann Antriebe' });
    expect(group.textContent).toContain('8D-Bericht Charge 4711 bis Fr 27.11.');
    expect(group.textContent).toContain('Ihre Seite · Nils Ott');
    expect(group.textContent).toContain('Hollmann Antriebe · Tom Berg');
    fireEvent.click(screen.getByRole('button', { name: 'Alle drei bestätigen' }));
    expect(await screen.findByText(/^Bereits bestätigt am /)).toBeTruthy();
    expect(sent.find((request) => request.url.endsWith('/bestaetigen'))?.session).toBe(session);
    // Die Sitzung braucht es danach nicht mehr
    expect(sessionStorage.getItem(`reziproq:bestaetigen:${token}`)).toBeNull();
  });

  it('mit vorhandenem Passkey: anmelden, dann „Etwas stimmt nicht“ mit Grund', async () => {
    passkey = true;
    serve();
    renderAt(page);
    expect(await screen.findByText('Öffnen Sie Ihre Zusagen mit Ihrem Passkey.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Code senden' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mit Passkey öffnen' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Etwas stimmt nicht' }));
    const send = screen.getByRole('button', { name: 'Hinweis senden' });
    expect(send.hasAttribute('disabled')).toBe(true);
    fireEvent.change(screen.getByLabelText('Was stimmt nicht?'), {
      target: { value: 'Der 8D-Bericht kommt erst am 4.12.' },
    });
    fireEvent.click(send);
    expect(await screen.findByText(/^Hinweis gesendet am /)).toBeTruthy();
    await waitFor(() =>
      expect(sent.find((request) => request.url.endsWith('/ablehnen'))?.body).toEqual({
        reason: 'Der 8D-Bericht kommt erst am 4.12.',
      }),
    );
  });

  it('T2-08: ein genutzter Link zeigt „bereits bestätigt“ mit Datum', async () => {
    serve({ status: 'used', usedAt: '2026-11-23T09:30:00.000Z', result: 'confirmed' });
    renderAt(page);
    expect(await screen.findByText('Bereits bestätigt am 23.11.2026')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Code senden' })).toBeNull();
  });

  it('ein abgelaufener Link nennt den Weg zu einem neuen', async () => {
    serve({ status: 'expired' });
    renderAt(page);
    expect(await screen.findByText('Dieser Link ist abgelaufen')).toBeTruthy();
    expect(
      screen.getByText(
        'Bitten Sie Jan-Luka von Blittersdorff um einen neuen Link; antworten Sie dazu einfach auf die Mail.',
      ),
    ).toBeTruthy();
  });

  it('ein unbekannter Link hat einen eigenen Zustand', async () => {
    api.handle = (request) =>
      request.url.startsWith('/api/bestaetigen/')
        ? Response.json({ statusCode: 404, code: 'nicht_gefunden' }, { status: 404 })
        : undefined;
    renderAt(page);
    expect(await screen.findByText('Diesen Link gibt es nicht')).toBeTruthy();
  });
});
