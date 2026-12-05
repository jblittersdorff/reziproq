import { type Database, hollmannPeople, supplierPeople } from '@reziproq/db';
import { categoryBoardSchema, categoryOverviewSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// ST-01 (K6-f, Vorlagen WG-Uebersicht und WG-Start): Warengruppen mit Stand der Strategie und Wert
// gegen Ziel (E-K0-18, E-K6-9), eine Warengruppe mit Supplier Map, Zielen, Team und Terminen.

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
const thousands = (cents: number) => Math.round(cents / 100_000);

describe('ST-01 Warengruppen und Warengruppe', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;

  async function get(subject: string, path: string) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      headers: { authorization: `Bearer ${await app.signToken({ subject })}` },
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('Liste: Stand der Strategie je Warengruppe, Wert gegen Ziel, Als Nächstes und Termine', async () => {
    const response = await get(janLuka, '/warengruppen-stand');
    expect(response.status).toBe(200);
    const board = categoryBoardSchema.parse(response.body);
    expect(board.label.plural).toBe('Warengruppen');
    expect(board.totals.groups).toBe(9);
    const byName = (name: string) => board.groups.find((group) => group.name === name);
    expect(byName('Leiterplatten')?.strategy).toMatchObject({
      kind: 'freigabe',
      version: 3,
      releasePlannedOn: '2026-12-09',
      openSuggestions: 2,
      questions: 2,
    });
    expect(byName('Guss')?.strategy).toMatchObject({ kind: 'gilt', reviewOn: '2027-02-15' });
    expect(byName('Kunststoff')?.strategy).toMatchObject({
      kind: 'entwurf',
      draftByReziproq: true,
      questions: 5,
    });
    expect(byName('Logistik')?.strategy.kind).toBe('keine');
    // Wert gegen Ziel (nur EBIT): Leiterplatten 74 von 180, Guss 180 von 220 T€ (Vorlage)
    const value = (name: string) => {
      const found = byName(name)?.value;
      return found ? [thousands(found.securedCents), thousands(found.targetCents)] : null;
    };
    expect(value('Leiterplatten')).toEqual([74, 180]);
    expect(value('Guss')).toEqual([180, 220]);
    expect(value('Logistik')).toEqual([18, 80]);
    expect(board.next).toMatchObject({
      groupName: 'Leiterplatten',
      levers: ['Bedarfe bündeln', 'Anforderungen auf Marktstandard'],
      partsDueOn: '2026-12-04',
      releasePlannedOn: '2026-12-09',
    });
    expect(board.dates.map((date) => [date.kind, date.groupName, date.date])).toEqual([
      ['freigabe', 'Leiterplatten', '2026-12-09'],
      ['review', 'Guss', '2027-02-15'],
    ]);
  });

  it('Warengruppe Leiterplatten: Supplier Map, Ziele, Team', async () => {
    const response = await get(janLuka, `/warengruppen/${leiterplatten}/ueberblick`);
    expect(response.status).toBe(200);
    const overview = categoryOverviewSchema.parse(response.body);
    expect(overview.group.lead?.name).toBe('Sara Ost');
    expect(overview.map?.rows.map((row) => [row.name, row.shareNow, row.shareTarget])).toEqual([
      ['Rheintal Elektronik', 38, 52],
      ['Saar Circuits', 27, 23],
      ['Donau Print', 18, 0],
      ['Moldau PCB', 9, 20],
      ['Drei kleinere', 8, 5],
    ]);
    const rheintal = overview.map?.rows[0];
    expect(rheintal?.relationshipId).not.toBeNull();
    expect(rheintal?.mandate).toBe('entwurf');
    expect(overview.goals).toHaveLength(7);
    expect(overview.goals[1]).toMatchObject({
      title: 'Reklamationen halbieren',
      values: '42 → 30 → 20',
      due: '2028-06-30',
    });
    expect(overview.team.map((member) => member.role)).toEqual(
      expect.arrayContaining(['lead', 'commodity_manager', 'buyer']),
    );
    expect(overview.value && thousands(overview.value.securedCents)).toBe(74);
  });

  it('Lieferanten erreichen weder Liste noch Warengruppe (T6-ST2)', async () => {
    const kim = supplierPeople.kimKaiser.id;
    expect([403, 404]).toContain((await get(kim, '/warengruppen-stand')).status);
    expect([403, 404]).toContain(
      (await get(kim, `/warengruppen/${leiterplatten}/ueberblick`)).status,
    );
  });
});
