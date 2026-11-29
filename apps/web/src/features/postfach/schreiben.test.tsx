// @vitest-environment jsdom
import type { ComposeOptions } from '@reziproq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { akteCounterpartSample } from '@/testing/akte-counterpart-sample';
import { aktePrivateSample } from '@/testing/akte-private-sample';
import { akteSheetsRelationship, akteSheetsSample } from '@/testing/akte-sheets-sample';
import { api, renderAt, setUpApp, signedIn, tearDownApp } from '@/testing/app-harness';

// K2-d.6b (AK-01, KN-41): Blatt „Schreiben“ über der Akte. Reziproq entwirft, ein Mensch passt an
// und gibt frei; gesendet wird mit Token (T2-07) im Namen der Person, danach in den Verlauf.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const id = akteSheetsRelationship;
const base = `/api/postfach/schreiben/${id}`;
const mailId = '0190a0a0-0000-7000-8000-0000000f0001';
const token = '0190a0a0-0000-7000-8000-0000000f0002';
let options: ComposeOptions;
let sent: { method: string; url: string; body: unknown }[];

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.akteSheets = akteSheetsSample();
  api.aktePrivate = aktePrivateSample();
  api.akteCounterpart = akteCounterpartSample();
  sent = [];
  options = {
    relationship: { id, name: 'Rheintal Elektronik' },
    ownOrganization: 'Hollmann Antriebe',
    recipients: [
      { name: 'Kim Kaiser', email: 'kim@rheintal.example' },
      { name: 'Nils Ott', email: 'nils@rheintal.example' },
    ],
    openCommitments: 2,
    canSend: true,
  };
  api.handle = (request) => {
    if (!request.url.startsWith(base)) return undefined;
    sent.push(request);
    const rest = request.url.slice(base.length);
    if (request.method === 'GET') return Response.json(options);
    if (rest === '/entwurf') {
      const body = request.body as { purpose: string; to: string };
      const name = body.to.startsWith('nils') ? 'Nils Ott' : 'Kim Kaiser';
      return Response.json(
        body.purpose === 'zusagen'
          ? {
              to: body.to,
              toName: name,
              subject: 'Offene Zusagen Rheintal Elektronik und Hollmann Antriebe',
              text: `Guten Tag ${name},\n\nkurz zum Stand der offenen Zusagen von Rheintal Elektronik:\n- 8D-Bericht Charge 4711 bis Fr 27.11. (Nils Ott)\n\nWie ist der Stand? Eine kurze Rückmeldung genügt.\n\nViele Grüße\nJan-Luka`,
              sources: [{ key: 'c1', label: '8D-Bericht Charge 4711' }],
            }
          : {
              to: body.to,
              toName: name,
              subject: '',
              text: `Guten Tag ${name},\n\n\n\nViele Grüße\nJan-Luka`,
              sources: [],
            },
      );
    }
    if (rest === '/freigabe-token') return Response.json({ send: token });
    if (rest === '/senden') {
      return Response.json({
        mailId,
        to: (request.body as { to: string }).to,
        href: `/beziehungen/${id}?sicht=privat#mail-${mailId}`,
      });
    }
    return undefined;
  };
});
afterEach(tearDownApp);

describe('AK-01 Blatt Schreiben (K2-d.6b)', () => {
  it('Entwurf mit Quellen, Empfänger wechseln, anpassen, freigeben und senden mit Token, dann in den Verlauf', async () => {
    const router = renderAt(`/beziehungen/${id}/schreiben`);
    const sheet = await screen.findByRole('dialog', { name: 'Mail an Rheintal Elektronik' });
    const subject = (await within(sheet).findByLabelText('Betreff')) as HTMLInputElement;
    await waitFor(() =>
      expect(subject.value).toBe('Offene Zusagen Rheintal Elektronik und Hollmann Antriebe'),
    );
    expect(within(sheet).getByText('Entwurf von Reziproq')).toBeTruthy();
    expect(within(sheet).getByText('8D-Bericht Charge 4711')).toBeTruthy();
    // Anderer Empfänger: neuer Entwurf mit seiner Anrede
    fireEvent.change(within(sheet).getByLabelText('An'), {
      target: { value: 'nils@rheintal.example' },
    });
    await waitFor(async () =>
      expect(
        ((await within(sheet).findByLabelText('Text')) as HTMLTextAreaElement).value.startsWith(
          'Guten Tag Nils Ott,',
        ),
      ).toBe(true),
    );
    const text = within(sheet).getByLabelText('Text') as HTMLTextAreaElement;
    fireEvent.change(within(sheet).getByLabelText('Betreff'), {
      target: { value: '8D-Bericht Charge 4711' },
    });
    expect(
      within(sheet).getByText(
        'Geht in deinem Namen an nils@rheintal.example; Antworten kommen zu dir. Danach steht die Mail im Verlauf.',
      ),
    ).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Freigeben und senden' }));
    await waitFor(() => expect(router.state.location.hash).toBe(`mail-${mailId}`));
    const posts = sent.filter((request) => request.method === 'POST');
    expect(posts.map((request) => request.url.slice(base.length)).slice(-2)).toEqual([
      '/freigabe-token',
      '/senden',
    ]);
    expect(posts.at(-1)?.body).toEqual({
      to: 'nils@rheintal.example',
      subject: '8D-Bericht Charge 4711',
      text: text.value.trim(),
      token,
    });
    expect(screen.queryByRole('dialog', { name: 'Mail an Rheintal Elektronik' })).toBeNull();
  });

  it('„Eigene Nachricht“: ohne Betreff geht nichts raus', async () => {
    renderAt(`/beziehungen/${id}/schreiben`);
    const sheet = await screen.findByRole('dialog', { name: 'Mail an Rheintal Elektronik' });
    fireEvent.click(await within(sheet).findByRole('radio', { name: 'Eigene Nachricht' }));
    await waitFor(() =>
      expect((within(sheet).getByLabelText('Betreff') as HTMLInputElement).value).toBe(''),
    );
    expect(within(sheet).getByText('Ohne Betreff geht nichts raus.')).toBeTruthy();
    expect(
      within(sheet).getByRole('button', { name: 'Freigeben und senden' }).hasAttribute('disabled'),
    ).toBe(true);
  });

  it('ohne Ansprechpartner mit Adresse: leerer Zustand mit dem Weg zum Profil', async () => {
    options = { ...options, recipients: [], openCommitments: 0 };
    renderAt(`/beziehungen/${id}/schreiben`);
    const sheet = await screen.findByRole('dialog', { name: 'Mail an Rheintal Elektronik' });
    expect(await within(sheet).findByText('Noch kein Ansprechpartner mit Adresse')).toBeTruthy();
    expect(within(sheet).getByRole('link', { name: 'Zum Profil' })).toBeTruthy();
  });

  it('K2-d.7b „Doch eine Mail“: ?an= wählt den Empfänger vor, der Entwurf hält Zusagen nach', async () => {
    renderAt(`/beziehungen/${id}/schreiben?an=nils%40rheintal.example`);
    const sheet = await screen.findByRole('dialog', { name: 'Mail an Rheintal Elektronik' });
    await waitFor(() =>
      expect((within(sheet).getByLabelText('An') as HTMLSelectElement).value).toBe(
        'nils@rheintal.example',
      ),
    );
    await waitFor(() =>
      expect(
        (within(sheet).getByLabelText('Text') as HTMLTextAreaElement).value.startsWith(
          'Guten Tag Nils Ott,',
        ),
      ).toBe(true),
    );
    expect(
      sent.some(
        (request) =>
          request.url === `${base}/entwurf` &&
          (request.body as { purpose: string; to: string }).to === 'nils@rheintal.example' &&
          (request.body as { purpose: string }).purpose === 'zusagen',
      ),
    ).toBe(true);
  });

  it('Kopf der Akte: „Schreiben“ öffnet das Blatt in der Sicht dahinter', async () => {
    renderAt(`/beziehungen/${id}?sicht=privat`);
    const action = await screen.findByRole('link', { name: 'Schreiben' });
    expect(action.getAttribute('href')).toBe(`/beziehungen/${id}/schreiben?sicht=privat`);
  });
});
