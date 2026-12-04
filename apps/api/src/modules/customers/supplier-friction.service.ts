import { Inject, Injectable } from '@nestjs/common';
import { sql } from '@reziproq/db';
import {
  type SupplierFriction,
  type SupplierFrictionResponse,
  supplierFrictionResponseSchema,
} from '@reziproq/shared';
import type { AuthContext } from '../auth/auth.guard.js';
import { CustomersService } from './customers.service.js';

type FrictionRow = {
  period_from: string;
  period_to: string;
  events: number;
  parts: SupplierFriction['parts'];
  low_cents: string | number;
  high_cents: string | number;
  floor: SupplierFriction['floor'];
  computed_at: Date | string;
};

/**
 * LA-01 KN-48 (K5-e.2, E-K5-21): Reibung eines Kunden aus den eigenen Daten des Lieferanten, nur im
 * Kontext genau dieses Kunden und nur für den Lieferanten (`supplier_friction`, lieferantenprivat).
 * Die jüngste Rechnung gilt. Herleitung und Untergrenze gehen nie in die Mitte (T5-LA3).
 */
@Injectable()
export class SupplierFrictionService {
  constructor(@Inject(CustomersService) private readonly customers: CustomersService) {}

  get(auth: AuthContext, relationshipId: string): Promise<SupplierFrictionResponse> {
    return this.customers.inCustomer(auth, relationshipId, async (tx) => {
      const [row] = (
        await tx.execute<FrictionRow>(sql`
          select period_from::text as period_from, period_to::text as period_to, events, parts,
            low_cents, high_cents, floor, computed_at
          from supplier_friction
          where relationship_id = ${relationshipId}
          order by computed_at desc, id desc
          limit 1`)
      ).rows;
      return supplierFrictionResponseSchema.parse({
        friction: row
          ? {
              periodFrom: row.period_from,
              periodTo: row.period_to,
              events: row.events,
              parts: row.parts,
              lowCents: Number(row.low_cents),
              highCents: Number(row.high_cents),
              floor: row.floor,
              computedAt: new Date(row.computed_at).toISOString(),
            }
          : null,
      });
    });
  }
}
