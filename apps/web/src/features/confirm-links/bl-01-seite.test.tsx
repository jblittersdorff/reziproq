// @vitest-environment jsdom
import type { ConfirmLinkView, ValueFolder } from '@reziproq/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, renderAt, setUpApp, tearDownApp } from '@/testing/app-harness';
import { confirmLinkMessages } from './confirm-link-messages';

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
  purpose: 'commitment',
  contributions: null,
  meetingTitle: null,
  meetingStartsAt: null,
  value: null,
  roadmap: null,
};

/** BE-01 (K3-c.3): Anfrage für einen Beitrag, wie Tom Weber sie sieht (K3-Beitrag-Mobil) */
const contribution: NonNullable<ConfirmLinkView['contributions']>[number] = {
  id: '0190a0a0-0000-7000-8000-0000000c0001',
  title: 'Machbarkeit 6 Wochen Lieferzeit',
  question:
    'Sind 6 statt 8 Wochen Lieferzeit machbar, wenn ihr eine Prognose über 12 Monate bekommt?',
  fields: [
    {
      key: 'lieferzeit',
      label: 'Lieferzeit mit 12-Monats-Prognose',
      unit: 'Wochen',
      hint: 'heute 8 Wochen ab Bestellung',
    },
    { key: 'ab', label: 'Ab wann', unit: null, hint: null },
  ],
  answer: null,
  status: 'angefragt',
  dueAt: '2026-11-27T11:00:00.000Z',
  meetingTitle: 'JBP mit Rheintal Elektronik',
  meetingStartsAt: '2026-12-04T09:00:00.000Z',
  agendaPosition: 3,
  agendaTitle: 'Prognose, Preis und Lieferzeit',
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
      if (withSession === session && overrides.purpose === 'contribution') {
        return Response.json({
          ...base,
          ...overrides,
          stage: 'ready',
          contributions: [contribution],
        });
      }
      if (withSession === session) {
        return Response.json({ ...base, ...overrides, stage: 'ready', commitments });
      }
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
    if (rest === '/beitrag') {
      return Response.json({
        ...base,
        purpose: 'contribution',
        status: 'used',
        stage: 'login',
        usedAt: '2026-11-24T09:30:00.000Z',
        result: 'confirmed',
      });
    }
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

  it('PR-01 (K3-e.4b, T3-13): Zusagen aus dem Protokoll nennen den Termin statt der Mail', async () => {
    passkey = true;
    serve({
      mailSentAt: null,
      meetingTitle: 'JBP mit Hollmann Antriebe',
      meetingStartsAt: '2026-12-04T09:00:00.000Z',
    });
    renderAt(page);
    fireEvent.click(await screen.findByRole('button', { name: 'Mit Passkey öffnen' }));
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Hollmann Antriebe hat 3 Zusagen aus dem Termin am 04.12. eingetragen',
      }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Festgehalten im Termin „JBP mit Hollmann Antriebe“ am 04.12., eingetragen von Jan-Luka von Blittersdorff. Bitte prüfen Sie, ob es so stimmt.',
      ),
    ).toBeTruthy();
    // Ohne verantwortliche Person trägt die Organisation die Zusage (E-K3-30); ihr Name steht nur
    // einmal da
    for (const locale of ['de', 'en'] as const) {
      const text = confirmLinkMessages[locale];
      expect(text.theirSide('Hollmann Antriebe', 'Hollmann Antriebe')).toBe('Hollmann Antriebe');
      expect(text.theirSide('Hollmann Antriebe', 'Tom Berg')).toBe('Hollmann Antriebe · Tom Berg');
    }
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

  it('BE-01 (K3-c.3): Beitrag per Link fragt mit eigenen Worten nach dem Code', async () => {
    serve({ purpose: 'contribution', name: 'Tom Weber' });
    renderAt(page);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Hollmann Antriebe bittet Sie um einen Beitrag',
      }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Damit nur Sie Ihre Anfrage sehen, schicken wir einen Code an k•••@rheintal.example.',
      ),
    ).toBeTruthy();
  });

  it('BE-01 (K3-c.3, T3-05): mit Passkey Frage, Felder und Vorschau; senden schickt die Werte', async () => {
    sessionStorage.setItem(`reziproq:bestaetigen:${token}`, session);
    serve({ purpose: 'contribution', name: 'Tom Weber' });
    renderAt(page);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Ihr Beitrag zum Termin am 04.12.: Machbarkeit 6 Wochen Lieferzeit',
      }),
    ).toBeTruthy();
    expect(screen.getByText('Guten Tag Tom Weber · Frist Fr 27.11., 12:00')).toBeTruthy();
    expect(
      screen.getByText('Punkt 3 · Prognose, Preis und Lieferzeit · JBP mit Rheintal Elektronik'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Hollmann Antriebe fragt: Sind 6 statt 8 Wochen Lieferzeit machbar, wenn ihr eine Prognose über 12 Monate bekommt?',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Noch leer')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Lieferzeit mit 12-Monats-Prognose (Wochen)'), {
      target: { value: '6' },
    });
    fireEvent.change(screen.getByLabelText('Ab wann'), { target: { value: 'Q2 2027' } });
    expect(screen.getByText('6 Wochen, Q2 2027')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Beitrag senden' }));
    await waitFor(() =>
      expect(sent.find((entry) => entry.url.endsWith('/beitrag'))).toMatchObject({
        method: 'POST',
        session,
        body: { answers: { [contribution.id]: { lieferzeit: '6', ab: 'Q2 2027' } } },
      }),
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Beitrag gesendet am 24.11.2026' }),
    ).toBeTruthy();
  });

  it('K3-d.2 (BE-01): eine angehängte Datei steht in der Vorschau und geht erst mit dem Senden raus', async () => {
    sessionStorage.setItem(`reziproq:bestaetigen:${token}`, session);
    serve({ purpose: 'contribution', name: 'Tom Weber' });
    renderAt(page);
    const request = await screen.findByRole('region', {
      name: 'Machbarkeit 6 Wochen Lieferzeit',
    });
    const input = request.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.accept).toContain('.pptx');
    expect(screen.getByText('PDF oder PowerPoint bis 20 MB, optional.')).toBeTruthy();
    // Andere Formate nimmt die Seite nicht an
    fireEvent.change(input, { target: { files: [new File(['x'], 'liste.xlsx')] } });
    expect(await screen.findByText('Nur PDF oder PowerPoint (PPTX).')).toBeTruthy();
    fireEvent.change(request.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['%PDF-1.4'], 'Lieferzeit_Rheintal.pdf')] },
    });
    expect(await screen.findByText('Angehängt: Lieferzeit_Rheintal.pdf')).toBeTruthy();
    expect(screen.getByText('Lieferzeit_Rheintal.pdf', { selector: 'b' })).toBeTruthy();
    // Nur die Datei, ohne Werte: das reicht zum Senden
    expect(sent.some((entry) => entry.url.endsWith('/beitrag'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Beitrag senden' }));
    await waitFor(() => expect(sent.some((entry) => entry.url.endsWith('/beitrag'))).toBe(true));
    const body = sent.find((entry) => entry.url.endsWith('/beitrag'))?.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect(JSON.parse(String(body.get('answers')))).toEqual({ [contribution.id]: {} });
    expect((body.get(`datei_${contribution.id}`) as File).name).toBe('Lieferzeit_Rheintal.pdf');
  });
});

/** WK-01 (K4-c.4): die Mappe „Wirkung freigeben“, wie Nina Graf (Controlling) sie per Link sieht */
const folder = (patch: Partial<ValueFolder> = {}): ValueFolder => ({
  id: '0190a0a0-0000-7000-8000-0000000f0001',
  relationshipId: '0190a0a0-0000-7000-8000-0000000f0002',
  relationshipName: 'Rheintal Elektronik',
  initiativeId: '0190a0a0-0000-7000-8000-0000000f0003',
  initiativeTitle: 'Preis Leiterplatten',
  valueType: 'ebit',
  lever: 'price',
  pnlLine: 'Materialaufwand',
  currency: 'EUR',
  state: 'freigegeben',
  months: [
    {
      month: '2026-07-01',
      cents: 8_190_00,
      planCents: 7_000_00,
      inputs: { price_new: '1195', quantity: '21000' },
    },
    {
      month: '2026-08-01',
      cents: 8_050_00,
      planCents: 7_400_00,
      inputs: { price_new: '1199', quantity: '23000' },
    },
    {
      month: '2026-09-01',
      cents: 7_750_00,
      planCents: 7_900_00,
      inputs: { price_new: '1203', quantity: '25000' },
    },
  ],
  cents: 23_990_00,
  planCents: 22_300_00,
  planDeviationPct: 8,
  rule: {
    templateVersion: 1,
    baselineVersion: 1,
    baseline: { price_old: '1234' },
    frozenAt: '2026-01-10T09:00:00.000Z',
  },
  evidence: {
    text: 'Neuer Rahmenvertrag seit Januar 2026',
    byName: 'Sara Ost',
    at: '2026-02-01T15:00:00.000Z',
  },
  attention: [{ kind: 'below_plan', month: '2026-09-01' }],
  computedAt: '2026-10-02T07:00:00.000Z',
  release: { byName: 'Jan-Luka von Blittersdorff', at: '2026-11-23T08:00:00.000Z' },
  confirmation: null,
  deferrals: [],
  rejection: null,
  securedNowCents: 412_000_00,
  securedAfterCents: 435_990_00,
  owner: 'Sara Ost',
  controlling: 'Nina Graf',
  token: 'stand',
  can: { release: false, defer: false, confirm: true },
  ...patch,
});

function serveValue(current: ValueFolder = folder()) {
  const view: ConfirmLinkView = {
    ...base,
    name: 'Nina Graf',
    emailHint: 'n•••@hollmann.example',
    purpose: 'value_confirmation',
  };
  api.handle = (request) => {
    if (!request.url.startsWith(`/api/bestaetigen/${token}`)) return undefined;
    const withSession = request.headers.get('x-bestaetigen-sitzung');
    sent.push({
      method: request.method,
      url: request.url,
      body: request.body,
      session: withSession,
    });
    if (request.method === 'GET') {
      return Response.json(
        withSession === session ? { ...view, stage: 'ready', value: current } : view,
      );
    }
    if (request.url.endsWith('/wert')) {
      const body = request.body as { result: 'confirmed' | 'declined' };
      return Response.json({
        ...view,
        status: 'used',
        stage: 'login',
        usedAt: '2026-11-24T09:30:00.000Z',
        result: body.result,
      });
    }
    return undefined;
  };
}

describe('WK-01 Wirkung bestätigen per Link (K4-c.4)', () => {
  it('ohne Sitzung: eigene Worte, für die Käuferseite, kein Betrag', async () => {
    serveValue();
    renderAt(page);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Hollmann Antriebe bittet Sie, eine Wirkung zu bestätigen',
      }),
    ).toBeTruthy();
    expect(screen.getByText('für Hollmann Antriebe')).toBeTruthy();
    expect(
      screen.getByText(
        'Damit nur Sie Rechenweg und Beträge sehen, schicken wir einen Code an n•••@hollmann.example.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Leiterplatten/)).toBeNull();
  });

  it('mit Sitzung: Rechenweg wie in der Mappe, Bestätigen mit R5 schickt realized', async () => {
    sessionStorage.setItem(`reziproq:bestaetigen:${token}`, session);
    serveValue();
    renderAt(page);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /^Bestätigen: Preis Leiterplatten im dritten Quartal, 24,0\sT€$/,
      }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Freigegeben von Jan-Luka von Blittersdorff für die Beziehung mit Rheintal Elektronik. Bitte prüfen Sie Rechenweg und Nachweis.',
      ),
    ).toBeTruthy();
    const circuit = screen.getByRole('region', { name: 'Rechenweg · Monatswerte' });
    expect(circuit.textContent).toMatch(/Juli.*11,95\s€ × 21\.000 Stück/);
    expect(circuit.textContent).toMatch(/Summe.*Plan 22\.300\s€.*23\.990\s€/);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Initiative ist realisiert (R5)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bestätigen' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bestätigt am 24.11.2026' }),
    ).toBeTruthy();
    expect(sent.find((entry) => entry.url.endsWith('/wert'))).toMatchObject({
      method: 'POST',
      session,
      body: { result: 'confirmed', realized: true },
    });
    expect(sessionStorage.getItem(`reziproq:bestaetigen:${token}`)).toBeNull();
  });

  it('„Etwas stimmt nicht“ geht nur mit Grund und gibt die Wirkung zurück', async () => {
    sessionStorage.setItem(`reziproq:bestaetigen:${token}`, session);
    serveValue();
    renderAt(page);
    fireEvent.click(await screen.findByRole('button', { name: 'Etwas stimmt nicht' }));
    const send = screen.getByRole('button', { name: 'Grund senden' });
    expect(send.hasAttribute('disabled')).toBe(true);
    fireEvent.change(
      screen.getByLabelText(
        'Was stimmt nicht? Der Grund geht an Sara Ost und an die Person, die freigab.',
      ),
      { target: { value: 'Menge September fehlt im Nachweis' } },
    );
    fireEvent.click(send);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Zurückgegeben am 24.11.2026' }),
    ).toBeTruthy();
    expect(sent.find((entry) => entry.url.endsWith('/wert'))?.body).toEqual({
      result: 'declined',
      reason: 'Menge September fehlt im Nachweis',
    });
  });

  it('schon in der App bestätigt: der Link zeigt nur den Stand', async () => {
    sessionStorage.setItem(`reziproq:bestaetigen:${token}`, session);
    serveValue(
      folder({
        state: 'bestaetigt',
        confirmation: { byName: 'Nina Graf', at: '2026-11-24T09:00:00.000Z', realized: false },
        can: { release: false, defer: false, confirm: false },
      }),
    );
    renderAt(page);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Bereits bestätigt von Nina Graf am 24.11.2026',
      }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Bestätigen' })).toBeNull();
  });
});
