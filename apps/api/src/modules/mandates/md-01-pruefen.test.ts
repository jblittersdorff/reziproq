import { hollmann, hollmannPeople, sql } from '@reziproq/db';
import {
  checkTerms,
  mailCommitmentsViewSchema,
  mandateTokenSchema,
  mandateViewSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { parseTermsLocally } from '../mails/mail-terms.js';

// MD-01 Ablauf 3 (K2-g.3, E-K2-53, T2-12): Reziproq prüft die Bedingungen einer Mail gegen das
// Mandat. Tom Weber bietet −4 % gegen eine verbindliche Prognose über 6 Monate (Regie-Signal
// „Mail mit Preis −4 %“). Beides liegt außerhalb des Mandats Rheintal (−1,5 bis −3 %, verbindlich
// höchstens 3 Monate): keine Antwort, die Mappe nennt Grenze und Abstand. Ohne bestätigtes Mandat
// entwirft Reziproq bei einem Fokuslieferanten ebenfalls keine Antwort.
describe('MD-01 Antworten gegen das Mandat prüfen (K2-g.3)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let release: (() => Promise<void>) | undefined;
  let rheintal: string;
  const janLuka = hollmannPeople.janLuka.id;

  async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject: janLuka })}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }
  /** Der Entwurf zur jüngsten Mail mit diesem Betreff */
  const draftOf = async (subject: string) => {
    const [row] = (
      await app.adminDb.execute<{ id: string }>(sql`
        select d.id from ai_draft d join filed_mail m on m.id = d.object_id
        where d.kind = 'commitment_from_mail' and m.subject = ${subject}
        order by d.id desc limit 1`)
    ).rows;
    if (!row) throw new Error(`Kein Entwurf zu ${subject}`);
    return mailCommitmentsViewSchema.parse(
      (await call('GET', `/postfach/entwuerfe/${row.id}`)).body,
    );
  };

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
    await call('POST', '/demo/regie/zuruecksetzen');
    await release?.();
    await app.close();
  });

  it('Bedingungen einer Mail: −4 % und 6 Monate verbindlich, außerhalb mit Abstand', () => {
    const terms = parseTermsLocally(
      'für 2027 können wir den Stückpreis um 4 % senken, wenn Hollmann uns eine verbindliche Prognose über 6 Monate gibt.',
    );
    expect(terms.map((term) => [term.key, term.value, term.unit])).toEqual([
      ['price', -4, 'percent'],
      ['forecast_binding', 6, 'months'],
    ]);
    const checks = checkTerms(
      [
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
      ],
      [...terms, { key: 'term', value: 2, unit: 'years', quote: '' }],
    );
    expect(checks.map((check) => [check.key, check.status, check.distance])).toEqual([
      ['price', 'outside', 1],
      ['forecast_binding', 'not_regulated', null],
      ['term', 'not_regulated', null],
    ]);
  });

  it('Ohne bestätigtes Mandat: bei einem Fokuslieferanten keine Antwort, Hinweis auf das Mandat', async () => {
    expect(await call('POST', '/demo/regie/signal', { key: 'mail_preis_rheintal' })).toMatchObject({
      status: 200,
      body: { status: 'applied' },
    });
    const draft = await draftOf('Preise 2027 und Prognose');
    expect(draft.mandate).toMatchObject({
      blocked: true,
      missing: true,
      version: null,
      checks: [],
    });
    expect(draft.reply.text).toBe('');
  });

  it('T2-12: Mit Mandat wird die Antwort mit −4 % nicht vorbereitet; die Mappe nennt Grenze und Abstand', async () => {
    const mandate = mandateViewSchema.parse(
      (await call('GET', `/beziehungen/${rheintal}/mandat`)).body,
    );
    if (!mandate.draft) throw new Error('Entwurf fehlt');
    const token = mandateTokenSchema.parse(
      (await call('POST', `/beziehungen/${rheintal}/mandat/token`, { versionId: mandate.draft.id }))
        .body,
    ).confirm;
    expect(
      (
        await call('POST', `/beziehungen/${rheintal}/mandat/bestaetigen`, {
          versionId: mandate.draft.id,
          token,
        })
      ).status,
    ).toBe(200);
    await call('POST', '/demo/regie/signal', { key: 'mail_preis_rheintal' });
    const draft = await draftOf('Preise 2027 und Prognose');
    expect(draft.mandate).toMatchObject({
      blocked: true,
      missing: false,
      version: 1,
      lead: 'Sara Ost',
    });
    expect(
      draft.mandate?.checks.map((check) => [check.key, check.status, check.distance, check.limit]),
    ).toEqual([
      [
        'price',
        'outside',
        1,
        'Zielkorridor −1,5 bis −3 % · Nachlass nur gegen Gegenleistung, etwa eine Prognose',
      ],
      ['forecast_binding', 'outside', 3, 'verbindlich höchstens 3 Monate'],
    ]);
    // Keine Antwort, aber die Zusage aus der Mail bleibt (Kapazitätsplan 2028 bis 11.12.)
    expect(draft.reply.text).toBe('');
    expect(draft.commitments.map((entry) => entry.title)).toEqual([
      expect.stringContaining('Kapazitätsplan 2028'),
    ]);
    // Weder Ton ändern noch freigeben
    expect(
      await call('POST', `/postfach/entwuerfe/${draft.draftId}/antwort`, { variant: 'kuerzer' }),
    ).toMatchObject({ status: 409, body: { code: 'ausserhalb_mandat' } });
    expect(
      await call('POST', `/postfach/entwuerfe/${draft.draftId}/freigabe-token`, {}),
    ).toMatchObject({ status: 409, body: { code: 'ausserhalb_mandat' } });
    // Die Aussagen nennen Grenze und Abstand (Kurz prüfen und Mappe)
    const [claims] = (
      await app.adminDb.execute<{ claims: { text: string }[] }>(sql`
        select claims from ai_draft where id = ${draft.draftId}`)
    ).rows;
    expect(claims?.claims.map((claim) => claim.text).slice(0, 2)).toEqual([
      'Antwort nicht vorbereitet · Preis −4 %: 1 Punkt außerhalb (Zielkorridor −1,5 bis −3 % · Nachlass nur gegen Gegenleistung, etwa eine Prognose)',
      'Antwort nicht vorbereitet · Prognose 6 Monate: +3 Monate außerhalb (verbindlich höchstens 3 Monate)',
    ]);
  });

  it('Eine Mail ohne Bedingung läuft wie bisher, mit Antwortentwurf', async () => {
    await call('POST', '/demo/regie/signal', { key: 'mail_kim_kaiser' });
    const draft = await draftOf('Musterteile Starrflex und 8D 4711');
    expect(draft.mandate).toBeNull();
    expect(draft.reply.text).toContain('So halten wir es fest');
  });
});
