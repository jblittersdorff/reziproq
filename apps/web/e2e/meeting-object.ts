import type { Page } from '@playwright/test';
import type { MeetingObject } from '@reziproq/shared';

/**
 * TE-01 (K3-a.2): Kopf eines Termins für GET /api/termine/<id>, wie ein JBP mit Rheintal vor dem
 * Termin; ein Test setzt Titel und Phase.
 */
export async function routeMeetingObject(
  page: Page,
  id: string,
  relationshipId: string,
  extra: Partial<MeetingObject> = {},
) {
  const meeting: MeetingObject = {
    id,
    relationshipId,
    supplier: 'Rheintal Elektronik GmbH (Demo)',
    title: 'JBP mit Rheintal',
    type: 'jbp',
    startsAt: '2099-12-04T09:00:00.000Z',
    durationMinutes: 120,
    location: null,
    online: true,
    participants: 7,
    source: 'outlook_addin',
    status: 'planned',
    phase: 'vorbereiten',
    heldFrom: null,
    heldUntil: null,
    ...extra,
  };
  await page.route(`**/api/termine/${id}`, (route) => route.fulfill({ json: meeting }));
}
