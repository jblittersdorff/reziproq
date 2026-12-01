import { describe, expect, it } from 'vitest';
import { fingerprint, targets } from './nur-wenn-geaendert.mjs';

// E-K0-37: Gebaut wird nur, wenn sich die Eingaben ändern. Testdateien zählen nicht.

describe('Bau nur bei geänderten Eingaben', () => {
  it('der Fingerabdruck ist stabil und hängt an Inhalt und Umgebung', () => {
    const target = { inputs: ['scripts/pruefbereiche.mjs'], env: ['REZIPROQ_TEST_'] };
    const first = fingerprint(target);
    expect(fingerprint(target)).toBe(first);
    process.env.REZIPROQ_TEST_WERT = 'a';
    try {
      expect(fingerprint(target)).not.toBe(first);
    } finally {
      delete process.env.REZIPROQ_TEST_WERT;
    }
    expect(fingerprint({ ...target, inputs: ['scripts/pruefen.mjs'] })).not.toBe(first);
  });

  it('Testdateien ändern den Fingerabdruck nicht', () => {
    const withTest = {
      inputs: ['scripts/pruefbereiche.mjs', 'scripts/pruefbereiche.test.mjs'],
      env: [],
    };
    expect(fingerprint(withTest)).toBe(
      fingerprint({ inputs: ['scripts/pruefbereiche.mjs'], env: [] }),
    );
  });

  it('API und Web nehmen shared und den Lockfile auf', () => {
    for (const target of Object.values(targets)) {
      expect(target.inputs).toContain('packages/shared/src');
      expect(target.inputs).toContain('pnpm-lock.yaml');
    }
    expect(targets.api.inputs).toContain('packages/db/src');
  });
});
