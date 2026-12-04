import {
  hollmann,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
  withTenant,
} from '@reziproq/db';
import {
  akteCounterpartSchema,
  akteSharedSchema,
  customerAkteHeadSchema,
  customerListSchema,
  customerRatingResponseSchema,
  supplierFrictionResponseSchema,
  supplierNotesSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// LP-01 (K5-b.1, T5-08 bis T5-10): Akte von Rheintal Elektronik zu ihren Kunden Hollmann und
// Halder, gegen die echte API im Demo-Mandanten Hollmann (Mo 23.11.2026). Gemeinsam ist die Akte
// des Käufers gespiegelt (dieselben Zahlen, links die eigene Seite), Nur für dich (Kundenwert,
// Notizen) sieht Hollmann nie, und zwischen den Akten Hollmann und Halder fließt nichts.

const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
if (!rheintal) throw new Error('Rheintal fehlt im Seed');
const akte = rheintal.relationshipId;
const kim = supplierPeople.kimKaiser.id;
const janLuka = hollmannPeople.janLuka.id;
const rheintalPeople = [
  supplierPeople.kimKaiser,
  supplierPeople.tomWeber,
  supplierPeople.leaBrandt,
  supplierPeople.miaKuhn,
  supplierPeople.nilsOtt,
].map((person) => person.name);

describe('LP-01 Akte beim Lieferanten (Rheintal, Hollmann, Halder)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let release: (() => Promise<void>) | undefined;
  let halder = '';
  let rheintalOrg = '';

  async function call(path: string, subject: string = kim, init: RequestInit = {}) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject })}`,
        ...(init.body ? { 'content-type': 'application/json' } : {}),
      },
    });
    return { status: response.status, body: (await response.json()) as unknown };
  }

  beforeAll(async () => {
    app = await startTestApp();
    release = await seedHollmannExclusive(app.adminDb);
    const [row] = (
      await app.adminDb.execute<{ halder: string; supplier: string }>(sql`
        select h.id as halder, r.supplier_org_id as supplier from relationship r
        join relationship h on h.supplier_org_id = r.supplier_org_id
          and h.buyer_org_id = ${hollmann.halder.id}
        where r.id = ${akte}`)
    ).rows;
    halder = row?.halder ?? '';
    rheintalOrg = row?.supplier ?? '';
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('Kopf: euer Kunde, Typ geteilt am 15.10., Leiterplatten, Ansprechpartner, JBP am 04.12.', async () => {
    const response = await call(`/kunden/${akte}/kopf`);
    expect(response.status).toBe(200);
    const head = customerAkteHeadSchema.parse(response.body);
    expect(head).toMatchObject({
      name: 'Hollmann Antriebe',
      status: 'active',
      relationshipType: { name: 'Strategisch' },
      productLine: 'Leiterplatten',
      rating: 'A',
      // E-K5-10: der geteilte SRO des Kunden; die Vorlage nennt Sara Ost
      contact: { name: hollmannPeople.janLuka.name, teamRole: 'sro' },
    });
    expect(head.relationshipType?.sharedAt.slice(0, 10)).toBe('2026-10-15');
    expect(head.nextMeeting).toMatchObject({ type: 'jbp', title: 'JBP mit Rheintal Elektronik' });
  });

  it('T5-08, T5-10: Gemeinsam ist die Akte von Hollmann gespiegelt, mit denselben Zahlen', async () => {
    const own = akteSharedSchema.parse((await call(`/kunden/${akte}/gemeinsam`)).body);
    const buyer = akteSharedSchema.parse(
      (await call(`/beziehungen/${akte}/gemeinsam`, janLuka)).body,
    );
    expect(own.counterpart).toBe('Hollmann Antriebe');
    // Mini-Spiegel: links ihr (Rheintal), rechts Hollmann; Hollmann sieht dieselben Zahlen
    expect(own.quota).toEqual({ own: buyer.quota.counterpart, counterpart: buyer.quota.own });
    expect(own.quota.own.percent).toBe(78);
    expect(own.quota.counterpart.percent).toBe(90);
    // Dieselben Zusagen; wer bestätigen muss, steht spiegelbildlich
    const mirror = { awaiting_own: 'awaiting_counterpart', awaiting_counterpart: 'awaiting_own' };
    expect(own.commitments.map((entry) => entry.id)).toEqual(
      buyer.commitments.map((entry) => entry.id),
    );
    for (const [index, entry] of own.commitments.entries()) {
      const theirs = buyer.commitments[index];
      expect(entry.enteredBy).toBe(theirs?.enteredBy);
      const state = theirs?.state ?? 'open';
      expect(entry.state).toBe(mirror[state as keyof typeof mirror] ?? state);
    }
    expect(own.kept).toEqual(buyer.kept);
    expect(own.weeks.map((entry) => entry.id)).toEqual(buyer.weeks.map((entry) => entry.id));
    // Plan, Spielregeln und Scorecard: dieselben Objekte
    expect(own.plan).toEqual(buyer.plan);
    expect(own.rules).toMatchObject({
      typeName: 'Strategisch',
      status: 'shared',
      since: buyer.rules?.since,
      unshared: false,
    });
    expect(own.scorecard?.kpis).toEqual(buyer.scorecard?.kpis);
    expect(own.scorecard?.signed).toEqual({
      own: buyer.scorecard?.signed.counterpart,
      counterpart: buyer.scorecard?.signed.own,
    });
    expect(own.feedback.map((wave) => ({ own: wave.own, counterpart: wave.counterpart }))).toEqual(
      buyer.feedback.map((wave) => ({ own: wave.counterpart, counterpart: wave.own })),
    );
  });

  it('Team: das ganze eigene Team, von Hollmann nur die geteilten (SRO und Sponsorin)', async () => {
    const own = akteSharedSchema.parse((await call(`/kunden/${akte}/gemeinsam`)).body);
    expect(own.team.own.map((member) => member.name).sort()).toEqual([...rheintalPeople].sort());
    expect(own.team.own.find((member) => member.name === 'Kim Kaiser')?.teamRole).toBe('sponsor');
    expect(own.team.counterpart).toEqual([
      { name: hollmannPeople.janLuka.name, teamRole: 'sro' },
      { name: hollmannPeople.maraWeiss.name, teamRole: 'sponsor' },
    ]);
  });

  it('Von Hollmann: nur, was Hollmann geteilt hat, mit den Pflichten der Spielregeln', async () => {
    const response = await call(`/kunden/${akte}/geteilt`);
    expect(response.status).toBe(200);
    const view = akteCounterpartSchema.parse(response.body);
    expect(view.counterpart).toBe('Hollmann Antriebe');
    expect(view.items.length).toBeGreaterThan(0);
    for (const item of view.items) {
      expect(rheintalPeople).not.toContain(item.personName);
    }
    const buyer = akteCounterpartSchema.parse(
      (await call(`/beziehungen/${akte}/geteilt`, janLuka)).body,
    );
    expect(view.obligations).toEqual(buyer.obligations);
    expect(view.obligations?.items.length).toBeGreaterThan(0);
  });

  it('T5-09: Nur für dich mit Kundenwert und Notizen, die Akte Halder hat ihre eigenen', async () => {
    const rating = customerRatingResponseSchema.parse(
      (await call(`/kunden/${akte}/kundenwert`)).body,
    );
    expect(rating).toMatchObject({
      rating: {
        rating: 'A',
        productLine: 'Leiterplatten',
        year: 2026,
        revenue: { amountCents: 420_000_000, currency: 'EUR' },
        sharePercent: 38,
        updatedByName: 'Kim Kaiser',
      },
      canEdit: true,
    });
    const notes = supplierNotesSchema.parse((await call(`/kunden/${akte}/notizen`)).body);
    expect(notes.notes.map((note) => [note.text, note.authorName, note.own])).toEqual([
      ['Mehr als 1,5 % nur mit Mengenzusage 2028', 'Kim Kaiser', true],
      ['Preisgleitklausel nur in beide Richtungen', 'Lea Brandt', false],
      ['6 Wochen ab April nur mit zweiter Schicht auf SMT-Linie 2', 'Mia Kuhn', false],
    ]);

    const halderRating = customerRatingResponseSchema.parse(
      (await call(`/kunden/${halder}/kundenwert`)).body,
    );
    expect(halderRating.rating?.rating).toBe('B');
    const halderNotes = supplierNotesSchema.parse((await call(`/kunden/${halder}/notizen`)).body);
    expect(halderNotes.notes.map((note) => note.text)).toEqual([
      'Rahmenvertrag Halder läuft bis 30.06.2027',
    ]);
  });

  it('K5-e.2 (LA-01 KN-48): Reibung mit Hollmann aus den eigenen Daten, Halder ohne', async () => {
    const response = supplierFrictionResponseSchema.parse(
      (await call(`/kunden/${akte}/reibung`)).body,
    );
    expect(response.friction).toMatchObject({
      events: 23,
      lowCents: 7_000_000,
      highCents: 10_000_000,
      floor: { discountPercent: 1.5, bindingMonths: 3 },
    });
    expect(
      response.friction?.parts.map((part) => [
        part.key,
        part.lowCents,
        part.highCents,
        part.source,
      ]),
    ).toEqual([
      ['sonderschichten', 3_800_000, 5_200_000, 'Fertigungsdaten'],
      ['expressfracht', 1_800_000, 2_600_000, 'Rechnungen Spedition'],
      ['ruesten_ausschuss', 1_400_000, 2_200_000, 'Fertigungsdaten'],
    ]);
    // Die Akte Halder hat ihre eigene Reibung (hier keine); nichts aus der Akte Hollmann
    const halderFriction = supplierFrictionResponseSchema.parse(
      (await call(`/kunden/${halder}/reibung`)).body,
    );
    expect(halderFriction.friction).toBeNull();
  });

  it('K5-b.3a: Kunden mit Typ, eigener Einordnung und Umsatz, je Akte für sich', async () => {
    const list = customerListSchema.parse((await call('/kunden')).body);
    const hollmannCard = list.customers.find((entry) => entry.relationshipId === akte);
    const halderCard = list.customers.find((entry) => entry.relationshipId === halder);
    expect(hollmannCard).toMatchObject({
      name: 'Hollmann Antriebe',
      relationshipType: 'Strategisch',
      rating: 'A',
      revenue: { amountCents: 420_000_000, currency: 'EUR' },
      revenueYear: 2026,
      planWaiting: false,
    });
    expect(halderCard).toMatchObject({ name: 'Halder Maschinenbau', rating: 'B' });
  });

  it('Hollmann erreicht nichts davon: 403 und in der Sitzung weder Zeilen noch Anzahlen', async () => {
    for (const path of ['kopf', 'gemeinsam', 'geteilt', 'kundenwert', 'notizen', 'reibung']) {
      expect((await call(`/kunden/${akte}/${path}`, janLuka)).status).toBe(403);
    }
    const counts = await withTenant(
      app.adminDb,
      { userId: janLuka, organizationId: hollmann.org.id },
      async (tx) => ({
        ratings: (
          await tx.execute<{ n: number }>(sql`select count(*)::int as n from customer_rating`)
        ).rows[0]?.n,
        notes: (await tx.execute<{ n: number }>(sql`select count(*)::int as n from supplier_note`))
          .rows[0]?.n,
        // K5-e.2 (T5-LA3): Herleitung und Untergrenze sieht Hollmann nie, auch keine Anzahl
        friction: (
          await tx.execute<{ n: number }>(sql`select count(*)::int as n from supplier_friction`)
        ).rows[0]?.n,
      }),
    );
    expect(counts).toEqual({ ratings: 0, notes: 0, friction: 0 });
  });

  it('T5-15: im Kontext eines Kunden zeigt die Datenbank nur dessen Zeilen', async () => {
    const visible = (customer: string | null) =>
      withTenant(
        app.adminDb,
        { userId: kim, organizationId: rheintalOrg, customerOrganizationId: customer },
        async (tx) =>
          (
            await tx.execute<{ text: string }>(sql`select text from supplier_note order by text`)
          ).rows.map((row) => row.text),
      );
    expect(await visible(hollmann.halder.id)).toEqual([
      'Rahmenvertrag Halder läuft bis 30.06.2027',
    ]);
    expect(await visible(hollmann.org.id)).toHaveLength(3);
    expect(await visible(null)).toEqual([]);
  });

  it('Notiz anlegen und die eigene löschen; eine fremde Notiz gibt es zum Löschen nicht', async () => {
    const created = await call(`/kunden/${akte}/notizen`, kim, {
      method: 'POST',
      body: JSON.stringify({ text: 'Rüstzeiten SMT im Januar prüfen', context: 'für das JBP' }),
    });
    expect(created.status).toBe(201);
    const after = supplierNotesSchema.parse(created.body);
    const mine = after.notes.find((note) => note.text === 'Rüstzeiten SMT im Januar prüfen');
    expect(mine).toMatchObject({ context: 'für das JBP', authorName: 'Kim Kaiser', own: true });
    const lea = after.notes.find((note) => note.authorName === 'Lea Brandt');
    expect(
      (await call(`/kunden/${akte}/notizen/${lea?.id}`, kim, { method: 'DELETE' })).status,
    ).toBe(404);
    const removed = await call(`/kunden/${akte}/notizen/${mine?.id}`, kim, { method: 'DELETE' });
    expect(removed.status).toBe(200);
    expect(supplierNotesSchema.parse(removed.body).notes).toHaveLength(3);
  });

  it('Kundenwert ändern; ein Umsatz ohne Jahr ist kein gültiger Kundenwert', async () => {
    const saved = await call(`/kunden/${halder}/kundenwert`, kim, {
      method: 'PUT',
      body: JSON.stringify({
        rating: 'A',
        productLine: 'Leiterplatten',
        year: 2026,
        revenue: { amountCents: 110_000_000, currency: 'EUR' },
        sharePercent: 10,
      }),
    });
    expect(saved.status).toBe(200);
    expect(customerRatingResponseSchema.parse(saved.body).rating).toMatchObject({
      rating: 'A',
      sharePercent: 10,
      updatedByName: 'Kim Kaiser',
    });
    const invalid = await call(`/kunden/${halder}/kundenwert`, kim, {
      method: 'PUT',
      body: JSON.stringify({
        rating: 'B',
        productLine: null,
        year: null,
        revenue: { amountCents: 1, currency: 'EUR' },
        sharePercent: null,
      }),
    });
    expect(invalid.status).toBe(400);
    // Hollmann bleibt unberührt
    const hollmannRating = customerRatingResponseSchema.parse(
      (await call(`/kunden/${akte}/kundenwert`)).body,
    );
    expect(hollmannRating.rating?.sharePercent).toBe(38);
  });
});
