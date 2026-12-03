// @vitest-environment jsdom

import type {
  ControllingSetting,
  FrictionRates,
  OverviewInsight,
  ValueReportSetting,
} from '@reziproq/shared';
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

// WK-01 (K4-c.6, E-K4-12, E-K4-19): Einstellungen „Wert“ mit Jahresziel und Empfänger Controlling.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const overview = (goal: number | null, canSetGoal = true): OverviewInsight => ({
  fiscalYear: 2026,
  currency: 'EUR',
  securedEbitCents: 412_000_00,
  goalEbitCents: goal,
  canSetGoal,
  focusTotal: 6,
  focusWithApprovedJbp: 5,
  inProgress: { lowCents: 0, highCents: 0 },
  cashCents: 120_000_00,
});

let goal: number | null;
let rates: FrictionRates;
let controlling: ControllingSetting;
let report: ValueReportSetting;
let sent: { method: string; url: string; body: unknown }[];

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  sent = [];
  goal = 600_000_00;
  rates = {
    canEdit: true,
    rates: [
      {
        kind: 'eilabruf',
        version: 1,
        lowCents: 304_400,
        highCents: 434_800,
        source: 'Branchenwerte Eilfertigung Leiterplatten 2025',
        changedByName: 'Reziproq, Startwert',
        changedAt: '2026-01-05T08:00:00.000Z',
      },
    ],
  };
  controlling = {
    contact: { name: 'Nina Graf', email: 'nina-graf@hollmann.example' },
    canEdit: true,
  };
  report = {
    recipient: { userId: 'hollmann-mara-weiss', name: 'Mara Weiß' },
    people: [
      { userId: 'hollmann-jan-luka', name: 'Jan-Luka von Blittersdorff' },
      { userId: 'hollmann-mara-weiss', name: 'Mara Weiß' },
    ],
    canEdit: true,
  };
  api.me = { ...anna, orgRole: 'admin' };
  api.permissions = actionsFor.admin;
  api.handle = (request) => {
    if (request.url.startsWith('/api/uebersicht') && request.method === 'GET') {
      return Response.json(overview(goal));
    }
    if (request.url === '/api/uebersicht/ziel') {
      sent.push(request);
      goal = (request.body as { amountCents: number }).amountCents;
      return new Response(null, { status: 204 });
    }
    if (request.url === '/api/einstellungen/wert/reibung') {
      if (request.method === 'POST') {
        sent.push(request);
        const body = request.body as { lowCents: number; highCents: number; source: string };
        rates = {
          ...rates,
          rates: rates.rates.map((rate) =>
            rate.kind === 'eilabruf' ? { ...rate, ...body, version: rate.version + 1 } : rate,
          ),
        };
      }
      return Response.json(rates);
    }
    // K4-f.2 (WB-01, E-K4-32): Empfänger des Wertberichts
    if (request.url === '/api/einstellungen/wert/bericht') {
      if (request.method === 'PUT') {
        sent.push(request);
        const userId = (request.body as { userId: string | null }).userId;
        report = {
          ...report,
          recipient: report.people.find((person) => person.userId === userId) ?? null,
        };
      }
      return Response.json(report);
    }
    if (request.url === '/api/einstellungen/wert/controlling') {
      if (request.method === 'PUT') {
        sent.push(request);
        controlling = {
          contact: (request.body as { contact: ControllingSetting['contact'] }).contact,
          canEdit: true,
        };
      }
      return Response.json(controlling);
    }
    return undefined;
  };
});

afterEach(tearDownApp);

describe('WK-01 Einstellungen „Wert“', () => {
  it('K4-f.2 (WB-01, E-K4-32): Empfänger Wertbericht ist eine Person der Organisation', async () => {
    renderAt('/einstellungen/wert');
    const section = await screen.findByRole('region', { name: 'Empfänger Wertbericht' });
    const select = within(section).getByLabelText('Person') as HTMLSelectElement;
    expect(select.value).toBe('hollmann-mara-weiss');
    fireEvent.change(select, { target: { value: 'hollmann-jan-luka' } });
    fireEvent.click(within(section).getByRole('button', { name: 'Speichern' }));
    await waitFor(() =>
      expect(sent.at(-1)).toMatchObject({
        url: '/api/einstellungen/wert/bericht',
        body: { userId: 'hollmann-jan-luka' },
      }),
    );
    expect(await within(section).findByText('Empfänger Wertbericht gespeichert.')).toBeDefined();
  });

  it('Jahresziel ändern: Betrag in Euro, gespeichert in Cent für das Geschäftsjahr', async () => {
    renderAt('/einstellungen/wert');
    const section = await screen.findByRole('region', { name: 'Jahresziel EBIT 2026' });
    expect(section.textContent).toMatch(/600\.000\s€/);
    fireEvent.click(within(section).getByRole('button', { name: 'Ziel ändern' }));
    const form = screen.getByRole('form', { name: 'Jahresziel EBIT 2026 in Euro' });
    fireEvent.change(within(form).getByLabelText('Jahresziel EBIT 2026 in Euro'), {
      target: { value: '650000' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Speichern' }));
    await waitFor(() =>
      expect(sent[0]).toMatchObject({
        method: 'PUT',
        url: '/api/uebersicht/ziel',
        body: { year: 2026, amountCents: 650_000_00 },
      }),
    );
    expect(await screen.findByText('Jahresziel gespeichert.')).toBeDefined();
  });

  it('Empfänger Controlling: Name und gültige Mail, sonst ein Hinweis', async () => {
    renderAt('/einstellungen/wert');
    const section = await screen.findByRole('region', { name: 'Empfänger Controlling' });
    const name = within(section).getByLabelText('Name');
    expect(name).toHaveProperty('value', 'Nina Graf');
    fireEvent.change(name, { target: { value: 'Carla Conrad' } });
    fireEvent.change(within(section).getByLabelText('Mail'), { target: { value: 'carla' } });
    fireEvent.click(within(section).getByRole('button', { name: 'Speichern' }));
    expect(
      await within(section).findByText(
        'Bitte Name und eine gültige Mail angeben, oder beides leeren.',
      ),
    ).toBeDefined();
    expect(sent).toEqual([]);
    fireEvent.change(within(section).getByLabelText('Mail'), {
      target: { value: 'carla-conrad@hollmann.example' },
    });
    fireEvent.click(within(section).getByRole('button', { name: 'Speichern' }));
    await waitFor(() =>
      expect(sent[0]).toMatchObject({
        method: 'PUT',
        url: '/api/einstellungen/wert/controlling',
        body: { contact: { name: 'Carla Conrad', email: 'carla-conrad@hollmann.example' } },
      }),
    );
    expect(await screen.findByText('Empfänger Controlling gespeichert.')).toBeDefined();
  });

  it('K4-d.3b (E-K4-3): Kostensatz ändern legt eine neue Version an', async () => {
    renderAt('/einstellungen/wert');
    const section = await screen.findByRole('region', { name: 'Kostensätze der Reibung' });
    expect(section.textContent).toMatch(/Eilabruf/);
    expect(section.textContent).toMatch(/Version 1/);
    fireEvent.click(within(section).getByRole('button', { name: 'Ändern' }));
    const form = within(section).getByRole('form', { name: 'Eilabruf' });
    fireEvent.change(within(form).getByLabelText('Von (Euro)'), { target: { value: '3100' } });
    fireEvent.change(within(form).getByLabelText('Bis (Euro)'), { target: { value: '4400' } });
    fireEvent.change(within(form).getByLabelText('Grundlage'), {
      target: { value: 'Angabe von Rheintal' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Als neue Version speichern' }));
    await waitFor(() =>
      expect(sent[0]).toMatchObject({
        method: 'POST',
        url: '/api/einstellungen/wert/reibung',
        body: {
          kind: 'eilabruf',
          lowCents: 310_000,
          highCents: 440_000,
          source: 'Angabe von Rheintal',
        },
      }),
    );
    expect(await within(section).findByText(/Version 2/)).toBeDefined();
  });

  it('ohne Recht zum Ändern nur der Stand', async () => {
    controlling = { ...controlling, canEdit: false };
    api.handle = (
      (own) => (request: Parameters<NonNullable<typeof api.handle>>[0]) =>
        request.url.startsWith('/api/uebersicht') && request.method === 'GET'
          ? Response.json(overview(goal, false))
          : own?.(request)
    )(api.handle);
    renderAt('/einstellungen/wert');
    const section = await screen.findByRole('region', { name: 'Empfänger Controlling' });
    expect(within(section).getByText('Nina Graf')).toBeDefined();
    expect(within(section).queryByRole('button', { name: 'Speichern' })).toBeNull();
    expect(screen.getByText('Das Jahresziel legen Admins und Leads fest.')).toBeDefined();
  });
});
