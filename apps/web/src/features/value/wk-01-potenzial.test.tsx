// @vitest-environment jsdom

import type { ValuePotentialFolder } from '@reziproq/shared';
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

// WK-01 (K4-d.4, E-K4-23, E-K4-24) in der Oberfläche: Mappe „Wertpotenzial fürs JBP“ nach Vorlage
// K1-Mappe und ihr Warum nach Vorlage K1-Warum. Jede Zahl aus dem Rechenweg; übernehmen, anpassen
// (Blatt) und verwerfen mit Grund; ohne Recht nur lesen.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const rel = '0190a0a0-0000-7000-8000-000000000301';
const id = '0190a0a0-0000-7000-8000-000000002400';
const folder: ValuePotentialFolder = {
  potential: {
    id,
    templateKey: 'forecast_sharing',
    title: 'Prognose gegen Preis und Lieferzeit',
    reason: 'Prognose gegen Preis bringt beiden Seiten mehr als eine reine Preisrunde.',
    impactType: 'ebit',
    buyer: { low: 6_300_000, high: 6_300_000 },
    supplier: { low: 701_200, high: 3_700_400 },
    supplierEffect: null,
    currency: 'EUR',
    confidence: 'medium',
    confidenceReason:
      'Volumen und Eilabrufe aus euren Daten, Mehrkosten je Eilabruf aus Branchenwerten.',
    fromMarket: false,
    steps: [
      {
        key: 'annual_volume_cents',
        unit: 'cents',
        low: '420000000',
        high: '420000000',
        source: 'own_data',
        citations: [],
        editable: true,
      },
      {
        key: 'price_concession',
        unit: 'rate',
        low: '0.015',
        high: '0.015',
        source: 'template_assumption',
        citations: [],
        editable: true,
      },
      {
        key: 'rush_orders',
        unit: 'quantity',
        low: '23',
        high: '23',
        source: 'own_data',
        citations: [],
        editable: true,
      },
      {
        key: 'cost_per_rush_cents',
        unit: 'cents',
        low: '304400',
        high: '434800',
        source: 'template_assumption',
        citations: [],
        editable: true,
      },
    ],
    status: 'new',
    createdAt: '2026-11-23T05:10:00.000Z',
  },
  today: '2026-11-23',
  relationshipId: rel,
  supplier: 'Rheintal Elektronik',
  materialGroup: 'Leiterplatten',
  meeting: {
    id: '0190a0a0-0000-7000-8000-000000000900',
    title: 'JBP mit Rheintal Elektronik',
    startsAt: '2026-12-04T09:00:00.000Z',
    contributionsDue: '2026-11-27T11:00:00.000Z',
  },
  statement: 'Prognose gegen Preis bringt beiden Seiten mehr als eine reine Preisrunde.',
  rushCost: { low: 7_001_200, high: 10_000_400 },
  rate: { source: 'Branchenwerte Eilfertigung Leiterplatten 2025', version: 1 },
  run: {
    id: '0190a0a0-0000-7000-8000-000000002652',
    at: '2026-11-23T05:10:00.000Z',
    trigger: 'schedule',
    steps: 14,
    costMicrocents: 21_000_000,
  },
  topic: null,
  canDecide: true,
  proposal: {
    title: 'Prognose gegen Preis und Lieferzeit',
    description:
      'Wir möchten euch eine rollierende Prognose über 12 Monate geben, damit Eilabrufe wegfallen. Was kosten euch Eilabrufe heute?',
  },
};

let current: ValuePotentialFolder = folder;
const posted: { url: string; body: unknown }[] = [];

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  api.me = { ...anna, orgRole: 'admin' };
  api.permissions = actionsFor.admin;
  current = folder;
  posted.length = 0;
  api.handle = (request) => {
    if (request.url === `/api/wert/potenziale/${id}`) return Response.json(current);
    if (request.url === `/api/warum/${id}`) {
      return Response.json({ kind: 'potential', potentialId: id });
    }
    if (
      request.method === 'POST' &&
      request.url.startsWith(`/api/suppliers/${rel}/wertpotenziale/`)
    ) {
      posted.push({ url: request.url, body: request.body });
      current = request.url.endsWith('/uebernehmen')
        ? {
            ...folder,
            potential: { ...folder.potential, status: 'adopted' },
            topic: {
              id: '0190a0a0-0000-7000-8000-000000003000',
              title: 'Prognose gegen Preis und Lieferzeit',
            },
          }
        : { ...folder, potential: { ...folder.potential, status: 'dismissed' } };
      return Response.json({
        statement: null,
        researchEnabled: false,
        canRun: true,
        canDecide: true,
        lastRun: null,
        counts: { new: 0, adopted: 1, realized: 0 },
        totals: [],
        opportunities: [],
        checked: {
          templates: 0,
          checkable: 0,
          withOpportunity: 0,
          withoutOpportunity: [],
          notCheckable: 0,
          signals: 0,
        },
        signals: [],
        dataGaps: [],
        outbound: [],
      });
    }
    return undefined;
  };
});

afterEach(tearDownApp);

describe('WK-01 Mappe „Wertpotenzial fürs JBP“', () => {
  it('nach K1-Mappe: Empfehlung, Spiegel für beide, Optionen A bis C, Herleitung, So geht es weiter', async () => {
    renderAt(`/mappe/potenzial/${id}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Wertpotenzial fürs JBP entscheiden' }),
    ).toBeDefined();
    await screen.findByRole('region', { name: 'Optionen' });
    const main = screen.getByRole('main');
    expect(main.textContent).toContain(
      'Rheintal Elektronik · Leiterplatten · JBP am Freitag, 04.12.',
    );
    const next = main.querySelector('[data-slot="next-step"]') as HTMLElement;
    expect(next.textContent).toContain(
      'Als Thema ins JBP übernehmen und Rheintal Elektronik vorab um eine Kostenspanne bitten',
    );
    expect(next.textContent).toMatch(
      /Eine Prognose über 12 Monate gegen 1,5 % Preis bringt uns 63\sT€ EBIT\. Ob es sich für Rheintal Elektronik rechnet, weiß nur Rheintal Elektronik\./,
    );
    const summary = main.querySelector('[data-slot="so-what"]') as HTMLElement;
    expect(summary.textContent).toContain(
      'Prognose gegen Preis bringt beiden Seiten mehr als eine reine Preisrunde.',
    );
    expect(summary.textContent).toMatch(/\+63\sT€ EBIT/);
    expect(summary.textContent).toMatch(/\+7\sT€ bis 37\sT€/);
    const options = screen.getByRole('region', { name: 'Optionen' });
    expect(options.textContent).toMatch(
      /A · Als Thema ins JBP übernehmen\s*wir \+63\sT€ · Rheintal Elektronik geschätzt \+7\sT€ bis 37\sT€\s*Empfohlen/,
    );
    expect(options.textContent).toMatch(
      /B · Erst mit Rheintal Elektronik sprechen\s*Gespräch vor dem 27\.11\., dann entscheiden\s*kostet 4 Tage/,
    );
    expect(options.textContent).toContain('C · Verwerfen');
    const evidence = screen.getByRole('link', { name: /Herleitung und Quellen · 4/ });
    expect(evidence.getAttribute('href')).toBe(`/warum/${id}`);
    expect(evidence.textContent).toMatch(
      /23 Eilabrufe, 4,2 Mio\. € Volumen, 1,5 % Preisnachlass, Branchenwerte/,
    );
    const steps = screen.getByRole('region', { name: 'So geht es weiter' });
    expect(steps.textContent).toMatch(
      /Reziproq findet das Potenzial\s*23\.11\., 06:10 · Wertfinder/,
    );
    expect(steps.textContent).toMatch(/Du entscheidest\s*heute/);
    expect(steps.textContent).toMatch(/JBP am Freitag, 04\.12\.\s*Thema steht im Briefing/);
    expect(main.textContent).toContain(
      'Rechenweg, Spanne und die Schätzung für Rheintal Elektronik bleiben auf deiner Seite.',
    );
  });

  it('„Als Thema übernehmen“ schickt Titel und Text ohne Zahl; danach steht das Thema in der Mappe', async () => {
    renderAt(`/mappe/potenzial/${id}`);
    fireEvent.click(
      await screen.findByRole('button', {
        name: '„Prognose gegen Preis und Lieferzeit“ als Thema übernehmen',
      }),
    );
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual({
      url: `/api/suppliers/${rel}/wertpotenziale/${id}/uebernehmen`,
      body: folder.proposal,
    });
    expect(
      await screen.findByText('Als Thema übernommen: „Prognose gegen Preis und Lieferzeit“'),
    ).toBeDefined();
    expect(screen.queryByRole('region', { name: 'Optionen' })).toBeNull();
  });

  it('„Anpassen“ öffnet ein Blatt mit Titel und Text; übernommen wird der geänderte Titel', async () => {
    renderAt(`/mappe/potenzial/${id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Anpassen' }));
    const sheet = await screen.findByRole('dialog', { name: 'Thema anpassen' });
    const title = within(sheet).getByLabelText('Titel');
    fireEvent.change(title, { target: { value: 'Prognose gegen Preis' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Als Thema übernehmen' }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]?.body).toEqual({
      title: 'Prognose gegen Preis',
      description: folder.proposal.description,
    });
  });

  it('Verwerfen geht nur mit Grund', async () => {
    renderAt(`/mappe/potenzial/${id}`);
    const options = await screen.findByRole('region', { name: 'Optionen' });
    fireEvent.click(within(options).getByRole('button', { name: 'Verwerfen' }));
    const form = screen.getByRole('region', { name: 'Verwerfen' });
    const send = within(form).getByRole('button', { name: 'Verwerfen' });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(form).getByLabelText('Warum passt das Potenzial nicht?'), {
      target: { value: 'Prognose geben wir erst 2028' },
    });
    fireEvent.click(send);
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual({
      url: `/api/suppliers/${rel}/wertpotenziale/${id}/verwerfen`,
      body: { reason: 'Prognose geben wir erst 2028' },
    });
    expect(await screen.findByText('Verworfen')).toBeDefined();
  });

  it('ohne Recht zu entscheiden: lesen, keine Empfehlung und keine Optionen', async () => {
    current = { ...folder, canDecide: false };
    renderAt(`/mappe/potenzial/${id}`);
    expect(await screen.findByText('Entscheiden SRO und Admin')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Anpassen' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Optionen' })).toBeNull();
  });
});

describe('WK-01 Warum zum Wertpotenzial', () => {
  it('nach K1-Warum: Rechenweg, Schätzung für Rheintal, Satz, Lauf und Quellen', async () => {
    renderAt(`/warum/${id}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: /^Warum 63\sT€\?$/ }),
    ).toBeDefined();
    const math = screen.getByRole('region', { name: 'Rechenweg · Wert-Engine' });
    expect(math.textContent).toMatch(
      /Volumen beim Lieferanten im Jahr\s*ERP · Bestellungen, aufs Jahr gerechnet\s*4,2 Mio\. €/,
    );
    expect(math.textContent).toMatch(
      /Preisnachlass im Gegenzug\s*Vorschlag aus dem Hebel „Prognose gegen Preis“\s*× 1,5 %/,
    );
    expect(math.textContent).toMatch(
      /Wert für uns pro Jahr\s*Annahme: Volumen 2027 wie 2026\s*= 63\sT€ EBIT/,
    );
    const estimate = screen.getByRole('region', {
      name: 'Schätzung für Rheintal Elektronik · nur für dich',
    });
    expect(estimate.textContent).toMatch(
      /Eilabrufe in 12 Monaten\s*ERP · Abruf mit weniger als 10 Tagen Vorlauf\s*23/,
    );
    expect(estimate.textContent).toMatch(
      /Mehrkosten je Eilabruf beim Lieferanten\s*Branchenwerte Eilfertigung Leiterplatten 2025\s*3,0\sT€ bis 4,3\sT€/,
    );
    expect(estimate.textContent).toMatch(
      /Kosten der Eilabrufe für Rheintal Elektronik\s*gerundet\s*≈ 70\sT€ bis 100\sT€/,
    );
    expect(estimate.textContent).toMatch(
      /Netto für Rheintal Elektronik nach 1,5 % Preis\s*wenn die Prognose die Eilabrufe ersetzt\s*≈ \+7\sT€ bis 37\sT€/,
    );
    expect(screen.getByRole('main').textContent).toContain(
      '„Prognose gegen Preis bringt beiden Seiten mehr als eine reine Preisrunde.“',
    );
    expect(screen.getByRole('region', { name: 'Lauf' }).textContent).toMatch(
      /Wertfinder 23\.11\., 06:10 · 14 Schritte · 0,21\s€\s*Ausgelöst durch Monatslauf für Fokuslieferanten/,
    );
    const sources = screen.getByRole('region', { name: 'Quellen' });
    expect(sources.textContent).toContain('ERP Bestellungen');
    expect(sources.textContent).toContain('ERP Abrufe');
    expect(sources.textContent).toMatch(
      /Branchenwerte Eilfertigung Leiterplatten 2025\s*Kostensatz der Reibung, Version 1/,
    );
    expect(screen.getByRole('link', { name: /Mappe/ }).getAttribute('href')).toBe(
      `/mappe/potenzial/${id}`,
    );
  });

  it('ohne belegten Satz zeigt das Warum keinen Satz', async () => {
    current = { ...folder, statement: null };
    renderAt(`/warum/${id}`);
    expect(
      await screen.findByText('Kein Satz: Eine Zahl darin stand nicht im Rechenweg.'),
    ).toBeDefined();
  });
});
