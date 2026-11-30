import { strToU8, zipSync } from 'fflate';

// K3-d (KI-18 schlank): kleine, feste Dateien für Tests, den E2E-Test und die Demo. Ein PDF mit
// Textebene (Helvetica, je Seite Zeilen) und eine PPTX mit Titeln, Text, ausgeblendeten Folien und
// eigenen Schriften. Beide sind bewusst minimal, aber gültig genug für pdfjs und PowerPoint-Leser.

/** Text für PDF-Literale: Klammern und Backslash maskiert, nur Latin-1 (WinAnsi) */
const pdfLiteral = (text: string) =>
  text.replace(/[\\()]/g, (char) => `\\${char}`).replace(/[^\x20-\xff]/g, '?');

/** PDF mit Textebene, je Eintrag eine Seite mit Zeilen (erste Zeile groß als Titel) */
export function samplePdf(pages: string[][]): Uint8Array {
  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };
  const catalog = add('');
  const tree = add('');
  const font = add(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  );
  const kids: number[] = [];
  for (const lines of pages) {
    const stream = lines
      .map(
        (line, index) =>
          `BT /F1 ${index === 0 ? 20 : 12} Tf 56 ${780 - index * 28} Td (${pdfLiteral(line)}) Tj ET`,
      )
      .join('\n');
    const content = add(
      `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
    );
    kids.push(
      add(
        `<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`,
      ),
    );
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${tree} 0 R >>`;
  objects[tree - 1] =
    `<< /Type /Pages /Kids [${kids.map((kid) => `${kid} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, 'latin1'));
}

export interface SampleSlide {
  title: string;
  lines: string[];
  hidden?: boolean;
  /** Schrift der Textzeilen; ohne Angabe die des Designs */
  font?: string;
}

const xmlText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const ns =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

function slideXml(slide: SampleSlide): string {
  const run = (text: string) =>
    `<a:r><a:rPr lang="de-DE">${slide.font ? `<a:latin typeface="${xmlText(slide.font)}"/>` : ''}</a:rPr><a:t>${xmlText(text)}</a:t></a:r>`;
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    `<p:sld ${ns}${slide.hidden ? ' show="0"' : ''}><p:cSld><p:spTree>`,
    '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>',
    '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Titel"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/>',
    `<p:txBody><a:bodyPr/><a:p><a:r><a:rPr lang="de-DE"/><a:t>${xmlText(slide.title)}</a:t></a:r></a:p></p:txBody></p:sp>`,
    '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Text"/><p:cNvSpPr/><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr/>',
    `<p:txBody><a:bodyPr/>${slide.lines.map((line) => `<a:p>${run(line)}</a:p>`).join('')}</p:txBody></p:sp>`,
    '</p:spTree></p:cSld></p:sld>',
  ].join('');
}

/** PPTX mit den Folien in dieser Reihenfolge */
export function samplePptx(slides: SampleSlide[]): Uint8Array {
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
        '<Default Extension="xml" ContentType="application/xml"/>',
        '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>',
        ...slides.map(
          (_, index) =>
            `<Override PartName="/ppt/slides/slide${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
        ),
        '</Types>',
      ].join(''),
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>',
    ),
    'ppt/presentation.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation ${ns}><p:sldIdLst>${slides
        .map((_, index) => `<p:sldId id="${256 + index}" r:id="rId${index + 1}"/>`)
        .join('')}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
    ),
    'ppt/_rels/presentation.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slides
        .map(
          (_, index) =>
            `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${index + 1}.xml"/>`,
        )
        .join('')}</Relationships>`,
    ),
  };
  slides.forEach((slide, index) => {
    files[`ppt/slides/slide${index + 1}.xml`] = strToU8(slideXml(slide));
  });
  return zipSync(files, { level: 6, mtime: new Date('2026-11-18T09:00:00Z') });
}

/**
 * Demo Hollmann (DM-01, Drehbuch K3 Schritt 4): Kapazitätsplan 2028 von Rheintal, 6 Folien, die
 * letzte ausgeblendet („5 von 6 Folien“), Folie 3 in einer Hausschrift, die ersetzt wird.
 */
export function rheintalCapacityPlan(): Uint8Array {
  return samplePptx([
    { title: 'Kapazitätsplan 2028', lines: ['Rheintal Elektronik', 'Stand 18.11.2026'] },
    {
      title: 'Auslastung SMT heute',
      lines: ['Linie 1 und 2 zu 86 % ausgelastet', 'Engpass in KW 10 bis 14'],
    },
    {
      title: 'Zweite SMT-Linie ab Q3 2027',
      lines: ['Investition 2,4 Mio. €', 'Kapazität plus 40 %', 'Vorlauf 9 Monate'],
      font: 'Rheintal Sans',
    },
    {
      title: 'Kapazität 2028 je Baugruppe',
      lines: ['Steuerplatinen 180.000 Stück', 'Sensorboards 95.000 Stück'],
    },
    {
      title: 'Was wir von Hollmann brauchen',
      lines: ['Bedarf 2028 je Baugruppe bis Ende Januar', 'Reservierter Anteil 30 %'],
    },
    { title: 'Backup: Annahmen', lines: ['Nur intern'], hidden: true },
  ]);
}
