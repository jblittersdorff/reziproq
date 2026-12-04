import { seedSupplierFriction } from './hollmann-reibung-lieferant.js';
import { customerRating, supplierNote } from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// DM-01 K5 (K5-b.1, E-K5-9): Die Seite Nur für dich von Rheintal Elektronik, nach der Vorlage
// L5-Akte-Privat. Kundenwert je Kunde (Hollmann A-Kunde mit 4,2 Mio. € Umsatz 2026 und 38 % des
// eigenen Umsatzes in Leiterplatten; Halder B-Kunde) und drei Notizen zu Hollmann, darunter
// „Mehr als 1,5 % nur mit Mengenzusage 2028“ (Inventar T5-09). Zu Halder eine eigene Notiz: Sie
// darf in der Akte Hollmann nie erscheinen (T5-15). Die Vorlage datiert die Notizen nach dem JBP
// (30.11. bis 05.12.); der Demo-Tag ist Mo 23.11., deshalb liegen sie davor. Personen synthetisch
// (G-10).

type Person = { id: string; name: string };

export interface SupplierAkteRefs {
  nid: (n: number) => string;
  /** Beziehung Hollmann – Rheintal */
  hollmann: string;
  /** Beziehung Halder – Rheintal */
  halder: string;
  kimKaiser: Person;
  tomWeber: Person;
  leaBrandt: Person;
  miaKuhn: Person;
}

/** Mittags in UTC, in Berlin immer derselbe Tag */
const day = (date: string) => new Date(`${date}T11:00:00.000Z`);

export async function seedSupplierAkte(tx: TenantTransaction, refs: SupplierAkteRefs) {
  const { nid } = refs;
  await tx.insert(customerRating).values([
    {
      id: nid(2700),
      relationshipId: refs.hollmann,
      rating: 'A',
      productLine: 'Leiterplatten',
      year: 2026,
      revenueCents: 420_000_000,
      sharePercent: 38,
      updatedBy: refs.kimKaiser.id,
      updatedByName: refs.kimKaiser.name,
      updatedAt: day('2026-11-02'),
    },
    {
      id: nid(2701),
      relationshipId: refs.halder,
      rating: 'B',
      productLine: 'Leiterplatten',
      year: 2026,
      revenueCents: 90_000_000,
      sharePercent: 8,
      updatedBy: refs.tomWeber.id,
      updatedByName: refs.tomWeber.name,
      updatedAt: day('2026-11-02'),
    },
  ]);
  const note = (n: number, relationshipId: string, author: Person, date: string, text: string) => ({
    id: nid(n),
    relationshipId,
    authorUserId: author.id,
    authorName: author.name,
    text,
    createdAt: day(date),
  });
  await tx
    .insert(supplierNote)
    .values([
      note(
        2702,
        refs.hollmann,
        refs.kimKaiser,
        '2026-11-20',
        'Mehr als 1,5 % nur mit Mengenzusage 2028',
      ),
      note(
        2703,
        refs.hollmann,
        refs.miaKuhn,
        '2026-11-18',
        '6 Wochen ab April nur mit zweiter Schicht auf SMT-Linie 2',
      ),
      note(
        2704,
        refs.hollmann,
        refs.leaBrandt,
        '2026-11-19',
        'Preisgleitklausel nur in beide Richtungen',
      ),
      note(
        2705,
        refs.halder,
        refs.tomWeber,
        '2026-11-12',
        'Rahmenvertrag Halder läuft bis 30.06.2027',
      ),
    ]);
  // K5-e.2 (LA-01 KN-48, E-K5-21): Reibung mit Hollmann aus den eigenen Daten, nur für Rheintal
  await seedSupplierFriction(tx, { nid, hollmann: refs.hollmann });
}
