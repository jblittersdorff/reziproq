import { z } from 'zod';

// KI-18 schlank (K3-d.1, E-K3-23): Unterlagen zu einem Termin. Eine Datei (PDF oder PPTX) mit ihrem
// Text je Seite oder Folie; Reziproq ordnet sie einem Agendapunkt zu, ein Mensch kann umhängen.

/** Größte Datei für Unterlagen: 20 MB */
export const maxDocumentBytes = 20 * 1024 * 1024;
export const documentKindValues = ['pdf', 'pptx'] as const;

export const meetingDocumentSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  fileName: z.string(),
  kind: z.enum(documentKindValues),
  /** Seiten oder Folien der Datei, ausgeblendete mitgezählt */
  pages: z.number().int().min(0),
  /** ohne ausgeblendete Folien („5 von 6 Folien“) */
  shownPages: z.number().int().min(0),
  /** ready: Text gelesen; unreadable: kein Text (Scan ohne Textebene) */
  status: z.enum(['ready', 'unreadable']),
  uploadedByName: z.string(),
  uploadedBySide: z.enum(['buyer', 'supplier']),
  uploadedAt: z.iso.datetime({ offset: true }),
  /** Geteilt mit der anderen Seite (Beitrag des Lieferanten) oder nur intern */
  shared: z.boolean(),
  agendaItemId: z.uuid().nullable(),
  agendaPosition: z.number().int().nullable(),
  agendaTitle: z.string().nullable(),
  /** reziproq: vom Code zugeordnet; human: von einer Person */
  assignedBy: z.enum(['reziproq', 'human']).nullable(),
  /** Folien mit ersetzter Schrift („Folie 3 Schrift ersetzt, prüfen“) */
  fontPages: z.array(z.number().int().min(1)),
});
export type MeetingDocument = z.infer<typeof meetingDocumentSchema>;

export const meetingDocumentsSchema = z.object({
  canUpload: z.boolean(),
  documents: z.array(meetingDocumentSchema),
  /** Punkte zum Umhängen, in der Reihenfolge der Agenda */
  agenda: z.array(z.object({ id: z.uuid(), position: z.number().int(), title: z.string() })),
});
export type MeetingDocuments = z.infer<typeof meetingDocumentsSchema>;

/** Umhängen: anderer Punkt oder keiner */
export const assignDocumentSchema = z.object({ agendaItemId: z.uuid().nullable() }).strict();
export type AssignDocument = z.infer<typeof assignDocumentSchema>;
