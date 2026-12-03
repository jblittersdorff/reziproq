import {
  type Database,
  hollmann,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
} from '@reziproq/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { ContextRejectedError } from './gateway-errors.js';
import { type GatewayContext, ModelGateway } from './model-gateway.js';

// LP-01 (K5-a.3): Den Kontext eines Laufs liefert genau eine Beziehung, technisch im Gateway geprüft.
// Rheintal Elektronik ist nur Lieferant: ein Aufruf ohne Beziehung oder mit der Beziehung eines
// anderen Lieferanten gibt es nicht (in model_call als rejected_context); mit der eigenen Beziehung
// zu Hollmann geht er. Hollmann als Käufer darf ohne Beziehung rufen, aber nicht mit einer fremden.
describe('LP-01 Kontext je Beziehung im Gateway (Hollmann)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  let gateway: ModelGateway;
  const kim = supplierPeople.kimKaiser.id;
  const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
  const nordwerk = hollmannSuppliers.find((entry) => entry.key === 'nordwerk');
  let rheintalOrg = '';
  let halder = '';

  const rejected = async () =>
    Number(
      (
        await db.execute<{ count: number }>(sql`select count(*)::int as count from model_call
          where outcome = 'rejected_context'`)
      ).rows[0]?.count ?? 0,
    );
  const asRheintal = (relationshipId?: string): GatewayContext => ({
    orgId: rheintalOrg,
    userId: kim,
    feature: 'prompt',
    ...(relationshipId ? { relationshipId } : {}),
  });
  const asHollmann = (relationshipId?: string): GatewayContext => ({
    orgId: hollmann.org.id,
    userId: hollmannPeople.janLuka.id,
    feature: 'prompt',
    ...(relationshipId ? { relationshipId } : {}),
  });

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    gateway = app.app.get(ModelGateway);
    const [row] = (
      await db.execute<{
        supplier: string;
        halder: string;
      }>(sql`select r.supplier_org_id as supplier,
          (select h.id from relationship h where h.buyer_org_id = ${hollmann.halder.id}
            and h.supplier_org_id = r.supplier_org_id) as halder
        from relationship r where r.id = ${rheintal?.relationshipId ?? ''}`)
    ).rows;
    rheintalOrg = row?.supplier ?? '';
    halder = row?.halder ?? '';
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app.close();
  });

  it('Lieferant ohne Beziehung: kein Aufruf, protokolliert', async () => {
    const before = await rejected();
    await expect(gateway.beginStep(asRheintal())).rejects.toBeInstanceOf(ContextRejectedError);
    expect(await rejected()).toBe(before + 1);
  });

  it('Lieferant mit der Beziehung eines anderen Lieferanten: kein Aufruf', async () => {
    await expect(gateway.beginStep(asRheintal(nordwerk?.relationshipId))).rejects.toBeInstanceOf(
      ContextRejectedError,
    );
  });

  it('Lieferant mit einer eigenen Beziehung (Hollmann oder Halder, je für sich): Aufruf geht', async () => {
    for (const relationshipId of [rheintal?.relationshipId, halder]) {
      const finish = await gateway.beginStep(asRheintal(relationshipId));
      expect(typeof finish).toBe('function');
    }
  });

  it('Käufer ohne Beziehung geht, mit einer fremden Beziehung (Halder und Rheintal) nicht', async () => {
    expect(typeof (await gateway.beginStep(asHollmann()))).toBe('function');
    expect(typeof (await gateway.beginStep(asHollmann(rheintal?.relationshipId)))).toBe('function');
    await expect(gateway.beginStep(asHollmann(halder))).rejects.toBeInstanceOf(
      ContextRejectedError,
    );
  });
});
