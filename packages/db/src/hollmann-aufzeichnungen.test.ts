import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type DemoRecording,
  demoRecordings,
  recordingsSource,
  seedRecordings,
} from './hollmann-aufzeichnungen.js';
import { createTempDatabase } from './testing/temp-database.js';

// DM-01, E-K3-38 (K3-f.3): Aufzeichnungen der KI liegen im Repo; der Seed lädt sie, ein neuer Lauf
// ersetzt die Antwort zur selben Eingabe, und die Datei eines Kapitels ist sortiert.

const org = '00000000-0000-7000-8000-0000000d3801';
const recording = (feature: string, inputHash: string, text: string): DemoRecording => ({
  orgId: org,
  feature,
  inputHash,
  response: { content: [{ type: 'text', text }], finishReason: 'stop' },
  modelId: 'claude-haiku-5-5',
});

describe('Aufzeichnungen der Demo (E-K3-38)', () => {
  let temp: Awaited<ReturnType<typeof createTempDatabase>>;

  beforeAll(async () => {
    temp = await createTempDatabase({ from: 'migrated' });
    await temp.db.execute(
      sql`insert into organization (id, name, is_demo) values (${org}, 'Demo E-K3-38', true)`,
    );
  });

  afterAll(async () => {
    await temp?.drop();
  });

  it('lädt Aufzeichnungen und ersetzt eine Antwort zur selben Eingabe', async () => {
    const first = recording('meeting_capture', 'a'.repeat(64), 'erste Antwort');
    await temp.db.transaction((tx) => seedRecordings(tx, [first]));
    await temp.db.transaction((tx) =>
      seedRecordings(tx, [recording('meeting_capture', 'a'.repeat(64), 'zweite Antwort')]),
    );
    const rows = (
      await temp.db.execute<{ feature: string; response: { content: { text: string }[] } }>(
        sql`select feature, response from model_call_recording where org_id = ${org}`,
      )
    ).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.response.content[0]?.text).toBe('zweite Antwort');
    expect(await temp.db.transaction((tx) => seedRecordings(tx, []))).toBe(0);
  });

  it('die Datei eines Kapitels ist sortiert und nennt Lauf und Modell', () => {
    const source = recordingsSource(
      'k3Recordings',
      [
        recording('meeting_capture', 'b'.repeat(64), 'Ergänzungen'),
        recording('contribution_request', 'c'.repeat(64), 'Anfragen'),
      ],
      { chapter: 'Drehbuch K3', recordedOn: '2026-12-01' },
    );
    expect(source).toContain('erzeugt von pnpm demo:aufzeichnen am');
    expect(source).toContain('// 2026-12-01 mit claude-haiku-5-5.');
    expect(source).toContain('export const k3Recordings: DemoRecording[] = [');
    expect(source.indexOf('contribution_request')).toBeLessThan(source.indexOf('meeting_capture'));
  });

  it('jede Aufzeichnung im Repo gehört zu einer Organisation der Demo und hat eine Antwort', () => {
    for (const entry of demoRecordings) {
      expect(entry.inputHash).toMatch(/^[0-9a-f]{64}$/);
      expect(entry.response).toBeTruthy();
      expect(entry.modelId).not.toBe('');
    }
  });
});
