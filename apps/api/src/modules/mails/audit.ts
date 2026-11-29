import { auditedObject } from '@reziproq/db';

/**
 * BL-01 (K2-d.4): Verlauf der Bestätigungslinks: für wen und wie viele Zusagen; ohne Adresse und
 * ohne Token. Nur die eigene Seite sieht ihn.
 */
export const confirmLinkAudit = auditedObject({
  type: 'confirm_link',
  visibility: 'internal',
  fields: ['name', 'object_count'],
});

/** K2-d.6: Über Reziproq gesendete Mail (Schreiben, Antwort): Verlauf nur der eigenen Seite */
export const sentMailAudit = auditedObject({
  type: 'filed_mail',
  visibility: 'internal',
  fields: ['subject'],
});
