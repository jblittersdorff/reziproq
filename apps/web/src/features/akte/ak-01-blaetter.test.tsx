// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { akteCounterpartSample } from '@/testing/akte-counterpart-sample';
import { aktePrivateSample } from '@/testing/akte-private-sample';
import {
  type AkteSheetsSample,
  akteSheetsKpi,
  akteSheetsRelationship,
  akteSheetsSample,
} from '@/testing/akte-sheets-sample';
import { api, renderAt, setUpApp, signedIn, tearDownApp } from '@/testing/app-harness';

// AK-01 (K2-c.5): Blätter über der Akte (E-K0-01: 620 px von rechts, Esc schließt, mobil volle
// Seite): Profil nach der Vorlage K2-Profil, Spielregeln und Kennzahl-Verlauf (E-K4-4) nach Regeln.
// Die Akte bleibt dahinter in derselben Sicht.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

let sheets: AkteSheetsSample;
beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  sheets = akteSheetsSample();
  api.akteSheets = sheets;
  api.aktePrivate = aktePrivateSample();
  const counterpart = akteCounterpartSample();
  counterpart.team.members = [
    { userId: 'jan', name: 'Jan-Luka', teamRole: 'sro', function: null, visibility: 'shared' },
    { userId: 'ida', name: 'Ida Roth', teamRole: 'member', function: null, visibility: 'internal' },
    {
      userId: 'max',
      name: 'Max Klein',
      teamRole: 'viewer',
      function: null,
      visibility: 'internal',
    },
  ];
  api.akteCounterpart = counterpart;
});
afterEach(tearDownApp);

const id = akteSheetsRelationship;
const akte = `/beziehungen/${id}`;
/** Text ohne geschützte Leerzeichen, die Intl zwischen Betrag und Währung setzt */
const plain = (value: string | null | undefined) => (value ?? '').replace(/[  ]/g, ' ');
const sheet = (name: string) => screen.findByRole('dialog', { name });

describe('AK-01 Blatt Profil (Vorlage K2-Profil)', () => {
  it('T2-I10: Das Wichtigste: Wachstum und Rang nach Spend, Spend zum Vorjahr und fehlender Draht', async () => {
    renderAt(`${akte}/profil`);
    const profile = await sheet('Profil');
    expect(
      await within(profile).findByText('Rheintal Elektronik GmbH · Stammdaten aus dem Import'),
    ).toBeTruthy();
    await waitFor(() =>
      expect(plain(profile.textContent)).toContain(
        'Rheintal Elektronik wächst seit 2022 jedes Jahr und ist mit 4,2 Mio. € euer größter Lieferant.',
      ),
    );
    expect(plain(profile.textContent)).toContain('GutSpend +8 % zum Vorjahr');
    await waitFor(() =>
      expect(profile.textContent).toContain(
        'LückeZu Kim Kaiser und Nils Ott fehlt der direkte Draht',
      ),
    );
    expect(
      within(profile)
        .getByRole('link', { name: /fehlt der direkte Draht/ })
        .getAttribute('href'),
    ).toBe(`${akte}?sicht=privat#netz`);
  });

  it('T2-I11, T2-I25: Stammdaten, Spend je Jahr, Kontakte, Team beider Seiten, Bearbeiten und Import', async () => {
    renderAt(`${akte}/profil`);
    const profile = await sheet('Profil');
    const master = await within(profile).findByRole('region', { name: 'Stammdaten' });
    expect(master.textContent).toContain(
      'Rheintal Elektronik GmbHDeutschland · USt-IdNr. DE123456789 · DUNS 31-456-7890',
    );
    await waitFor(() =>
      expect(master.textContent).toContain(
        'WarengruppenLeiterplatten (Haupt) · Bestückte Baugruppen',
      ),
    );
    expect(master.textContent).toContain('Business UnitsAntriebe · Sensorik');
    expect(master.textContent).toContain('Externe Nummer K-10442in Reziproq seit 01.10.2026');
    const spend = within(profile).getByRole('region', { name: 'Spend je Jahr' });
    await waitFor(() =>
      expect([...spend.querySelectorAll('b')].map((year) => year.textContent)).toEqual([
        '2023',
        '2024',
        '2025',
        '2026',
      ]),
    );
    expect(plain(spend.textContent)).toContain('20264,2 Mio. €');
    const contacts = await within(profile).findByRole('region', {
      name: 'Kontakte bei Rheintal Elektronik · 3',
    });
    expect(contacts.textContent).toContain(
      'Kim KaiserGeschäftsführerin · kim-kaiser@rheintal.example',
    );
    const team = within(profile).getByRole('region', { name: 'Team in Reziproq' });
    await waitFor(() =>
      expect(team.textContent).toContain(
        'Euer Team · 3Jan-Luka (SRO), Ida Roth, Max Klein (Leser) · Rollen sieht nur ihr',
      ),
    );
    expect(team.textContent).toContain('Kim KaiserSponsor bei Rheintal Elektronikaktiv');
    // K2-f.4 (Vorlage K2-Profil): je Person, mit Entwurf oder „Einladen“
    expect(team.textContent).toContain('Nils Ott einladen');
    expect(team.textContent).toContain('Tom Weber');
    expect(within(profile).getByRole('link', { name: 'Bearbeiten' }).getAttribute('href')).toBe(
      `/lieferanten/${id}/strategie/profil/bearbeiten`,
    );
    expect(within(profile).getByRole('link', { name: 'Import öffnen' }).getAttribute('href')).toBe(
      '/lieferanten/importieren',
    );
  });

  it('T2-I24, E-K2-47, E-K2-48: Team je Person, Einladen als Entwurf, Senden mit Token', async () => {
    const counterpart = api.akteCounterpart;
    if (!counterpart) throw new Error('Beispiel fehlt');
    const draftId = '0190a0a0-0000-7000-8000-000000000990';
    counterpart.invitations.ready = [
      {
        draftId: '0190a0a0-0000-7000-8000-000000000991',
        contactId: '0190a0a0-0000-7000-8000-000000000992',
        name: 'Mia Kuhn',
        email: 'mia-kuhn@rheintal.example',
        function: 'Werksleitung',
        teamRole: 'member',
        validUntil: '2026-11-30',
        mail: {
          subject: 'Einladung zur Zusammenarbeit: Hollmann Antriebe',
          text: 'Hallo Mia,\n\nJan-Luka von Hollmann Antriebe lädt dich ein.\n\n‹persönlicher Link›',
        },
        acceptedBy: 'Anna Schmidt',
      },
    ];
    const calls: string[] = [];
    api.handle = (request) => {
      if (request.url.endsWith('/einladungen/vorbereiten')) {
        calls.push(`vorbereiten ${(request.body as { contactId: string }).contactId}`);
        return Response.json({ draftId });
      }
      if (request.url.endsWith('/einladungen/senden-token')) {
        calls.push('token');
        return Response.json({ send: '0190a0a0-0000-7000-8000-000000000993' });
      }
      if (request.url.endsWith('/einladungen/senden')) {
        calls.push('senden');
        counterpart.invitations.ready = [];
        return Response.json(counterpart.invitations);
      }
      return undefined;
    };
    const router = renderAt(`${akte}/profil`);
    const profile = await sheet('Profil');
    const team = await within(profile).findByRole('region', { name: 'Team in Reziproq' });
    await waitFor(() =>
      expect(team.textContent).toContain(
        'Lea BrandtEinladung läuft am 24.11. ab · Reziproq erinnert heuteeingeladen',
      ),
    );
    expect(team.textContent).toContain(
      'Mia KuhnEinladung liegt bereit · Mitglied · senden im Profilbereit',
    );
    const nils = within(team).getByRole('link', { name: /Nils Ott einladen/ });
    expect(nils.textContent).toContain(
      'Einladung von Anna Schmidt als Entwurf · sieht danach Gemeinsam, nie Nur für dichEntwurf',
    );
    expect(nils.getAttribute('href')).toMatch(/^\/kurz-pruefen\?entwurf=/);
    // Als Nächstes: senden, darunter die Mail mit Platzhalter statt Link
    expect(
      await within(profile).findByRole('heading', { name: 'Einladung an Mia Kuhn senden' }),
    ).toBeTruthy();
    expect(profile.textContent).toContain('‹persönlicher Link›');
    fireEvent.click(within(profile).getByRole('button', { name: 'Senden' }));
    expect(await within(profile).findByText('Gesendet: Mia Kuhn ist eingeladen.')).toBeTruthy();
    expect(calls).toEqual(['token', 'senden']);
    // Einladen am Ansprechpartner: Reziproq schreibt den Entwurf, er öffnet sich in Kurz prüfen
    fireEvent.click(within(team).getByRole('button', { name: 'Tom Weber einladen' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/kurz-pruefen'));
    expect(router.state.location.search).toEqual({ entwurf: draftId });
    expect(calls[2]).toMatch(/^vorbereiten /);
  });

  it('MD-01 (K2-g.2, Vorlage K2-Profil): Zeile „Mandat für …“ mit „bestätigen“ führt zur Seite Mandat', async () => {
    api.handle = (request) =>
      request.url === `/api/beziehungen/${id}/mandat`
        ? Response.json({
            relationshipId: id,
            supplier: 'Rheintal Elektronik',
            required: true,
            lead: 'Sara Ost',
            current: null,
            draft: {
              id: '0190a0a0-0000-7000-8000-000000000980',
              version: 1,
              status: 'draft',
              goals: [],
              limits: [],
              caps: {},
              sources: [],
              derivedAt: null,
              createdBy: 'Reziproq',
              createdAt: '2026-11-20T05:00:00.000Z',
              confirmedBy: null,
              confirmedAt: null,
            },
            canConfirm: true,
            tasks: [],
          })
        : undefined;
    renderAt(`${akte}/profil`);
    const profile = await sheet('Profil');
    const row = await within(profile).findByRole('link', {
      name: /Mandat für Rheintal Elektronik/,
    });
    expect(row.textContent).toContain('Ziel, Grenzen und was Reziproq hier selbst tutbestätigen');
    expect(row.getAttribute('href')).toBe(`/beziehungen/${id}/mandat`);
  });

  it('„···“ öffnet das Profil über derselben Sicht; Schließen und Esc führen in sie zurück', async () => {
    const router = renderAt(`${akte}?sicht=privat`);
    await screen.findByRole('heading', { level: 1, name: 'Rheintal Elektronik' });
    const more = screen.getByRole('link', { name: 'Profil, Team und Mandat' });
    expect(more.getAttribute('href')).toBe(`${akte}/profil?sicht=privat`);
    fireEvent.click(more);
    const profile = await sheet('Profil');
    expect(router.state.location.pathname).toBe(`${akte}/profil`);
    fireEvent.click(within(profile).getByRole('button', { name: 'Schließen' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(akte));
    expect(router.state.location.search).toMatchObject({ sicht: 'privat' });
    expect(screen.queryByRole('dialog', { name: 'Profil' })).toBeNull();
    // Esc löst am Dialog „cancel“ aus
    fireEvent.click(screen.getByRole('link', { name: 'Profil, Team und Mandat' }));
    fireEvent(await sheet('Profil'), new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(router.state.location.pathname).toBe(akte));
  });
});

describe('AK-01 Blatt Spielregeln', () => {
  it('T2-I27: Rechte und Pflichten von Rheintal mit Gruppe und Takt, Formate, geteilt am', async () => {
    renderAt(`${akte}/spielregeln`);
    const rules = await sheet('Spielregeln');
    expect(
      await within(rules).findByText('„Strategisch“ · Version 1 · geteilt am 15.10.2026'),
    ).toBeTruthy();
    expect(rules.textContent).toContain('Hohes Versorgungsrisiko und hoher Wertbeitrag');
    const rights = within(rules).getByRole('region', { name: 'Rechte von Rheintal Elektronik' });
    await waitFor(() => expect(rights.textContent).toContain('Prognosen 12 Monate im Voraus'));
    expect(rights.textContent).toContain('Zusammenarbeit');
    const duties = within(rules).getByRole('region', { name: 'Pflichten von Rheintal Elektronik' });
    expect(duties.textContent).toContain(
      'Kapazität jedes Quartal meldenquartalsweise · Beschreibung Kapazität jedes Quartal melden',
    );
    expect(duties.textContent).toContain('Kostenstruktur offenlegenlaufend');
    const formats = within(rules).getByRole('region', { name: 'Formate' });
    expect(formats.textContent).toContain('Qualitätquartalsweise · Fachebene');
    expect(within(rules).getByRole('link', { name: 'Bearbeiten' }).getAttribute('href')).toBe(
      `/lieferanten/${id}/beziehung/spielregeln/bearbeiten`,
    );
    expect(within(rules).queryByRole('link', { name: 'Änderungen teilen' })).toBeNull();
  });

  it('T2-I27 (K2-f.3, E-K2-44, E-K2-46): freigegeben und ungeteilt: Teilen mit Token, So sieht Rheintal es, Vorschläge', async () => {
    const current = sheets.rules.current;
    if (!current) throw new Error('Spielregeln fehlen im Beispiel');
    sheets.rules.current = { ...current, version: 2, status: 'approved', visibility: 'internal' };
    sheets.rules.share = {
      ready: true,
      review: null,
      canRequestReview: false,
      canShare: true,
      changes: [
        {
          change: 'added',
          kind: 'right',
          title: { de: 'Vorrang bei neuen Baureihen', en: 'Priority for new series' },
          cadence: null,
          description: false,
        },
        {
          change: 'changed',
          kind: 'format',
          title: { de: 'Qualität', en: 'Quality' },
          cadence: { before: 'quarterly', after: 'monthly' },
          description: false,
        },
      ],
      typeName: 'Strategisch',
      typeDescription: 'Hohes Versorgungsrisiko und hoher Wertbeitrag.',
    };
    sheets.rules.proposals = [
      {
        id: '0190a0a0-0000-7000-8000-000000000501',
        authorName: 'Kim Kaiser',
        body: 'Können wir den Qualitätstermin auf alle zwei Monate legen?',
        createdAt: '2026-11-12T09:00:00.000Z',
        version: 1,
      },
    ];
    const posted: { url: string; body: unknown }[] = [];
    api.handle = (request) => {
      if (request.method !== 'POST') return undefined;
      posted.push({ url: request.url, body: request.body });
      if (request.url.endsWith('/spielregeln/teilen-token')) {
        return Response.json({ share: '0190a0a0-0000-7000-8000-000000000502' });
      }
      if (request.url.endsWith('/spielregeln/teilen')) return Response.json(sheets.rules);
      return undefined;
    };
    renderAt(`${akte}/spielregeln`);
    const rules = await sheet('Spielregeln');
    expect(
      await within(rules).findByText('„Strategisch“ · Version 2 · Änderungen noch nicht geteilt'),
    ).toBeTruthy();
    const next = rules.querySelector('[data-slot="next-card"]') as HTMLElement;
    expect(next.textContent).toContain('Spielregeln mit Rheintal Elektronik teilen');
    expect(next.textContent).toContain('Rheintal Elektronik sieht danach Version 2.');
    const preview = within(rules).getByRole('region', { name: 'So sieht Rheintal Elektronik es' });
    expect(preview.textContent).toContain(
      'Strategisch · Hohes Versorgungsrisiko und hoher Wertbeitrag.',
    );
    expect(preview.textContent).toContain('Recht „Vorrang bei neuen Baureihen“neu');
    expect(preview.textContent).toContain('Format „Qualität“monatlich statt quartalsweisegeändert');
    // E-K2-46: Kommentare von Rheintal als Vorschläge
    const proposals = within(rules).getByRole('region', {
      name: 'Vorschläge von Rheintal Elektronik',
    });
    expect(proposals.textContent).toContain(
      'Können wir den Qualitätstermin auf alle zwei Monate legen?',
    );
    expect(proposals.textContent).toContain('Kim Kaiser · 12.11.2026 · zu Version 1');
    // Freigeben gibt es im Blatt nicht mehr (Kurz prüfen, E-K2-43)
    expect(within(rules).queryByRole('link', { name: 'Freigeben' })).toBeNull();
    fireEvent.click(within(next).getByRole('button', { name: 'Mit Rheintal Elektronik teilen' }));
    await waitFor(() =>
      expect(posted.map((entry) => entry.url)).toEqual([
        `/api/suppliers/${id}/spielregeln/teilen-token`,
        `/api/suppliers/${id}/spielregeln/teilen`,
      ]),
    );
    expect(posted[1]?.body).toEqual({ token: '0190a0a0-0000-7000-8000-000000000502' });
    expect(
      await within(rules).findByText('Geteilt: Rheintal Elektronik sieht jetzt Version 2.'),
    ).toBeTruthy();
  });

  it('K2-f.3 (E-K2-43): ein Entwurf führt nach Kurz prüfen; ohne Entwurf dort „Zur Prüfung“', async () => {
    const current = sheets.rules.current;
    if (!current) throw new Error('Spielregeln fehlen im Beispiel');
    sheets.rules.current = { ...current, version: 2, status: 'draft', visibility: 'internal' };
    const share = {
      ready: false,
      review: '/kurz-pruefen?entwurf=0190a0a0-0000-7000-8000-000000000503',
      canRequestReview: false,
      canShare: false,
      changes: [],
      typeName: 'Strategisch',
      typeDescription: '',
    };
    sheets.rules.share = share;
    renderAt(`${akte}/spielregeln`);
    const rules = await sheet('Spielregeln');
    const review = await within(rules).findByRole('link', {
      name: /Änderungen liegen in Kurz prüfen/,
    });
    expect(review.getAttribute('href')).toBe(share.review);
    expect(within(rules).queryByRole('button', { name: /teilen/ })).toBeNull();
    tearDownApp();
    setUpApp();
    sheets = akteSheetsSample();
    sheets.rules.current = { ...current, version: 2, status: 'draft', visibility: 'internal' };
    sheets.rules.share = { ...share, review: null, canRequestReview: true };
    api.akteSheets = sheets;
    api.handle = (request) =>
      request.method === 'POST' && request.url.endsWith('/spielregeln/pruefen')
        ? Response.json({ draftId: '0190a0a0-0000-7000-8000-000000000504' })
        : undefined;
    const router = renderAt(`${akte}/spielregeln`);
    fireEvent.click(
      await within(await sheet('Spielregeln')).findByRole('button', { name: 'Zur Prüfung' }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/kurz-pruefen'));
    expect(router.state.location.search).toEqual({
      entwurf: '0190a0a0-0000-7000-8000-000000000504',
    });
  });

  it('ohne Spielregeln führt das Blatt zum Vorschlag', async () => {
    sheets.rules.current = null;
    sheets.rules.shared = null;
    renderAt(`${akte}/spielregeln`);
    const none = await within(await sheet('Spielregeln')).findByRole('link', {
      name: /Noch keine Spielregeln/,
    });
    expect(none.getAttribute('href')).toBe(`/lieferanten/${id}/beziehung/spielregeln/vorschlag`);
  });
});

describe('AK-01 Blatt Kennzahl-Verlauf (E-K4-4)', () => {
  it('T2-I21, T4-07: aus der Scorecard-Zeile: Stand, Basis und Ziel, Werte mit Herkunft, wer erfasst', async () => {
    renderAt(`${akte}/kennzahlen/${akteSheetsKpi}`);
    const kpi = await sheet('Liefertreue');
    expect(
      await within(kpi).findByText('Rheintal Elektronik · Ziel 97 % bis 31.12.2027'),
    ).toBeTruthy();
    expect(kpi.textContent).toContain('knappBasis 92 %, Ziel 97 % · zuletzt 94 % im Oktober');
    const values = within(kpi).getByRole('region', { name: 'Werte' });
    expect([...values.querySelectorAll('b')].map((month) => month.textContent)).toEqual([
      'Oktober 2026',
      'September 2026',
      'August 2026',
    ]);
    expect(values.textContent).toContain('Tom Weber, 04.11.2026 · Import94 %');
    expect(kpi.textContent).toContain('Werte erfasst Rheintal Elektronik.');
  });

  it('die Kennzahl der eigenen Seite lässt sich erfassen', async () => {
    sheets.kpi.kpi = { ...sheets.kpi.kpi, ownerSide: 'buyer', own: true, canEnter: true };
    renderAt(`${akte}/kennzahlen/${akteSheetsKpi}`);
    const kpi = await sheet('Liefertreue');
    expect(
      (await within(kpi).findByRole('link', { name: 'Wert erfassen' })).getAttribute('href'),
    ).toBe(`/lieferanten/${id}/plan/scorecard/${akteSheetsKpi}/wert`);
  });
});
