import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Database,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
} from '@reziproq/db';
import {
  agendaReleaseSchema,
  type MeetingDocuments,
  meetingDocumentsSchema,
  type PromptEvent,
  promptEventSchema,
} from '@reziproq/shared';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileStoreDir } from '../../common/file-store.js';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { rheintalCapacityPlan, samplePdf } from '../../testing/sample-files.js';
import { startTestApp } from '../../testing/test-app.js';
import { ModelGateway } from '../ai-gateway/model-gateway.js';
import { PromptLog } from '../prompt/prompt-log.js';

// DK-01 Schritt 2 und KI-18 schlank (K3-d.1, T3-07, E-K3-23) gegen den JBP Rheintal im Demo-Mandanten
// Hollmann: Jan-Luka lädt den Kapazitätsplan (PPTX) und den Qualitätsbericht (PDF) hoch. Reziproq
// ordnet beide dem richtigen Punkt zu, liest den Text je Folie oder Seite, und Frag Reziproq findet
// ihn mit Fundstelle. Umhängen geht von Hand; der Lieferant sieht interne Unterlagen nicht.
describe('T3-07 Unterlagen zum JBP Rheintal', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const relationshipId =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';
  const jbp = '4e0a0000-0000-7000-8000-000000000501';
  const base = `/suppliers/${relationshipId}/termine/${jbp}/unterlagen`;

  async function call(user: string, method: string, path: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject: user })}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }
  async function upload(name: string, bytes: Uint8Array, agendaItemId?: string) {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(bytes)]), name);
    if (agendaItemId) form.append('agendaItemId', agendaItemId);
    const response = await fetch(`${app.baseUrl}/api${base}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await app.signToken({ subject: janLuka })}` },
      body: form,
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }
  const byTitle = (state: MeetingDocuments, title: string) =>
    state.documents.find((entry) => entry.title === title);

  beforeAll(async () => {
    app = await startTestApp({
      configure: (builder) => builder.overrideProvider(PromptLog).useValue({ write: () => {} }),
    });
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    // Drehbuch K3 Schritt 2: Agenda freigegeben, die Punkte stehen im Termin (K3-c.2)
    const briefing = `/suppliers/${relationshipId}/termine/${jbp}/briefing/freigabe`;
    const preview = agendaReleaseSchema.parse((await call(janLuka, 'GET', briefing)).body);
    expect((await call(janLuka, 'POST', briefing, { token: preview.token, skip: [] })).status).toBe(
      200,
    );
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      app.app.get(ModelGateway).testModel = null;
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('T3-07: Reziproq ordnet den Kapazitätsplan Punkt 6 und den Qualitätsbericht Punkt 2 zu', async () => {
    const pptx = await upload('Rheintal_Kapazitaet_2028.pptx', rheintalCapacityPlan());
    expect(pptx.status).toBe(200);
    const pdf = await upload(
      'Qualitaetsbericht_Oktober.pdf',
      samplePdf([
        ['Qualitätsbericht Oktober', 'Rheintal Elektronik, Werk Lahr'],
        ['Liefertreue', 'Oktober 94 %, bester Monat des Jahres'],
        ['Reklamationen', 'Zwei Reklamationen, beide geschlossen'],
        ['Maßnahmen', 'Zweite Schicht im Versand seit September'],
      ]),
    );
    expect(pdf.status).toBe(200);
    const state = meetingDocumentsSchema.parse(pdf.body);
    expect(byTitle(state, 'Kapazitätsplan 2028')).toMatchObject({
      kind: 'pptx',
      fileName: 'Rheintal_Kapazitaet_2028.pptx',
      pages: 6,
      shownPages: 5,
      status: 'ready',
      agendaPosition: 6,
      agendaTitle: 'Kapazität 2028 und zweite SMT-Linie',
      assignedBy: 'reziproq',
      fontPages: [3],
      shared: false,
      uploadedByName: hollmannPeople.janLuka.name,
      uploadedBySide: 'buyer',
    });
    expect(byTitle(state, 'Qualitätsbericht Oktober')).toMatchObject({
      kind: 'pdf',
      pages: 4,
      shownPages: 4,
      agendaPosition: 2,
      agendaTitle: 'Liefertreue und Qualität',
      assignedBy: 'reziproq',
      fontPages: [],
    });
    // Die Datei liegt unverändert in der Ablage
    const [row] = (
      await db.execute<{ file_key: string; file_hash: string }>(
        sql`select file_key, file_hash from document where title = 'Kapazitätsplan 2028'`,
      )
    ).rows;
    expect(row?.file_key).toMatch(/\/unterlagen\//);
    expect(existsSync(join(fileStoreDir(), row?.file_key ?? 'fehlt'))).toBe(true);
  });

  it('T3-07: Frag Reziproq findet den Text mit Fundstelle (Folie)', async () => {
    const gateway = app.app.get(ModelGateway);
    let found: unknown;
    gateway.testModel = new MockLanguageModelV4({
      doStream: async (options) => {
        const result = options.prompt
          .filter((message) => message.role === 'tool')
          .flatMap((message) => message.content)
          .find((part) => part.type === 'tool-result');
        const usage = {
          inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 5, text: 5, reasoning: 0 },
        };
        if (!result) {
          return {
            stream: simulateReadableStream({
              chunks: [
                { type: 'stream-start' as const, warnings: [] },
                {
                  type: 'tool-call' as const,
                  toolCallId: 'c1',
                  toolName: 'unterlagen_suchen',
                  input: JSON.stringify({ suchbegriff: 'zweite SMT-Linie' }),
                },
                {
                  type: 'finish' as const,
                  finishReason: { unified: 'tool-calls' as const, raw: undefined },
                  usage,
                },
              ],
            }),
          };
        }
        found = result.output.type === 'json' ? result.output.value : null;
        const hit = (found as { treffer: { datei: string; fundstelle: string }[] }).treffer[0];
        return {
          stream: simulateReadableStream({
            chunks: [
              { type: 'stream-start' as const, warnings: [] },
              { type: 'text-start' as const, id: 't1' },
              {
                type: 'text-delta' as const,
                id: 't1',
                delta: `Steht in ${hit?.datei}, ${hit?.fundstelle}.`,
              },
              { type: 'text-end' as const, id: 't1' },
              {
                type: 'finish' as const,
                finishReason: { unified: 'stop' as const, raw: undefined },
                usage,
              },
            ],
          }),
        };
      },
    });
    const res = await app.post(
      '/api/prompt',
      { messages: [{ role: 'user', content: 'Was plant Rheintal zur zweiten SMT-Linie?' }] },
      await app.signToken({
        subject: janLuka,
        claims: { 'urn:zitadel:iam:org:project:test-project:roles': { nutzer: { '1': 'test' } } },
      }),
    );
    expect(res.status).toBe(200);
    const events: PromptEvent[] = (await res.text())
      .trim()
      .split('\n')
      .map((line) => promptEventSchema.parse(JSON.parse(line)));
    const text = events.map((event) => (event.type === 'text' ? event.delta : '')).join('');
    expect(text).toBe('Steht in Rheintal_Kapazitaet_2028.pptx, Folie 3.');
    expect(found).toMatchObject({
      treffer: [
        {
          titel: 'Kapazitätsplan 2028',
          fundstelle: 'Folie 3',
          termin: 'JBP mit Rheintal Elektronik',
          punkt: 'Punkt 6 · Kapazität 2028 und zweite SMT-Linie',
          link: `/termine/${jbp}?phase=vorbereiten`,
        },
      ],
    });
  });

  it('Umhängen von Hand: danach gilt die Wahl der Person', async () => {
    const before = meetingDocumentsSchema.parse((await call(janLuka, 'GET', base)).body);
    const plan = byTitle(before, 'Kapazitätsplan 2028');
    const point3 = before.agenda.find((item) => item.position === 3);
    const moved = await call(janLuka, 'PUT', `${base}/${plan?.id}`, {
      agendaItemId: point3?.id,
    });
    expect(moved.status).toBe(200);
    expect(byTitle(meetingDocumentsSchema.parse(moved.body), 'Kapazitätsplan 2028')).toMatchObject({
      agendaPosition: 3,
      assignedBy: 'human',
    });
    // Ein Punkt eines anderen Termins geht nicht
    expect(
      (
        await call(janLuka, 'PUT', `${base}/${plan?.id}`, {
          agendaItemId: '4e0a0000-0000-7000-8000-000000000000',
        })
      ).status,
    ).toBe(404);
  });

  it('nur PDF und PPTX; der Lieferant sieht interne Unterlagen nicht', async () => {
    const text = await upload('notiz.txt', new TextEncoder().encode('Nur Text'));
    expect(text).toMatchObject({ status: 409, body: { code: 'format_nicht_unterstuetzt' } });
    expect((await call(supplierPeople.kimKaiser.id, 'GET', base)).status).toBe(403);
    // Auch nicht mit der eigenen Session über die Datenbank (RLS): intern heißt nur Hollmann
    const visible = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('app.org_id', ${supplierPeople.kimKaiser.orgId}, true)`,
      );
      await tx.execute(sql`select set_config('app.user_id', ${supplierPeople.kimKaiser.id}, true)`);
      await tx.execute(sql`set local role reziproq_app`);
      return (await tx.execute(sql`select id from document`)).rows;
    });
    expect(visible).toEqual([]);
  });

  it('Entfernen löscht Zeile, Seiten und Datei', async () => {
    const before = meetingDocumentsSchema.parse((await call(janLuka, 'GET', base)).body);
    const report = byTitle(before, 'Qualitätsbericht Oktober');
    const [row] = (
      await db.execute<{ file_key: string }>(
        sql`select file_key from document where id = ${report?.id ?? ''}`,
      )
    ).rows;
    const removed = await call(janLuka, 'DELETE', `${base}/${report?.id}`);
    expect(removed.status).toBe(200);
    expect(byTitle(meetingDocumentsSchema.parse(removed.body), 'Qualitätsbericht Oktober')).toBe(
      undefined,
    );
    const pages = await db.execute(
      sql`select 1 from document_page where document_id = ${report?.id ?? ''}`,
    );
    expect(pages.rows).toEqual([]);
    expect(existsSync(join(fileStoreDir(), row?.file_key ?? 'fehlt'))).toBe(false);
  });
});
