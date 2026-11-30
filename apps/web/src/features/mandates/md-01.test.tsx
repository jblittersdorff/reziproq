// @vitest-environment jsdom
import type { MandateVersion, MandateView } from '@reziproq/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actionsFor, api, renderAt, setUpApp, signedIn, tearDownApp } from '@/testing/app-harness';
import { expectPageLimits } from '@/testing/page-limits';

// MD-01 (K2-g.2, Vorlage K2-Mandat, E-K2-51 bis E-K2-54): Seite Mandat. Bestätigen und Ändern holen
// den Token im Hintergrund (T2-MD1); Stufen höchstens wie in Mein Agent (T2-14).

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const uuid = (n: number) => `0190a0a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const rel = uuid(1);
const page = `/beziehungen/${rel}/mandat`;
const token = uuid(99);

const draft = (): MandateVersion => ({
  id: uuid(10),
  version: 1,
  status: 'draft',
  goals: [
    { key: 'capacity', text: 'Kapazität 2028 sichern', source: 'plan' },
    { key: 'price', text: 'Stückpreis −3 % bis Ende 2027', source: 'plan' },
  ],
  limits: [
    {
      key: 'price',
      label: 'Preis',
      kind: 'range',
      min: -3,
      max: -1.5,
      unit: 'percent',
      text: 'Zielkorridor −1,5 bis −3 %',
      source: 'plan',
    },
    {
      key: 'forecast_share',
      label: 'Prognose',
      kind: 'max',
      min: null,
      max: 12,
      unit: 'months',
      text: 'bis 12 Monate teilen',
      source: 'rules',
    },
    {
      key: 'forecast_binding',
      label: 'Prognose',
      kind: 'max',
      min: null,
      max: 3,
      unit: 'months',
      text: 'verbindlich höchstens 3 Monate',
      source: 'plan',
    },
    {
      key: 'exclusivity',
      label: 'Nie ohne Sara Ost',
      kind: 'never_without',
      min: null,
      max: null,
      unit: null,
      text: 'Exklusivität',
      source: 'plan',
    },
  ],
  caps: {},
  sources: [
    {
      key: 'plan',
      type: 'supplier_plan',
      id: uuid(20),
      title: 'Lieferantenplan 2027 · Version 2',
      detail: 'Sara Ost, 03.10. · Ziele und Preisrahmen',
    },
    {
      key: 'rules',
      type: 'rule_set',
      id: uuid(21),
      title: 'Spielregeln „Strategisch“',
      detail: 'mehrjährige Rahmenverträge möglich',
    },
    { key: 'agent', type: 'mein_agent', id: null, title: 'Mein Agent', detail: null },
  ],
  derivedAt: '2026-11-20T05:00:00.000Z',
  createdBy: 'Reziproq',
  createdAt: '2026-11-20T05:00:00.000Z',
  confirmedBy: null,
  confirmedAt: null,
});

const sample = (): MandateView => ({
  relationshipId: rel,
  supplier: 'Rheintal Elektronik',
  required: true,
  lead: 'Sara Ost',
  current: null,
  draft: draft(),
  canConfirm: true,
  tasks: [
    { key: 'inbox', own: 'do', cap: null, effective: 'do', choices: ['suggest', 'prepare', 'do'] },
    {
      key: 'commitment_followup',
      own: 'do',
      cap: null,
      effective: 'do',
      choices: ['suggest', 'prepare', 'do'],
    },
    { key: 'routine_replies', own: null, cap: null, effective: null, choices: [] },
    {
      key: 'feedback',
      own: 'prepare',
      cap: null,
      effective: 'prepare',
      choices: ['suggest', 'prepare'],
    },
  ],
});

let view: MandateView;
let sent: { method: string; url: string; body: unknown }[];

const confirmed = (base: MandateView, version: number): MandateView => ({
  ...base,
  draft: null,
  current: {
    ...draft(),
    version,
    status: 'confirmed',
    confirmedBy: 'Anna Schmidt',
    confirmedAt: '2026-11-23T08:00:00.000Z',
  },
});

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.permissions = actionsFor.admin;
  view = sample();
  sent = [];
  api.handle = (request) => {
    if (request.url === `/api/beziehungen/${rel}/mandat` && request.method === 'GET') {
      return Response.json(view);
    }
    if (request.url === `/api/beziehungen/${rel}/mandat/token`) {
      sent.push(request);
      return Response.json({ confirm: token });
    }
    if (request.url === `/api/beziehungen/${rel}/mandat/bestaetigen`) {
      sent.push(request);
      view = confirmed(view, 1);
      return Response.json(view);
    }
    if (request.url === `/api/beziehungen/${rel}/mandat` && request.method === 'PUT') {
      sent.push(request);
      view = confirmed(view, 2);
      return Response.json(view);
    }
    if (request.url === `/api/beziehungen/${rel}/mandat/ableiten`) {
      sent.push(request);
      view = { ...sample() };
      return Response.json({ versionId: uuid(10) });
    }
    return undefined;
  };
});

afterEach(tearDownApp);

describe('MD-01 Seite Mandat (Vorlage K2-Mandat)', () => {
  it('Entwurf: Als Nächstes bestätigen, Ziel und Grenzen privat, Stufen, Herkunft', async () => {
    renderAt(page);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mandat für Rheintal Elektronik' }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Ziel, Grenzen und was Reziproq in dieser Beziehung selbst tut · nur für euch',
      ),
    ).toBeTruthy();
    const next = document.querySelector('[data-slot="next-card"]') as HTMLElement;
    expect(next.textContent).toContain(
      'Mandat bestätigen, dann prüft Reziproq Deals und Antworten dagegen',
    );
    expect(next.textContent).toContain(
      'Reziproq hat Ziel und Grenzen aus dem Lieferantenplan 2027 und den Spielregeln „Strategisch“ übernommen.',
    );
    const limits = document.querySelector('[data-slot="private-note"]') as HTMLElement;
    expect(limits.textContent).toContain('Rheintal Elektronik sieht es nie');
    expect(limits.textContent).toContain(
      'ZielKapazität 2028 sichern · Stückpreis −3 % bis Ende 2027',
    );
    expect(limits.textContent).toContain(
      'Prognosebis 12 Monate teilen · verbindlich höchstens 3 Monate',
    );
    expect(limits.textContent).toContain('Nie ohne Sara OstExklusivität');
    const tasks = screen.getByRole('region', { name: 'Was Reziproq hier selbst tut' });
    expect(tasks.textContent).toContain(
      'PostfachMails Rheintal Elektronik zuordnen · wie in Mein Agent',
    );
    expect(tasks.textContent).toContain('Routineantworten');
    expect(tasks.textContent).toContain('in Mein Agent aus');
    // T2-14: Feedback höchstens Vorbereiten
    const feedback = within(tasks).getByRole('group', {
      name: 'Wie viel Reziproq bei „Feedback“ selbst tut',
    });
    expect(within(feedback).getByRole('radio', { name: 'Erledigen' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(within(feedback).getByRole('radio', { name: 'Vorbereiten' })).toHaveProperty(
      'checked',
      true,
    );
    const sources = screen.getByRole('region', { name: 'Woher das Mandat kommt' });
    expect(
      within(sources)
        .getByRole('link', { name: /Lieferantenplan 2027 · Version 2/ })
        .getAttribute('href'),
    ).toBe(`/beziehungen/${rel}?sicht=privat#plan`);
    expect(screen.getByText(/Entwurf von Reziproq vom 20\.11\./)).toBeTruthy();
    expectPageLimits();
  });

  it('T2-MD1: Bestätigen holt den Token und bestätigt den Entwurf', async () => {
    renderAt(page);
    fireEvent.click(await screen.findByRole('button', { name: 'Bestätigen' }));
    expect(await screen.findByText('Bestätigt: Das Mandat gilt jetzt.')).toBeTruthy();
    expect(sent.map((request) => [request.method, request.url, request.body])).toEqual([
      ['POST', `/api/beziehungen/${rel}/mandat/token`, { versionId: uuid(10) }],
      ['POST', `/api/beziehungen/${rel}/mandat/bestaetigen`, { versionId: uuid(10), token }],
    ]);
    expect(
      await screen.findByText(/Gilt seit 23\.11\. · bestätigt von Anna Schmidt · Version 1/),
    ).toBeTruthy();
    expect(document.querySelector('[data-slot="next-card"]')).toBeNull();
  });

  it('E-K2-54: eine niedrigere Stufe gilt mit der Bestätigung als neue Version', async () => {
    renderAt(page);
    const tasks = await screen.findByRole('region', { name: 'Was Reziproq hier selbst tut' });
    const reminders = within(tasks).getByRole('group', {
      name: 'Wie viel Reziproq bei „An Zusagen erinnern“ selbst tut',
    });
    fireEvent.click(within(reminders).getByRole('radio', { name: 'Vorschlagen' }));
    expect(screen.getByText('Stufen geändert · sie gelten mit der Bestätigung')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bestätigen' }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({
      method: 'PUT',
      body: { basedOn: uuid(10), caps: { commitment_followup: 'suggest' }, token },
    });
  });

  it('Anpassen öffnet die Felder in der Seite; Speichern bestätigt die angepasste Fassung', async () => {
    renderAt(page);
    fireEvent.click(await screen.findByRole('button', { name: 'Anpassen' }));
    const form = screen.getByRole('form', { name: 'Ziel und Grenzen anpassen' });
    fireEvent.change(within(form).getByLabelText('Preis: von'), { target: { value: '−2,5' } });
    fireEvent.change(within(form).getByLabelText('Preis: Text'), {
      target: { value: 'Zielkorridor −1,5 bis −2,5 %' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Anpassen und bestätigen' }));
    await waitFor(() => expect(sent).toHaveLength(2));
    const body = sent[1]?.body as { limits: { key: string; min: number | null; text: string }[] };
    expect(body.limits[0]).toMatchObject({
      key: 'price',
      min: -2.5,
      text: 'Zielkorridor −1,5 bis −2,5 %',
    });
    expect(await screen.findByText('Das Mandat gilt jetzt in Version 2.')).toBeTruthy();
  });

  it('ohne Recht: nur lesen, mit Hinweis, wer bestätigen kann', async () => {
    view = { ...sample(), canConfirm: false };
    renderAt(page);
    expect(
      await screen.findByText(/können Admins, der SRO und der Lead der Beziehung \(Sara Ost\)/),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Bestätigen' })).toBeNull();
    expect(document.querySelector('[data-slot="next-card"]')).toBeNull();
  });

  it('ohne Mandat: Ableiten legt den Entwurf an', async () => {
    view = { ...sample(), draft: null };
    renderAt(page);
    expect(await screen.findByText('Noch kein Mandat')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ableiten' }));
    expect(await screen.findByRole('button', { name: 'Bestätigen' })).toBeTruthy();
    expect(sent.map((request) => request.url)).toEqual([`/api/beziehungen/${rel}/mandat/ableiten`]);
  });
});
