// @vitest-environment jsdom

import type { ValueFolder } from '@reziproq/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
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

// WK-01 (K4-c.3) in der Oberfläche: Mappe „Wirkung freigeben“. Das Controlling bestätigt in derselben
// Mappe, R5 nur mit „Initiative ist realisiert“ (E-K4-14, E-K4-15); „Etwas stimmt nicht“ braucht einen
// Grund; bestätigt zeigt die Mappe den Stand ohne Aktion; ohne Recht ein Hinweis.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const id = '0190a0a0-0000-7000-8000-000000000001';
const folder = (patch: Partial<ValueFolder> = {}): ValueFolder => ({
  id,
  relationshipId: '0190a0a0-0000-7000-8000-000000000002',
  relationshipName: 'Rheintal Elektronik',
  initiativeId: '0190a0a0-0000-7000-8000-000000000003',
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

let sent: { method: string; url: string; body: unknown }[];
let current: ValueFolder;

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  sent = [];
  current = folder();
  api.me = { ...anna, orgRole: 'member' };
  api.permissions = [...actionsFor.member, 'wirkung.freigeben'];
  api.handle = (request) => {
    if (!request.url.startsWith(`/api/mappe/wert/${id}`)) return undefined;
    if (request.method !== 'GET') {
      sent.push(request);
      const body = request.body as { result?: string; realized?: boolean };
      current =
        body.result === 'confirmed'
          ? folder({
              state: 'bestaetigt',
              confirmation: {
                byName: 'Nina Graf',
                at: '2026-11-24T09:00:00.000Z',
                realized: body.realized ?? false,
              },
              securedNowCents: 435_990_00,
              can: { release: false, defer: false, confirm: false },
            })
          : folder({
              state: 'in_pruefung',
              release: null,
              can: { release: false, defer: false, confirm: false },
            });
    }
    return Response.json(current);
  };
});

afterEach(tearDownApp);

describe('WK-01 Mappe „Wirkung freigeben“', () => {
  it('Controlling: Bestätigen mit „Initiative ist realisiert (R5)“, danach bestätigt ohne Aktion', async () => {
    renderAt(`/mappe/wert/${id}`);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Wirkung „Preis Leiterplatten“ Juli bis September beim Controlling',
      }),
    ).toBeDefined();
    expect(
      screen.getByText('Als Nächstes · freigegeben von Jan-Luka von Blittersdorff'),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Initiative ist realisiert (R5)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bestätigen' }));
    await waitFor(() =>
      expect(sent[0]).toMatchObject({
        method: 'POST',
        url: `/api/mappe/wert/${id}/bestaetigen`,
        body: { result: 'confirmed', realized: true },
      }),
    );
    expect(await screen.findByText('Bestätigt. Der Wert zählt jetzt als gesichert.')).toBeDefined();
    expect(screen.getByText(/Nina Graf am 24\.11\.2026 · R5 realisiert/)).toBeDefined();
    expect(document.querySelector('[data-slot="next-step"]')).toBeNull();
  });

  it('„Etwas stimmt nicht“ geht nur mit Grund', async () => {
    renderAt(`/mappe/wert/${id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Etwas stimmt nicht' }));
    const send = screen.getByRole('button', { name: 'Grund senden' });
    expect(send).toHaveProperty('disabled', true);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Menge September fehlt' } });
    fireEvent.click(send);
    await waitFor(() =>
      expect(sent[0]?.body).toEqual({ result: 'declined', reason: 'Menge September fehlt' }),
    );
  });

  it('K4-c.5 (E-K4-18): über die Anfrage geöffnet, gilt danach die Adresse der Buchung', async () => {
    const request = '0190a0a0-0000-7000-8000-000000000009';
    const handle = api.handle;
    api.handle = (call) =>
      call.url === `/api/mappe/wert/${request}` ? Response.json(current) : handle?.(call);
    const router = renderAt(`/mappe/wert/${request}`);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/mappe/wert/${id}`));
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Wirkung „Preis Leiterplatten“ Juli bis September beim Controlling',
      }),
    ).toBeDefined();
  });

  it('ohne Recht ein Hinweis statt der Mappe', async () => {
    api.handle = (request) =>
      request.url.startsWith('/api/mappe/wert/')
        ? Response.json({ statusCode: 403, code: 'keine_berechtigung' }, { status: 403 })
        : undefined;
    renderAt(`/mappe/wert/${id}`);
    expect(await screen.findByText('Kein Zugriff auf diese Mappe')).toBeDefined();
  });
});
