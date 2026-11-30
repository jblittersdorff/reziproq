import { hollmann, hollmannPeople, sql, supplierPeople } from '@reziproq/db';
import { dataExportListSchema } from '@reziproq/shared';
import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { DataExportService } from '../data-export/data-export.service.js';

// BZ-01 (K2-e.5c, T2-S04): Bewertungen und Segment erscheinen in keinem Export und keiner Adresse
// für den Lieferanten. Geprüft als Kim Kaiser, Admin bei Rheintal Elektronik: jede Adresse zu
// Bewertungen, Runden, Segmenten, Mappe und Vorschlägen antwortet 403, und der Gesamtexport von
// Rheintal enthält keine Zeile davon. Den Link zum Bestätigen prüft T2-S02 (BL-01): Er zeigt nur
// geteilte Zusagen. Netz und Mandat gibt es noch nicht (K2-g).
describe('BZ-01 T2-S04: nichts davon für den Lieferanten', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let release: (() => Promise<void>) | undefined;
  let rheintal: string;
  const kim = supplierPeople.kimKaiser.id;

  async function call(subject: string, method: string, path: string) {
    return fetch(`${app.baseUrl}/api${path}`, {
      method,
      headers: { authorization: `Bearer ${await app.signToken({ subject })}` },
    });
  }

  beforeAll(async () => {
    app = await startTestApp();
    release = await seedHollmannExclusive(app.adminDb);
    const [row] = (
      await app.adminDb.execute<{ id: string }>(sql`
        select r.id from relationship r join organization o on o.id = r.supplier_org_id
        where r.buyer_org_id = ${hollmann.org.id} and o.name = 'Rheintal Elektronik'`)
    ).rows;
    if (!row) throw new Error('Rheintal fehlt im Seed');
    rheintal = row.id;
  }, hollmannTimeout);

  afterAll(async () => {
    await call(hollmannPeople.janLuka.id, 'POST', '/demo/regie/zuruecksetzen');
    await release?.();
    await app.close();
  });

  it('T2-S04: Bewertungen, Runden, Segmente, Mappe und Vorschläge antworten dem Lieferanten mit 403', async () => {
    const paths = [
      '/beziehungen/segmente',
      '/beziehungen/segmente/runde',
      `/mappe/segment/${rheintal}`,
      '/portfolio/open',
      '/portfolio/matrix',
      '/rounds',
      `/ratings/relationship/${rheintal}/segmentation`,
      `/ratings/relationship/${rheintal}/decisions`,
    ];
    const statuses = await Promise.all(
      paths.map(async (path) => [path, (await call(kim, 'GET', path)).status] as const),
    );
    expect(statuses).toEqual(paths.map((path) => [path, 403]));
    // Auch nichts, was nur über ein Token entschiede
    expect((await call(kim, 'POST', `/mappe/segment/${rheintal}/freigabe-token`)).status).toBe(403);
  });

  it('T2-S04: Der Gesamtexport von Rheintal enthält keine Bewertung, keine Runde, kein Segment und keinen Vorschlag', async () => {
    const requested = dataExportListSchema.parse(
      await (await call(kim, 'POST', '/einstellungen/export')).json(),
    );
    const id = requested.exports[0]?.id ?? '';
    await app.app
      .get(DataExportService)
      .process({ exportId: id, orgId: supplierPeople.kimKaiser.orgId, userId: kim });
    const response = await call(kim, 'GET', `/einstellungen/export/${id}/datei`);
    expect(response.status).toBe(200);
    const zip = unzipSync(new Uint8Array(await response.arrayBuffer()));
    // Der Export ist nicht leer: die Beziehung zu Hollmann steht darin
    expect(strFromU8(zip['relationship.csv'] ?? new Uint8Array())).toContain(rheintal);
    const rows = (table: string) => {
      const text = strFromU8(zip[`${table}.csv`] ?? new Uint8Array()).trim();
      // Kopfzeile ohne Daten zählt nicht
      return text ? text.split('\n').length - 1 : 0;
    };
    for (const table of [
      'rating',
      'rating_assignment',
      'segmentation_round',
      'segment_decision',
      'segment_model',
      'segment_criterion',
      'segment_type',
    ]) {
      expect(rows(table), table).toBe(0);
    }
    // Entwürfe von Reziproq zu Bewertung, Segment und Runde gehören der Käuferorganisation
    const drafts = strFromU8(zip['ai_draft.csv'] ?? new Uint8Array());
    for (const kind of ['rating_prefill', 'segment_proposal', 'round_proposal']) {
      expect(drafts, kind).not.toContain(kind);
    }
    // Die eigene Seite der Beziehung ja, die des Käufers mit Fokus und Segment nicht
    const sides = strFromU8(zip['relationship_side.csv'] ?? new Uint8Array());
    expect(sides).not.toContain(hollmann.org.id);
  }, 60_000);
});
