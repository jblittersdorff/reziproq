// @vitest-environment jsdom
import type { ReviewItem, ReviewStack } from '@reziproq/shared';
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

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

// HE-01 Kurz prüfen (K1-e.2, Vorlagen K1-Kurz-Pruefen und K1-Kurz-Pruefen-Mobil): ein Entwurf nach
// dem anderen; Übernehmen (Enter), Anpassen, Verwerfen mit Grund (V), Später; am Ende die Bilanz.
// Inventar T1-I10 (Zuordnung als Entwurf) und T1-I14 (Entwürfe der QBR-Vorbereitung).

const uuid = (n: number) => `550e8400-e29b-41d4-a716-4466554402${String(n).padStart(2, '0')}`;
const rheintal = uuid(90);

const item = (n: number, overrides: Partial<ReviewItem> = {}): ReviewItem => ({
  id: uuid(n),
  source: 'ai_draft',
  sourceId: uuid(n + 40),
  kind: 'plan_summary',
  objectType: 'supplier_plan',
  subject: null,
  counterpart: 'Rheintal Elektronik',
  relationshipId: rheintal,
  title: `Entwurf ${n}`,
  lines: [`Aussage ${n}`],
  sources: ['Gemeinsamer Plan'],
  createdAt: new Date().toISOString(),
  reviewSeconds: 60,
  adjust: 'text',
  text: `Text ${n}`,
  href: `/lieferanten/${rheintal}/strategie/lieferantenplan`,
  canAccept: true,
  inbound: null,
  ...overrides,
});

const stack = (): ReviewStack => ({
  items: [
    item(1, {
      kind: 'brief_goals',
      objectType: 'meeting',
      subject: 'JBP Rheintal',
      title: 'Briefing JBP: 3 Ziele',
      lines: ['Prognose gegen Preis als Thema', 'Musterteile LP-7 bis 15.12.'],
      sources: ['Gemeinsamer Plan', 'Zusagen', 'Scorecard'],
      adjust: 'place',
      text: null,
      href: `/lieferanten/${rheintal}/umsetzung/termine/${uuid(80)}`,
    }),
    item(2, { kind: 'qbr_topics', title: 'Zwei Themen fürs QBR', adjust: 'place', text: null }),
    item(3, {
      source: 'inbound',
      kind: 'inbound',
      objectType: 'inbound_item',
      title: 'Termin zuordnen: Abstimmung Musterteile Starrflex',
      lines: [],
      sources: [],
      adjust: 'place',
      text: null,
      href: '/mein-tag/eingang',
      inbound: {
        kind: 'meeting',
        from: null,
        startsAt: '2026-12-09T09:00:00.000Z',
        suggestionKind: 'supplier',
        suggestions: [{ relationshipId: rheintal, name: 'Rheintal Elektronik' }],
        suggestedType: 'site_visit',
        reason: 'Teilnehmer von rheintal.example',
        options: [
          { relationshipId: rheintal, name: 'Rheintal Elektronik' },
          { relationshipId: uuid(91), name: 'Silesia Guss' },
        ],
      },
    }),
    item(4),
  ],
  minutes: 5,
});

let decisions: { url: string; body: unknown }[];
let stackUrls: string[];

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.me = { ...anna, orgRole: 'member' };
  api.permissions = actionsFor.member;
  decisions = [];
  const current = stack();
  stackUrls = [];
  api.handle = (request) => {
    if (/^\/api\/kurz-pruefen(\?|$)/.test(request.url)) {
      stackUrls.push(request.url);
      return Response.json(current);
    }
    if (request.method === 'POST' && request.url.startsWith('/api/kurz-pruefen/')) {
      decisions.push({ url: request.url, body: request.body });
      const decision = (request.body as { decision: string; asDraft?: boolean }).decision;
      // K2-e.4c: Anpassen legt die Runde als Entwurf an und nennt den Ort im Ablauf
      if ((request.body as { asDraft?: boolean }).asDraft) {
        return Response.json({ state: 'accepted', href: `/portfolio/runden/${uuid(70)}` });
      }
      return Response.json({
        state:
          decision === 'uebernehmen'
            ? 'accepted'
            : decision === 'spaeter'
              ? 'snoozed'
              : 'discarded',
      });
    }
    return undefined;
  };
});

afterEach(tearDownApp);

const card = () => document.querySelector('[data-slot="ai-draft"]') as HTMLElement;

describe('HE-01 Kurz prüfen', () => {
  it('Kopf, Fortschritt und der erste Entwurf mit Kontext, Aussagen und Quellen', async () => {
    renderAt('/kurz-pruefen');
    expect(await screen.findByRole('heading', { level: 1, name: 'Kurz prüfen' })).toBeTruthy();
    expect(
      await screen.findByText('4 Entwürfe von Reziproq · ca. 5 Minuten · ein Klick je Entwurf'),
    ).toBeTruthy();
    // Zurück-Link im Inhalt (die Seitenleiste hat ebenfalls „Heute“)
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Heute' }).getAttribute('href'),
    ).toBe('/heute');
    expect(screen.getByText('Entwurf 1 von 4')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Fortschritt' })).toBeTruthy();
    const draft = card();
    expect(within(draft).getByText(/^Entwurf von Reziproq · heute \d\d:\d\d$/)).toBeTruthy();
    expect(
      within(draft).getByText('Rheintal Elektronik · Briefing · Ziele · JBP Rheintal'),
    ).toBeTruthy();
    expect(within(draft).getByRole('heading', { name: 'Briefing JBP: 3 Ziele' })).toBeTruthy();
    expect(within(draft).getByText('Musterteile LP-7 bis 15.12.')).toBeTruthy();
    expect(within(draft).getByText('Scorecard')).toBeTruthy();
    // Ein Briefing passt man am Termin an
    expect(screen.getByRole('link', { name: 'Am Ort anpassen' }).getAttribute('href')).toBe(
      `/lieferanten/${rheintal}/umsetzung/termine/${uuid(80)}`,
    );
    // Rechts: was Übernehmen bewirkt, und was nie hierher kommt
    expect(screen.getByRole('region', { name: 'Was übernehmen bewirkt' })).toBeTruthy();
    expect(screen.getByText('Nie aus Kurz prüfen')).toBeTruthy();
  });

  it('Enter übernimmt und zeigt den nächsten Entwurf; T1-I14: Entwürfe der QBR-Vorbereitung stehen hier', async () => {
    renderAt('/kurz-pruefen');
    await screen.findByText('Entwurf 1 von 4');
    fireEvent.keyDown(window, { key: 'Enter' });
    await waitFor(() =>
      expect(decisions).toEqual([
        { url: `/api/kurz-pruefen/${uuid(1)}`, body: { decision: 'uebernehmen' } },
      ]),
    );
    expect(await screen.findByText('Entwurf 2 von 4')).toBeTruthy();
    expect(
      within(card()).getByText('Rheintal Elektronik · QBR-Vorbereitung · Themen'),
    ).toBeTruthy();
  });

  it('V öffnet Verwerfen; ohne Grund geht es nicht, mit Grund schon', async () => {
    renderAt('/kurz-pruefen');
    await screen.findByText('Entwurf 1 von 4');
    fireEvent.keyDown(window, { key: 'v' });
    const field = await screen.findByLabelText('Warum passt der Entwurf nicht?');
    const submit = screen.getByRole('button', { name: 'Verwerfen' });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field, { target: { value: 'Ziele stimmen nicht' } });
    expect((submit as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() =>
      expect(decisions).toEqual([
        {
          url: `/api/kurz-pruefen/${uuid(1)}`,
          body: { decision: 'verwerfen', reason: 'Ziele stimmen nicht' },
        },
      ]),
    );
    expect(await screen.findByText('Entwurf 2 von 4')).toBeTruthy();
  });

  it('K2-e.4c: Runde vorschlagen: „Im Ablauf anpassen“ legt sie als Entwurf an und öffnet den Ablauf (E-K2-28)', async () => {
    const proposal = item(5, {
      kind: 'round_proposal',
      objectType: 'organization',
      counterpart: null,
      relationshipId: null,
      title: 'Bewertungsrunde Januar 2027 vorschlagen: 3 Lieferanten bis 11.01.',
      lines: [
        '1 Fokuslieferant mit Segment älter als 12 Monate: Silesia Guss',
        '3 Bewertende aus den Teams, je Lieferant mindestens 2',
      ],
      sources: ['Segmente', 'Teams'],
      adjust: 'round',
      text: null,
      href: null,
    });
    api.handle = (request) => {
      if (/^\/api\/kurz-pruefen(\?|$)/.test(request.url)) {
        return Response.json({ items: [proposal], minutes: 2 });
      }
      if (request.method === 'POST' && request.url.startsWith('/api/kurz-pruefen/')) {
        decisions.push({ url: request.url, body: request.body });
        return Response.json({ state: 'accepted', href: `/portfolio/runden/${uuid(70)}` });
      }
      return undefined;
    };
    const router = renderAt('/kurz-pruefen');
    expect(
      await screen.findByRole('heading', {
        name: /Bewertungsrunde Januar 2027 vorschlagen: 3 Lieferanten bis 11\.01\./,
      }),
    ).toBeTruthy();
    expect(
      screen.getByText('1 Fokuslieferant mit Segment älter als 12 Monate: Silesia Guss'),
    ).toBeTruthy();
    // Rechts: was Übernehmen und Anpassen hier bewirken
    expect(
      screen.getByText('Die Runde startet; jede bewertende Person bekommt eine Einladung.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Im Ablauf anpassen' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/portfolio/runden/${uuid(70)}`),
    );
    expect(decisions).toEqual([
      { url: `/api/kurz-pruefen/${uuid(5)}`, body: { decision: 'uebernehmen', asDraft: true } },
    ]);
  });

  it('T2-I28: Welle vorbereitet zeigt Fragen, Personen beider Seiten, Frist, Mail-Vorschau; „Im Ablauf anpassen“ öffnet den Ablauf (K2-f.2)', async () => {
    const adjustHref = `/lieferanten/${rheintal}/beziehung/feedback/neu?entwurf=${uuid(46)}`;
    const wave = item(6, {
      kind: 'feedback_wave',
      objectType: 'meeting',
      title: 'Puls Frühjahr 2027 vorbereitet: Frist 07.04., 5 und 5 Personen',
      lines: [
        'Puls Frühjahr 2027 vor dem Termin „QBR Q1 2027“ am 14.04.',
        'Frist 07.04., 3 Fragen aus eurem Puls (Version 1)',
      ],
      sources: ['QBR Q1 2027', 'Fragebogen Puls'],
      adjust: 'wave',
      text: null,
      href: null,
      wave: {
        draftId: uuid(46),
        kind: 'pulse',
        name: 'Puls Frühjahr 2027',
        dueDate: '2027-04-07',
        sendBy: '2027-03-24',
        occasion: {
          meetingId: uuid(81),
          title: 'QBR Q1 2027',
          startsAt: '2027-04-14T08:00:00.000Z',
          type: 'quarterly_review',
        },
        questions: [
          {
            key: 'pulse_trust',
            labelDe: 'Wie sehr vertrauen wir einander?',
            labelEn: 'How much do we trust each other?',
          },
        ],
        participants: { buyer: ['Sara Ost', 'Jan-Luka'], supplier: ['Kim Kaiser'] },
        mail: {
          subject: 'Deine Einschätzung zur Zusammenarbeit: Hollmann · Rheintal',
          text: 'Hallo Kim,\n\nWie läuft die Zusammenarbeit? Deine Antworten bleiben anonym.',
        },
        ready: false,
      },
    });
    api.handle = (request) => {
      if (/^\/api\/kurz-pruefen(\?|$)/.test(request.url)) {
        return Response.json({ items: [wave], minutes: 1 });
      }
      if (request.method === 'POST' && request.url.startsWith('/api/kurz-pruefen/')) {
        decisions.push({ url: request.url, body: request.body });
        return Response.json({ state: 'accepted', href: adjustHref });
      }
      return undefined;
    };
    const router = renderAt('/kurz-pruefen');
    expect(
      await screen.findByRole('heading', {
        name: /Puls Frühjahr 2027 vorbereitet: Frist 07\.04\., 5 und 5 Personen/,
      }),
    ).toBeTruthy();
    const details = document.querySelector('[data-slot="wave-preview"]') as HTMLElement;
    expect(details.textContent).toContain('Wie sehr vertrauen wir einander?');
    expect(details.textContent).toContain('Bei euch · 2 Personen');
    expect(details.textContent).toContain('Sara Ost, Jan-Luka');
    expect(details.textContent).toContain('Bei Rheintal Elektronik · 1 Person');
    expect(details.textContent).toContain('Mi 07.04. · freigeben bis Mi 24.03.');
    expect(details.textContent).toContain(
      'Deine Einschätzung zur Zusammenarbeit: Hollmann · Rheintal',
    );
    expect(details.textContent).toContain('Antworten sind anonym.');
    // E-K2-35: Übernehmen schickt nichts an Rheintal
    expect(
      screen.getByText(
        'Die Welle liegt bereit. Die Einladungen gehen erst hinaus, wenn du sie auf der Feedback-Seite freigibst.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Im Ablauf anpassen' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/lieferanten/${rheintal}/beziehung/feedback/neu`,
      ),
    );
    expect(decisions).toEqual([
      { url: `/api/kurz-pruefen/${uuid(6)}`, body: { decision: 'uebernehmen', asDraft: true } },
    ]);
  });

  it('T2-I24: Einladung zeigt Anlass, Rolle, Ablauf und Mail; Anpassen ändert die Nachricht (K2-f.4)', async () => {
    const message =
      'Du verantwortest „8D-Bericht Charge 4711“. In unserer gemeinsamen Akte siehst du deine Zusagen.';
    const invitation = item(7, {
      kind: 'invitation',
      objectType: 'supplier_contact',
      title: 'Nils Ott in Reziproq einladen',
      lines: [
        'Nils Ott verantwortet „8D-Bericht Charge 4711“, fällig 05.11., zweimal erinnert',
        'Rolle bei Rheintal Elektronik: Mitglied (Qualität), beim Annehmen änderbar',
      ],
      sources: ['Zusage „8D-Bericht Charge 4711“', 'Kontakt Nils Ott'],
      adjust: 'text',
      text: message,
      href: `/beziehungen/${rheintal}/profil#team`,
      invitation: {
        name: 'Nils Ott',
        email: 'nils-ott@rheintal.example',
        function: 'Qualität',
        teamRole: 'member',
        validUntil: '2026-11-30',
        mail: {
          subject: 'Einladung zur Zusammenarbeit: Hollmann Antriebe',
          text: `Hallo Nils,\n\n${message}\n\n‹persönlicher Link›`,
        },
      },
    });
    api.handle = (request) => {
      if (/^\/api\/kurz-pruefen(\?|$)/.test(request.url)) {
        return Response.json({ items: [invitation], minutes: 1 });
      }
      if (request.method === 'POST' && request.url.startsWith('/api/kurz-pruefen/')) {
        decisions.push({ url: request.url, body: request.body });
        return Response.json({ state: 'accepted' });
      }
      return undefined;
    };
    renderAt('/kurz-pruefen');
    expect(
      await screen.findByRole('heading', { name: /Nils Ott in Reziproq einladen/ }),
    ).toBeTruthy();
    const details = document.querySelector('[data-slot="invitation-preview"]') as HTMLElement;
    expect(details.textContent).toContain('Mitglied · Qualität · beim Annehmen änderbar');
    expect(details.textContent).toContain('Der Link gilt bis Mo 30.11.');
    expect(details.textContent).toContain('Einladung zur Zusammenarbeit: Hollmann Antriebe');
    expect(details.textContent).toContain('‹persönlicher Link›');
    // E-K2-48: Übernehmen schickt nichts an Rheintal
    expect(
      screen.getByText(
        'Die Einladung liegt bereit. Sie geht erst hinaus, wenn du sie im Profil sendest.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Anpassen' }));
    const field = await screen.findByLabelText('Persönliche Nachricht anpassen');
    expect((field as HTMLTextAreaElement).value).toBe(message);
    fireEvent.change(field, { target: { value: 'Hallo Nils, bis Freitag?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Angepasst übernehmen' }));
    await waitFor(() =>
      expect(decisions).toEqual([
        {
          url: `/api/kurz-pruefen/${uuid(7)}`,
          body: { decision: 'uebernehmen', text: 'Hallo Nils, bis Freitag?' },
        },
      ]),
    );
  });

  it('K2-e.4: ?entwurf= nimmt auch den Entwurf selbst (Weg aus der Karte der Runde)', async () => {
    renderAt(`/kurz-pruefen?entwurf=${uuid(42)}`);
    expect(await screen.findByText('Entwurf 1 von 4')).toBeTruthy();
    expect(within(card()).getByRole('heading', { name: /Zwei Themen fürs QBR/ })).toBeTruthy();
  });

  it('T1-I10: Eine Zuordnung zeigt Termin, Vorschlag und Begründung; Später stellt sie zurück', async () => {
    renderAt(`/kurz-pruefen?entwurf=${uuid(3)}`);
    expect(await screen.findByText('Entwurf 1 von 4')).toBeTruthy();
    // MA-01 (K1-f): Der Stapel lädt den Eintrag mit, auch einen Vorschlag außerhalb des Stapels
    expect(stackUrls).toContain(`/api/kurz-pruefen?entwurf=${uuid(3)}`);
    const draft = card();
    expect(
      within(draft).getByRole('heading', { name: /Abstimmung Musterteile Starrflex/ }),
    ).toBeTruthy();
    expect(within(draft).getByText(/^Termin am Mi 09\.12\. 10:00$/)).toBeTruthy();
    expect(
      within(draft).getByText('Vorschlag: Rheintal Elektronik, Werksbesuch oder Audit'),
    ).toBeTruthy();
    expect(within(draft).getByText('Begründung: Teilnehmer von rheintal.example')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Später' }));
    await waitFor(() =>
      expect(decisions).toEqual([
        { url: `/api/kurz-pruefen/${uuid(3)}`, body: { decision: 'spaeter' } },
      ]),
    );
  });

  it('Anpassen: Text ändern und angepasst übernehmen; am Ende „Alles geprüft. x von y übernommen.“', async () => {
    renderAt(`/kurz-pruefen?entwurf=${uuid(4)}`);
    await screen.findByText('Entwurf 1 von 4');
    fireEvent.click(screen.getByRole('button', { name: 'Anpassen' }));
    const field = screen.getByLabelText('Text anpassen') as HTMLTextAreaElement;
    expect(field.value).toBe('Text 4');
    fireEvent.change(field, { target: { value: 'Angepasster Text' } });
    fireEvent.click(screen.getByRole('button', { name: 'Angepasst übernehmen' }));
    await screen.findByText('Entwurf 2 von 4');
    // die übrigen drei: verwerfen, später, später. V wirkt, sobald die neue Karte ihre Tasten hört;
    // unter Last kann das einen Moment dauern, ein zweites V ändert nichts mehr.
    await waitFor(() => {
      fireEvent.keyDown(window, { key: 'v' });
      expect(screen.getByLabelText('Warum passt der Entwurf nicht?')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Warum passt der Entwurf nicht?'), {
      target: { value: 'passt nicht' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Verwerfen' }));
    await screen.findByText('Entwurf 3 von 4');
    fireEvent.click(screen.getByRole('button', { name: 'Später' }));
    await screen.findByText('Entwurf 4 von 4');
    fireEvent.click(screen.getByRole('button', { name: 'Später' }));
    expect(await screen.findByText('Alles geprüft. 1 von 4 übernommen.')).toBeTruthy();
    expect(screen.getByText('Fertig')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Zurück zu Heute' }).getAttribute('href')).toBe(
      '/heute',
    );
    expect(decisions[0]).toEqual({
      url: `/api/kurz-pruefen/${uuid(4)}`,
      body: { decision: 'uebernehmen', text: 'Angepasster Text' },
    });
  });

  it('Mehrere Vorschläge: die Wahl steht gleich offen; Zuordnen schickt die gewählte Beziehung, auch als Ereignis', async () => {
    const several = stack();
    const inbound = several.items[2];
    if (!inbound?.inbound) throw new Error('Fixture');
    inbound.inbound = {
      ...inbound.inbound,
      suggestionKind: 'several',
      suggestions: [
        { relationshipId: rheintal, name: 'Rheintal Elektronik' },
        { relationshipId: uuid(91), name: 'Silesia Guss' },
      ],
    };
    api.handle = (request) => {
      if (/^\/api\/kurz-pruefen(\?|$)/.test(request.url)) return Response.json(several);
      if (request.method === 'POST' && request.url.startsWith('/api/kurz-pruefen/')) {
        decisions.push({ url: request.url, body: request.body });
        return Response.json({ state: 'accepted' });
      }
      return undefined;
    };
    renderAt(`/kurz-pruefen?entwurf=${uuid(3)}`);
    const select = (await screen.findByLabelText('Zuordnen zu')) as HTMLSelectElement;
    const submit = screen.getByRole('button', { name: 'Zuordnen' });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(select, { target: { value: uuid(91) } });
    fireEvent.click(submit);
    await waitFor(() =>
      expect(decisions).toEqual([
        {
          url: `/api/kurz-pruefen/${uuid(3)}`,
          body: { decision: 'uebernehmen', relationshipIds: [uuid(91)] },
        },
      ]),
    );
    // der nächste Entwurf ist ein Briefing; danach kommt der Eingang nicht wieder
    expect(await screen.findByText('Entwurf 2 von 4')).toBeTruthy();
  });

  it('Ein klarer Vorschlag lässt sich über Anpassen ändern, etwa als Ereignis ohne Lieferant', async () => {
    renderAt(`/kurz-pruefen?entwurf=${uuid(3)}`);
    await screen.findByText('Entwurf 1 von 4');
    fireEvent.click(screen.getByRole('button', { name: 'Anpassen' }));
    fireEvent.change(screen.getByLabelText('Zuordnen zu'), { target: { value: 'event' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zuordnen' }));
    await waitFor(() =>
      expect(decisions).toEqual([
        { url: `/api/kurz-pruefen/${uuid(3)}`, body: { decision: 'uebernehmen', asEvent: true } },
      ]),
    );
  });

  it('T2-I17, T2-10 (K2-e.1): vorausgefüllte Bewertung mit Kreisen, Grund und Quellen; Anpassen nur mit Grund', async () => {
    const rating = item(9, {
      kind: 'rating_prefill',
      objectType: 'rating_assignment',
      counterpart: 'Baltic Logistics',
      title: 'Deine Bewertung von Baltic Logistics, vorausgefüllt',
      lines: [],
      sources: ['Verträge', 'Spend'],
      adjust: 'rating',
      text: null,
      href: null,
      rating: {
        round: { id: uuid(70), name: 'Bewertungsrunde 2027', dueDate: '2026-12-19' },
        openCount: 1,
        supplier: {
          name: 'Baltic Logistics',
          groups: ['Logistik'],
          country: 'LT',
          spend: { amountCents: 110_000_000, currency: 'EUR' },
        },
        criteria: [
          {
            key: 'versorgungsrisiko',
            label: 'Versorgungsrisiko',
            question: 'Wie leicht ist der Lieferant zu ersetzen?',
            value: 2,
            reason: 'Zwei weitere Spediteure mit Rahmenvertrag, Wechsel in etwa 6 Wochen.',
            sources: ['Verträge'],
          },
          {
            key: 'wertbeitrag',
            label: 'Wertbeitrag',
            question: 'Was trägt er bei?',
            value: 3,
            reason: 'Kosten im Plan, 2026 keine Einsparidee von Baltic.',
            sources: ['Spend'],
          },
        ],
        mine: [
          {
            supplier: 'Rheintal Elektronik',
            state: 'done',
            current: false,
            submittedOn: '2026-11-09',
            changed: [],
          },
          {
            supplier: 'Nordwerk Guss',
            state: 'done',
            current: false,
            submittedOn: '2026-11-18',
            changed: ['Qualität'],
          },
          {
            supplier: 'Baltic Logistics',
            state: 'draft',
            current: true,
            submittedOn: null,
            changed: [],
          },
        ],
        prefilled: { total: 4, unchanged: 3 },
      },
    });
    api.handle = (request) => {
      if (/^\/api\/kurz-pruefen(\?|$)/.test(request.url)) {
        return Response.json({ items: [rating], minutes: 1 });
      }
      if (request.method === 'POST' && request.url.startsWith('/api/kurz-pruefen/')) {
        decisions.push({ url: request.url, body: request.body });
        return Response.json({ state: 'accepted' });
      }
      return undefined;
    };
    renderAt('/kurz-pruefen');
    expect(
      await screen.findByRole('heading', {
        name: 'Deine Bewertung von Baltic Logistics, vorausgefüllt',
      }),
    ).toBeTruthy();
    expect(
      within(card()).getByText('Bewertungsrunde 2027 · deine letzte offene Bewertung'),
    ).toBeTruthy();
    expect(
      within(card()).getByText(
        'Baltic Logistics · Logistik · Litauen · 1,1 Mio. € · nur eure Einschätzung',
      ),
    ).toBeTruthy();
    expect(within(card()).getByText('Versorgungsrisiko · 2')).toBeTruthy();
    expect(within(card()).getByRole('img', { name: '2 von 5' })).toBeTruthy();
    expect(within(card()).getByRole('img', { name: '3 von 5' })).toBeTruthy();
    expect(
      within(card()).getByText(
        'Bei 1 oder 5 verlangt die Runde eine Begründung. Hier ist keine nötig.',
      ),
    ).toBeTruthy();
    // Vorlage: Übernehmen, Anpassen, Später; kein Verwerfen
    expect(within(card()).queryByRole('button', { name: 'Verwerfen' })).toBeNull();
    expect(within(card()).getByText('Enter übernimmt')).toBeTruthy();
    expect(within(card()).getByText('Nach rechts wischen übernimmt')).toBeTruthy();
    // Rechte Spalte: Warum nicht leer, eigene Bewertungen, privat
    expect(
      screen.getByText(
        'Von deinen 4 vorausgefüllten Bewertungen in dieser Runde hast du 3 unverändert übernommen.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('abgegeben 18.11. · Qualität geändert')).toBeTruthy();
    expect(screen.getByText('Baltic Logistics sieht die Bewertung nie.')).toBeTruthy();

    // Anpassen: ein Wert anders, ohne Grund geht es nicht
    fireEvent.click(within(card()).getByRole('button', { name: 'Anpassen' }));
    const value = within(card()).getByRole('group', { name: 'Wertbeitrag' });
    fireEvent.click(within(value).getByRole('radio', { name: '4' }));
    const submit = within(card()).getByRole('button', { name: 'Angepasst übernehmen' });
    expect(submit.hasAttribute('disabled')).toBe(true);
    expect(
      within(card()).getByText('Ohne Grund geht eine Abweichung nicht. Schreib kurz, warum.'),
    ).toBeTruthy();
    fireEvent.change(within(card()).getByLabelText('Warum weichst du ab?'), {
      target: { value: 'Baltic hat die Kosten 2026 gesenkt.' },
    });
    fireEvent.click(submit);
    await waitFor(() => expect(decisions).toHaveLength(1));
    expect(decisions[0]?.body).toEqual({
      decision: 'uebernehmen',
      ratings: [
        { key: 'versorgungsrisiko', value: 2 },
        { key: 'wertbeitrag', value: 4 },
      ],
      reason: 'Baltic hat die Kosten 2026 gesenkt.',
    });
  });

  it('Ohne Entwürfe: nichts zu prüfen, zurück zu Heute', async () => {
    api.handle = (request) =>
      /^\/api\/kurz-pruefen(\?|$)/.test(request.url)
        ? Response.json({ items: [], minutes: 0 })
        : undefined;
    renderAt('/kurz-pruefen');
    expect(await screen.findByRole('link', { name: /Nichts zu prüfen/ })).toBeTruthy();
  });
});
