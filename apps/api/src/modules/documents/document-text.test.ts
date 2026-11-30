import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { rheintalCapacityPlan, samplePdf, samplePptx } from '../../testing/sample-files.js';
import { DocumentTooLarge, documentKind, documentText } from './document-text.js';

// KI-18 schlank (K3-d.1, E-K3-23, E-K3-24): Text je Seite oder Folie mit Fundstelle.
describe('Text aus Unterlagen', () => {
  it('ein PDF mit Textebene ergibt je Seite Titel und Text mit der richtigen Seite', async () => {
    const pdf = samplePdf([
      ['Qualitätsbericht Oktober', 'Rheintal Elektronik'],
      ['Liefertreue', 'Oktober 94 %, bester Monat des Jahres'],
      ['Reklamationen', 'Zwei Reklamationen, beide geschlossen'],
    ]);
    expect(documentKind(pdf)).toBe('pdf');
    const result = await documentText(pdf);
    expect(result?.kind).toBe('pdf');
    expect(result?.pages.map((page) => [page.page, page.title])).toEqual([
      [1, 'Qualitätsbericht Oktober'],
      [2, 'Liefertreue'],
      [3, 'Reklamationen'],
    ]);
    expect(result?.pages[1]?.text).toContain('Oktober 94 %, bester Monat des Jahres');
  });

  it('eine PPTX ergibt je Folie Titel und Text, ausgeblendete Folien und ersetzte Schriften', async () => {
    const result = await documentText(rheintalCapacityPlan());
    expect(result?.kind).toBe('pptx');
    expect(result?.pages).toHaveLength(6);
    expect(result?.pages.filter((page) => !page.hidden)).toHaveLength(5);
    expect(result?.pages[2]).toMatchObject({
      page: 3,
      title: 'Zweite SMT-Linie ab Q3 2027',
      fontsReplaced: ['Rheintal Sans'],
      hidden: false,
    });
    expect(result?.pages[2]?.text).toBe(
      'Investition 2,4 Mio. €\nKapazität plus 40 %\nVorlauf 9 Monate',
    );
    expect(result?.pages[0]?.fontsReplaced).toEqual([]);
    expect(result?.pages[5]).toMatchObject({ hidden: true, title: 'Backup: Annahmen' });
  });

  it('Standardschriften und Schriften des Designs gelten nicht als ersetzt', async () => {
    const result = await documentText(
      samplePptx([{ title: 'Folie', lines: ['Text'], font: 'Calibri' }]),
    );
    expect(result?.pages[0]?.fontsReplaced).toEqual([]);
  });

  it('andere Dateien sind weder PDF noch Präsentation', async () => {
    expect(documentKind(strToU8('Hallo'))).toBeNull();
    expect(await documentText(strToU8('Hallo'))).toBeNull();
    // Ein ZIP ohne Präsentation
    expect(await documentText(zipSync({ 'a.txt': strToU8('x') }))).toBeNull();
  });

  it('ein Teil über 5 MB ausgepackt wird abgelehnt (Zip-Bombe)', async () => {
    const big = zipSync({
      'ppt/presentation.xml': strToU8('<p:presentation/>'),
      'ppt/slides/slide1.xml': new Uint8Array(6 * 1024 * 1024),
    });
    await expect(documentText(big)).rejects.toBeInstanceOf(DocumentTooLarge);
  });
});
