// @vitest-environment jsdom
import type { InvitationList, PublicInvitation, SupplierDetail } from '@reziproq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actionsFor, api, renderAt, setUpApp, signedIn, tearDownApp } from '@/testing/app-harness';

// Oberflächentests zu docs/specs/LIF-01.md, Teil a: einladen auf der Team-Seite und annehmen
// ohne Login in drei Schritten.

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
const token = 'abcDEF_123-abcDEF_123-abcDEF_123-abcDEF_12';
const detail: SupplierDetail = {
  relationshipId: id,
  name: 'Rheintal Elektronik GmbH (Demo)',
  organizationName: 'Rheintal Elektronik GmbH (Demo)',
  country: 'DE',
  vatId: null,
  duns: null,
  externalRef: 'L-10001',
  notes: null,
  status: 'draft',
  createdAt: '2026-10-01T08:00:00Z',
  endedAt: null,
  spend: [],
  permissions: { edit: true, editTeam: true },
};
const invitation = (
  n: number,
  status: InvitationList['invitations'][number]['status'],
): InvitationList['invitations'][number] => ({
  id: `0190a0a0-0000-7000-8000-00000000010${n}`,
  email: `person${n}@rheintal.example`,
  name: null,
  status,
  invitedBy: 'Lena Berger',
  createdAt: '2026-11-01T08:00:00Z',
  expiresAt: '2026-11-08T08:00:00Z',
  acceptedAt: status === 'accepted' ? '2026-11-02T08:00:00Z' : null,
  teamRole: null,
  remindsToday: false,
});
const openInvitation: PublicInvitation = {
  status: 'open',
  customer: 'Test-OEM (Demo)',
  sro: 'Lena Berger',
  supplier: 'Rheintal Elektronik GmbH (Demo)',
  kamTaken: false,
  inviter: 'Lena Berger',
  teamRole: null,
  expiresAt: '2026-11-08T08:00:00Z',
};

let requests: { method: string; url: string; body: unknown }[] = [];
let list: InvitationList;
let preview: PublicInvitation | null;
let acceptStatus: number;

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.permissions = actionsFor.admin;
  requests = [];
  list = {
    invitations: [invitation(1, 'accepted'), invitation(2, 'open')],
    canInvite: true,
    suggestions: [
      {
        id: '0190a0a0-0000-7000-8000-000000000201',
        name: 'Kim Kaiser',
        email: 'kim@rheintal.example',
        function: null,
        draft: null,
      },
    ],
    ready: [],
  };
  preview = openInvitation;
  acceptStatus = 200;
  api.handle = (request) => {
    requests.push(request);
    if (request.url === `/api/suppliers/${id}`) return Response.json(detail);
    if (request.url === `/api/suppliers/${id}/team`) {
      return Response.json({
        side: 'buyer',
        members: [],
        counterpart: [],
        candidates: [],
        canEdit: true,
        sroDescription: null,
      });
    }
    if (request.url === `/api/suppliers/${id}/einladungen`) {
      if (request.method === 'POST') {
        const email = (request.body as { email: string }).email;
        if (email === 'doppelt@rheintal.example') {
          return Response.json({ code: 'already_invited' }, { status: 409 });
        }
        list = { ...list, invitations: [{ ...invitation(3, 'open'), email }, ...list.invitations] };
        return Response.json(list, { status: 201 });
      }
      return Response.json(list);
    }
    if (request.url.endsWith('/zurueckziehen')) {
      list = {
        ...list,
        invitations: list.invitations.map((entry) =>
          request.url.includes(entry.id) ? { ...entry, status: 'revoked' as const } : entry,
        ),
      };
      return Response.json(list);
    }
    if (request.url.startsWith('/api/audit')) return Response.json({ entries: [] });
    if (request.url === `/api/einladungen/${token}`) {
      return preview ? Response.json(preview) : Response.json({}, { status: 404 });
    }
    if (request.url === `/api/einladungen/${token}/annahme`) {
      return acceptStatus === 200
        ? Response.json({ next: '/start' })
        : Response.json({ code: 'x' }, { status: acceptStatus });
    }
    return undefined;
  };
});

afterEach(tearDownApp);

const teamPath = `/lieferanten/${id}/beziehung/team`;

describe('LIF-01a einladen', () => {
  it('die Team-Seite zeigt Personen des Lieferanten mit Stand; eine angenommene Einladung ist aktiv', async () => {
    renderAt(teamPath);
    const table = await screen.findByRole('table', { name: 'Personen des Lieferanten' });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]?.textContent).toContain('Aktiv');
    expect(rows[2]?.textContent).toContain('Offen');
    expect(screen.getByRole('link', { name: 'Lieferant einladen' })).toBeDefined();
  });

  it('ohne Recht gibt es weder Einladen noch Zurückziehen', async () => {
    list = { ...list, canInvite: false, suggestions: [] };
    renderAt(teamPath);
    await screen.findByRole('table', { name: 'Personen des Lieferanten' });
    expect(screen.queryByRole('link', { name: 'Lieferant einladen' })).toBeNull();
    expect(screen.queryByRole('button', { name: /zurückziehen/ })).toBeNull();
  });

  it('eine offene Einladung lässt sich zurückziehen', async () => {
    renderAt(teamPath);
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Einladung an person2@rheintal.example zurückziehen',
      }),
    );
    expect(await screen.findByText('Die Einladung ist zurückgezogen.')).toBeDefined();
    expect(requests.some((request) => request.url.endsWith('/zurueckziehen'))).toBe(true);
  });

  it('K2-f.4 (E-K2-47): „Lieferant einladen“ führt ins Profil-Blatt, Team', async () => {
    renderAt(teamPath);
    const link = await screen.findByRole('link', { name: 'Lieferant einladen' });
    expect(link.getAttribute('href')).toBe(`/beziehungen/${id}/profil#team`);
  });
});

describe('LIF-01a annehmen ohne Login', () => {
  beforeEach(() => {
    auth.state = { ...signedIn, isAuthenticated: false, user: null };
  });

  it('T5-13: L5-Einladung (E-K2-49): ein Schritt mit Name und vorgeschlagener Rolle, dann der Passkey', async () => {
    preview = { ...openInvitation, teamRole: 'member', inviter: 'Sara Ost' };
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    renderAt(`/einladung/${token}`);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Eure gemeinsame Akte mit Test-OEM (Demo)',
      }),
    ).toBeDefined();
    expect(
      screen.getByText(
        'Sara Ost lädt Rheintal Elektronik GmbH (Demo) ein, die Zusammenarbeit an einem Ort zu führen.',
      ),
    ).toBeDefined();
    expect(screen.getByText('Schritt 1 von 2')).toBeDefined();
    // Vom Einladenden vorgeschlagen, änderbar
    expect(screen.getByRole('radio', { name: 'Mitglied' })).toHaveProperty('checked', true);
    expect(screen.getByText('von Sara Ost vorgeschlagen, du kannst sie ändern')).toBeDefined();
    expect(screen.getByText('Was du bekommst')).toBeDefined();
    expect(screen.getByText('Was Test-OEM (Demo) nie sieht')).toBeDefined();
    expect(
      screen.getByText('Der Link gilt bis 08.11. · Danach öffnet sich die Akte direkt.'),
    ).toBeDefined();
    // Ohne Namen geht es nicht weiter
    fireEvent.click(screen.getByRole('button', { name: 'Weiter zum Passkey' }));
    expect(
      await screen.findByText('Bitte deinen Namen eingeben (mindestens zwei Zeichen).'),
    ).toBeDefined();
    expect(requests.some((request) => request.url.endsWith('/annahme'))).toBe(false);
    fireEvent.change(screen.getByRole('textbox', { name: 'Dein Name' }), {
      target: { value: 'Kim Kaiser' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Sponsor' }));
    fireEvent.click(screen.getByRole('button', { name: 'Weiter zum Passkey' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/start'));
    expect(requests.find((request) => request.url.endsWith('/annahme'))?.body).toEqual({
      name: 'Kim Kaiser',
      teamRole: 'sponsor',
      locale: 'de',
    });
  });

  it('ohne Vorschlag muss die Person die Rolle wählen; Key Account ist vergeben', async () => {
    preview = { ...openInvitation, kamTaken: true };
    renderAt(`/einladung/${token}`);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Dein Name' }), {
      target: { value: 'Kim Kaiser' },
    });
    expect(screen.getByRole('radio', { name: 'Key Account' })).toHaveProperty('disabled', true);
    expect(screen.getByText('Key Account gibt es bei dieser Beziehung schon.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Weiter zum Passkey' }));
    expect(await screen.findByText('Wähle deine Rolle.')).toBeDefined();
  });

  it('die früheren Schritte …/name und …/passkey führen auf die eine Seite', async () => {
    for (const step of ['name', 'passkey']) {
      const router = renderAt(`/einladung/${token}/${step}`);
      await waitFor(() => expect(router.state.location.pathname).toBe(`/einladung/${token}`));
      router.history.destroy?.();
    }
  });

  it.each([
    ['expired', 'Der Link ist abgelaufen'],
    ['used', 'Diese Einladung ist schon angenommen'],
    ['revoked', 'Diese Einladung gilt nicht mehr'],
  ] as const)('ein Link mit Stand %s zeigt einen klaren Hinweis', async (status, title) => {
    preview = { ...openInvitation, status };
    renderAt(`/einladung/${token}`);
    expect(await screen.findByText(title)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Weiter zum Passkey' })).toBeNull();
  });

  it('ein unbekannter Link zeigt einen Hinweis statt eines Fehlers', async () => {
    preview = null;
    renderAt(`/einladung/${token}`);
    expect(await screen.findByText('Diesen Link kennen wir nicht')).toBeDefined();
  });

  it('scheitert die Annahme, bleibt die Person auf der Seite und sieht den Grund', async () => {
    acceptStatus = 503;
    preview = { ...openInvitation, teamRole: 'member' };
    renderAt(`/einladung/${token}`);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Dein Name' }), {
      target: { value: 'Kim Kaiser' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Weiter zum Passkey' }));
    expect(
      await screen.findByText(
        'Die Annahme ist hier noch nicht eingerichtet. Bitte versuche es später.',
      ),
    ).toBeDefined();
  });
});
