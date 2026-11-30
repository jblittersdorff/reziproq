import { unzipSync } from 'fflate';

// KI-18 schlank (K3-d.1, E-K3-23, E-K3-24): Text je Seite (PDF) oder Folie (PPTX). Gelesen wird nur
// Text; Bilder, Makros und eingebettete Dateien bleiben unberührt. Die Datei selbst bleibt unverändert
// in der Ablage. Ohne Textebene (Scan) ist ein PDF „unreadable“; OCR kommt mit KI-18.

export interface DocumentPageText {
  page: number;
  title: string | null;
  text: string;
  /** Ausgeblendete Folie (PPTX show="0"): zählt mit, kommt aber nicht ins Deck */
  hidden: boolean;
  /** Schriften der Folie, die beim Zeigen ersetzt werden (keine Standardschrift) */
  fontsReplaced: string[];
}

export interface DocumentText {
  kind: 'pdf' | 'pptx';
  pages: DocumentPageText[];
}

/** Höchstens so viele Seiten oder Folien je Datei */
export const maxDocumentPages = 500;
/** Text je Seite höchstens (Spalte document_page.text) */
const maxPageText = 20_000;
/** Ausgepackt je Teil einer PPTX höchstens 5 MB, zusammen 50 MB (Schutz vor Zip-Bomben) */
const maxPartBytes = 5 * 1024 * 1024;
const maxUnpackedBytes = 50 * 1024 * 1024;

/**
 * Schriften, die jede Darstellung hat oder gleichwertig zeigt. Andere werden ersetzt, und die Folie
 * sieht anders aus als beim Lieferanten (J-Deck „Schrift ersetzt, prüfen“).
 */
const standardFonts = new Set(
  [
    'Aptos',
    'Aptos Display',
    'Arial',
    'Arial Black',
    'Calibri',
    'Calibri Light',
    'Cambria',
    'Candara',
    'Century Gothic',
    'Consolas',
    'Corbel',
    'Courier New',
    'Franklin Gothic Medium',
    'Garamond',
    'Georgia',
    'Helvetica',
    'Segoe UI',
    'Tahoma',
    'Times New Roman',
    'Trebuchet MS',
    'Verdana',
    'Wingdings',
    'Symbol',
  ].map((font) => font.toLowerCase()),
);

const clean = (text: string) =>
  text
    .replace(/[ \t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxPageText);

const firstLine = (text: string) => {
  const line = text.split('\n').find((entry) => entry.trim() !== '');
  return line ? line.trim().slice(0, 200) : null;
};

/** Art der Datei aus ihren ersten Bytes, nicht aus Namen oder Typ des Browsers */
export function documentKind(bytes: Uint8Array): 'pdf' | 'pptx' | null {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 5));
  if (head === '%PDF-') return 'pdf';
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return 'pptx';
  }
  return null;
}

/** Liest Text je Seite oder Folie; null, wenn die Datei kein PDF und keine Präsentation ist */
export async function documentText(bytes: Uint8Array): Promise<DocumentText | null> {
  const kind = documentKind(bytes);
  if (kind === 'pdf') return { kind, pages: await pdfPages(bytes) };
  if (kind === 'pptx') {
    const pages = pptxPages(bytes);
    return pages ? { kind, pages } : null;
  }
  return null;
}

async function pdfPages(bytes: Uint8Array): Promise<DocumentPageText[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    verbosity: 0,
  }).promise;
  try {
    if (pdf.numPages > maxDocumentPages) throw new DocumentTooLarge();
    const pages: DocumentPageText[] = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        text += item.str;
        if (item.hasEOL) text += '\n';
      }
      const cleaned = clean(text);
      pages.push({
        page: number,
        title: firstLine(cleaned),
        text: cleaned,
        hidden: false,
        fontsReplaced: [],
      });
    }
    return pages;
  } finally {
    await pdf.destroy();
  }
}

/** Zu viele Seiten oder zu groß ausgepackt */
export class DocumentTooLarge extends Error {
  constructor() {
    super('Datei zu groß');
  }
}

const decodeXml = (text: string) =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replace(/&amp;/g, '&');

/** Absätze eines Textkörpers: <a:p> mit <a:t>, Zeilenumbrüche <a:br/> */
function paragraphs(xml: string): string[] {
  const result: string[] = [];
  for (const paragraph of xml.match(/<a:p\b[\s\S]*?<\/a:p>/g) ?? []) {
    const text = (paragraph.match(/<a:t>[\s\S]*?<\/a:t>|<a:br\/>/g) ?? [])
      .map((part) => (part === '<a:br/>' ? '\n' : decodeXml(part.slice(5, -6))))
      .join('');
    if (text.trim() !== '') result.push(text);
  }
  return result;
}

function pptxPages(bytes: Uint8Array): DocumentPageText[] | null {
  let unpacked = 0;
  const files = unzipSync(bytes, {
    filter: (file) => {
      const wanted =
        file.name === 'ppt/presentation.xml' ||
        file.name === 'ppt/_rels/presentation.xml.rels' ||
        /^ppt\/slides\/slide\d+\.xml$/.test(file.name);
      if (!wanted) return false;
      if (file.originalSize > maxPartBytes) throw new DocumentTooLarge();
      unpacked += file.originalSize;
      if (unpacked > maxUnpackedBytes) throw new DocumentTooLarge();
      return true;
    },
  });
  const read = (name: string) => {
    const file = files[name];
    return file ? new TextDecoder().decode(file) : null;
  };
  const presentation = read('ppt/presentation.xml');
  if (!presentation) return null;
  // Reihenfolge der Folien aus der Präsentation (sldIdLst), nicht aus den Dateinamen
  const rels = new Map<string, string>();
  for (const rel of (read('ppt/_rels/presentation.xml.rels') ?? '').match(
    /<Relationship\b[^>]*>/g,
  ) ?? []) {
    const id = rel.match(/\bId="([^"]+)"/)?.[1];
    const target = rel.match(/\bTarget="([^"]+)"/)?.[1];
    if (id && target) rels.set(id, target.replace(/^\/?ppt\//, '').replace(/^\.\//, ''));
  }
  const order = [...presentation.matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)]
    .map((match) => rels.get(match[1] ?? ''))
    .filter((target): target is string => Boolean(target))
    .map((target) => `ppt/${target}`);
  const names =
    order.length > 0
      ? order
      : Object.keys(files)
          .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
          .sort(
            (a, b) =>
              Number(a.match(/(\d+)\.xml$/)?.[1] ?? 0) - Number(b.match(/(\d+)\.xml$/)?.[1] ?? 0),
          );
  if (names.length > maxDocumentPages) throw new DocumentTooLarge();
  return names.map((name, index) => {
    const xml = read(name) ?? '';
    const hidden = /<p:sld\b[^>]*\bshow="(0|false)"/.test(xml);
    let title: string | null = null;
    const body: string[] = [];
    for (const shape of xml.match(/<p:sp\b[\s\S]*?<\/p:sp>/g) ?? []) {
      const text = paragraphs(shape);
      if (text.length === 0) continue;
      if (title === null && /<p:ph\b[^>]*\btype="(title|ctrTitle)"/.test(shape)) {
        title = text.join(' ').trim().slice(0, 200);
      } else {
        body.push(...text);
      }
    }
    const fonts = new Set<string>();
    for (const match of xml.matchAll(/<a:(?:latin|ea|cs)\b[^>]*\btypeface="([^"]+)"/g)) {
      const font = decodeXml(match[1] ?? '').trim();
      // Verweise auf die Schriften des Designs (+mj-lt, +mn-lt) sind keine eigene Schrift
      if (!font || font.startsWith('+')) continue;
      if (!standardFonts.has(font.toLowerCase())) fonts.add(font);
    }
    const text = clean(body.join('\n'));
    return {
      page: index + 1,
      title: title ?? firstLine(text),
      text,
      hidden,
      fontsReplaced: [...fonts].sort(),
    };
  });
}
