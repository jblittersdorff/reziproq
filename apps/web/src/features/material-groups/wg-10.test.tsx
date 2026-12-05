// @vitest-environment jsdom
import type { StrategyAssessment, StrategyContextResponse, StrategyStep } from '@reziproq/shared';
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

// Tests zu docs/specs/WG-10.md in der Oberfläche: Profil mit Kürzeln und Herkunft, Paarung nur aus
// internem und externem Eintrag, Begründung für einen gewählten Hebel, Katalog mit Markierung.

const auth = vi.hoisted(() => globalThis.reziproqTestAuth);
vi.mock('react-oidc-context', () => ({
  useAuth: () => auth.state,
  AuthProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  zitadelSettings: { issuer: 'https://zitadel.test', clientId: 'web-client' },
}));

const uuid = (n: number) => `0190a0a0-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`;
const group = uuid(10);
const strategyId = uuid(60);
let assessment: StrategyAssessment;
let sent: { method: string; url: string; body: unknown }[];

const context: StrategyContextResponse = {
  year: 2027,
  hidden: false,
  canCreate: false,
  context: {
    group: {
      id: group,
      name: 'Leiterplatten',
      code: 'LP',
      lead: { userId: 'anna', name: 'Anna Schmidt' },
      spend: null,
      supplierCount: 2,
    },
    strategy: {
      id: strategyId,
      year: 2027,
      status: 'draft',
      version: 1,
      steps: [
        'done',
        'done',
        'done',
        'done',
        'done',
        'in_progress',
        'open',
        'open',
        'open',
        'open',
      ],
    },
    role: 'lead',
    editableSteps: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  },
};
const content: StrategyStep = {
  step: 6,
  questions: [
    {
      id: uuid(30),
      view: null,
      text: 'Mit welchem Hebel nutzt ihr eine Stärke, um ein Risiko abzufedern?',
    },
  ],
  notes: [],
  milestones: [],
  leadSuggestion: null,
  dimensions: [],
  kpis: [],
  goals: [],
};
const item = (
  n: number,
  type: StrategyAssessment['items'][number]['type'],
  code: string,
  text: string,
  status: 'draft' | 'confirmed' = 'confirmed',
) => ({
  id: uuid(n),
  type,
  code,
  text,
  originStep: n === 20 ? 3 : null,
  originView: n === 20 ? 'supply_chain' : null,
  status,
});
const lever = (n: number, name: string, dimensions: ('supply' | 'cost')[]) => ({
  id: uuid(n),
  name,
  description: '',
  dimensions,
  active: true,
  custom: false,
  reason: null,
});

beforeEach(() => {
  auth.state = signedIn;
  setUpApp();
  sent = [];
  api.me = { ...anna, orgRole: 'member' };
  api.permissions = actionsFor.member;
  assessment = {
    canEdit: true,
    items: [
      item(20, 'strength', 'S1', 'Guter Draht zu den Laminat-Herstellern'),
      item(21, 'weakness', 'W1', '65 % des Umsatzes bei zwei Lieferanten'),
      item(22, 'opportunity', 'O1', 'Moldau PCB baut Kapazität auf', 'draft'),
      item(23, 'threat', 'T1', 'Donau Print ist finanziell kritisch'),
    ],
    choices: [
      {
        id: uuid(40),
        internalItemId: uuid(20),
        externalItemId: uuid(23),
        leverId: uuid(50),
        reason: 'Laminat direkt einkaufen.',
        status: 'chosen',
      },
    ],
    levers: [
      lever(50, 'Second-Level Buying', ['cost', 'supply']),
      lever(51, 'Neue Lieferanten einführen', ['supply']),
    ],
    dimensions: [
      { key: 'supply', name: 'Versorgung' },
      { key: 'quality', name: 'Qualität' },
      { key: 'cost', name: 'Kosten' },
      { key: 'technology', name: 'Technologie' },
      { key: 'sustainability', name: 'Nachhaltigkeit' },
    ],
  };
  api.handle = (request) => {
    if (request.url === `/api/warengruppen/${group}/strategie`) return Response.json(context);
    if (request.url.endsWith('/schritte/6')) return Response.json(content);
    if (request.url === `/api/warengruppen/strategien/${strategyId}/bewertung`)
      return Response.json(assessment);
    if (
      request.method !== 'GET' &&
      request.url.startsWith(`/api/warengruppen/strategien/${strategyId}/`)
    ) {
      sent.push(request);
      return Response.json(assessment, { status: request.method === 'POST' ? 201 : 200 });
    }
    return undefined;
  };
});

afterEach(tearDownApp);

describe('WG-10 Bewertung und Hebel', () => {
  it('Schritt 26: Admins pflegen den Hebelkatalog in den Einstellungen', async () => {
    api.me = { ...anna, orgRole: 'admin' };
    api.permissions = actionsFor.admin;
    const handle = api.handle;
    api.handle = (request) => {
      if (request.url === '/api/warengruppen/hebel' && request.method === 'GET')
        return Response.json({ levers: assessment.levers });
      if (request.url === '/api/warengruppen/kennzahlen')
        return Response.json({ dimensions: assessment.dimensions, kpis: [] });
      if (request.url.startsWith('/api/warengruppen/hebel/') && request.method === 'PATCH') {
        sent.push(request);
        return Response.json({ ...assessment.levers[0], ...(request.body as object) });
      }
      return handle?.(request);
    };
    renderAt('/einstellungen/warengruppen/hebel');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Hebelkatalog der Warengruppen' }),
    ).toBeTruthy();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Deaktivieren: Second-Level Buying' }),
    );
    await waitFor(() =>
      expect(sent.at(-1)).toMatchObject({
        method: 'PATCH',
        url: `/api/warengruppen/hebel/${uuid(50)}`,
        body: { active: false },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Bearbeiten: Neue Lieferanten einführen' }));
    expect(await screen.findByDisplayValue('Neue Lieferanten einführen')).toBeTruthy();
  });
});
