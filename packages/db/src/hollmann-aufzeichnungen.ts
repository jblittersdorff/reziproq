import { sql } from 'drizzle-orm';
import { k3Recordings } from './hollmann-aufzeichnungen-k3.js';
import { k5Recordings } from './hollmann-aufzeichnungen-k5.js';
import { modelCallRecording } from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// DM-01, E-K3-38 (K3-f.3): Aufzeichnungen der KI für die Drehbücher, im Repo. `pnpm demo:aufzeichnen`
// spielt Drehbuch K3 einmal im Modus Aufzeichnen mit dem Modell durch und schreibt die Antworten in
// `hollmann-aufzeichnungen-k3.ts`; `pnpm demo:hollmann` lädt sie. Abspielen findet sie über
// Funktion und Hash der Eingabe (IDs als Platzhalter), in Vorschau und E2E gleich. Zahlen schreibt
// nie das Modell; Briefing und Folientitel schreibt der Code.

export interface DemoRecording {
  /** Organisation, die das Modell gefragt hat (feste IDs des Seeds) */
  orgId: string;
  feature: string;
  inputHash: string;
  /** Antwort wie in `model_call_recording`, IDs als Platzhalter */
  response: unknown;
  modelId: string;
}

/** Alle Aufzeichnungen der Demo, je Kapitel eine Datei */
export const demoRecordings: readonly DemoRecording[] = [...k3Recordings, ...k5Recordings];

/** Lädt die Aufzeichnungen; eine vorhandene zur selben Eingabe wird ersetzt */
export async function seedRecordings(
  tx: TenantTransaction,
  recordings: readonly DemoRecording[] = demoRecordings,
) {
  if (recordings.length === 0) return 0;
  await tx
    .insert(modelCallRecording)
    .values(recordings.map((entry) => ({ ...entry, response: entry.response as object })))
    .onConflictDoUpdate({
      target: [modelCallRecording.orgId, modelCallRecording.feature, modelCallRecording.inputHash],
      set: { response: sql`excluded.response`, modelId: sql`excluded.model_id` },
    });
  return recordings.length;
}

/**
 * Quelltext der Datei eines Kapitels aus den Zeilen von `model_call_recording`, sortiert, damit ein
 * neuer Lauf mit denselben Antworten dieselbe Datei ergibt
 */
export function recordingsSource(
  name: string,
  rows: readonly DemoRecording[],
  { chapter, recordedOn }: { chapter: string; recordedOn: string },
) {
  const sorted = [...rows].sort(
    (a, b) =>
      a.feature.localeCompare(b.feature) ||
      a.inputHash.localeCompare(b.inputHash) ||
      a.orgId.localeCompare(b.orgId),
  );
  const models = [...new Set(sorted.map((entry) => entry.modelId))].join(', ') || '–';
  return [
    `// DM-01, E-K3-38: Aufzeichnungen der KI für ${chapter}, erzeugt von pnpm demo:aufzeichnen am`,
    `// ${recordedOn} mit ${models}. Nicht von Hand ändern; ein neuer Lauf schreibt die Datei neu.`,
    '',
    "import type { DemoRecording } from './hollmann-aufzeichnungen.js';",
    '',
    `export const ${name}: DemoRecording[] = ${JSON.stringify(sorted, null, 2)};`,
    '',
  ].join('\n');
}
