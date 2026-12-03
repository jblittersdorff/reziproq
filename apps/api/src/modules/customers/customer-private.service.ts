import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  and,
  auditedChange,
  currentTime,
  desc,
  eq,
  schema,
  type TenantTransaction,
} from '@reziproq/db';
import {
  type CreateSupplierNote,
  type CustomerRatingResponse,
  customerRatingResponseSchema,
  type SaveCustomerRating,
  type SupplierNotes,
  supplierNotesSchema,
} from '@reziproq/shared';
import { actorOf } from '../audit/actor.js';
import { customerRatingAudit, supplierNoteAudit } from '../audit/audited-objects.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { CustomersService } from './customers.service.js';

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });

interface Scope {
  tx: TenantTransaction;
  auth: AuthContext;
  orgId: string;
  relationshipId: string;
}

/**
 * LP-01 (K5-b.1, E-K5-9): Nur für dich in der Akte des Lieferanten, Kundenwert und Notizen. Läuft
 * nur im Kontext genau eines Kunden; die Tabellen sind lieferantenprivat, der Käufer sieht weder
 * Zeilen noch Anzahlen. Lesen mit `kunden.sehen`, Schreiben mit `eigene_sicht.bearbeiten` (wie
 * die eigene Sicht aus LIF-03). Löschen darf nur, wer die Notiz geschrieben hat.
 */
@Injectable()
export class CustomerPrivateService {
  constructor(@Inject(CustomersService) private readonly customers: CustomersService) {}

  private scoped<T>(auth: AuthContext, relationshipId: string, work: (scope: Scope) => Promise<T>) {
    return this.customers.inCustomer(auth, relationshipId, (tx) =>
      work({ tx, auth, orgId: auth.organization?.id as string, relationshipId }),
    );
  }

  private async latestRating(scope: Scope) {
    const [row] = await scope.tx
      .select()
      .from(schema.customerRating)
      .where(eq(schema.customerRating.relationshipId, scope.relationshipId))
      .orderBy(desc(schema.customerRating.updatedAt), desc(schema.customerRating.id))
      .limit(1);
    return row ?? null;
  }

  private async readRating(scope: Scope): Promise<CustomerRatingResponse> {
    const row = await this.latestRating(scope);
    return customerRatingResponseSchema.parse({
      rating: row
        ? {
            rating: row.rating,
            productLine: row.productLine,
            year: row.year,
            revenue:
              row.revenueCents === null
                ? null
                : { amountCents: row.revenueCents, currency: row.currency },
            sharePercent: row.sharePercent,
            updatedAt: row.updatedAt.toISOString(),
            updatedByName: row.updatedByName,
          }
        : null,
      canEdit: can(scope.auth, 'eigene_sicht.bearbeiten'),
    });
  }

  rating(auth: AuthContext, relationshipId: string): Promise<CustomerRatingResponse> {
    return this.scoped(auth, relationshipId, (scope) => this.readRating(scope));
  }

  /** Kundenwert setzen; die jüngste Zeile wird geändert, ohne Zeile entsteht eine. */
  saveRating(
    auth: AuthContext,
    relationshipId: string,
    input: SaveCustomerRating,
  ): Promise<CustomerRatingResponse> {
    return this.scoped(auth, relationshipId, async (scope) => {
      if (!can(auth, 'eigene_sicht.bearbeiten')) throw forbidden();
      const { tx } = scope;
      const before = await this.latestRating(scope);
      const actor = await actorOf(tx, auth, scope.orgId);
      const values = {
        rating: input.rating,
        productLine: input.productLine,
        year: input.year,
        revenueCents: input.revenue?.amountCents ?? null,
        currency: input.revenue?.currency ?? 'EUR',
        sharePercent: input.sharePercent,
        updatedBy: auth.userId,
        updatedByName: actor.name,
        updatedAt: currentTime(),
      };
      const fields = (row: typeof values | NonNullable<typeof before>) => ({
        rating: row.rating,
        product_line: row.productLine,
        year: row.year,
        revenue_cents: row.revenueCents,
        share_percent: row.sharePercent,
      });
      await auditedChange(tx, actor, customerRatingAudit, async () => {
        if (before) {
          await tx
            .update(schema.customerRating)
            .set(values)
            .where(eq(schema.customerRating.id, before.id));
        } else {
          await tx.insert(schema.customerRating).values({ relationshipId, ...values });
        }
        return {
          objectId: relationshipId,
          relationshipId,
          action: before ? ('updated' as const) : ('created' as const),
          before: before ? fields(before) : null,
          after: fields(values),
          result: undefined,
        };
      });
      return this.readRating(scope);
    });
  }

  private async readNotes(scope: Scope): Promise<SupplierNotes> {
    const rows = await scope.tx
      .select()
      .from(schema.supplierNote)
      .where(eq(schema.supplierNote.relationshipId, scope.relationshipId))
      .orderBy(desc(schema.supplierNote.createdAt), desc(schema.supplierNote.id));
    return supplierNotesSchema.parse({
      notes: rows.map((row) => ({
        id: row.id,
        text: row.text,
        context: row.context,
        authorName: row.authorName,
        createdAt: row.createdAt.toISOString(),
        own: row.authorUserId === scope.auth.userId,
      })),
      canEdit: can(scope.auth, 'eigene_sicht.bearbeiten'),
    });
  }

  notes(auth: AuthContext, relationshipId: string): Promise<SupplierNotes> {
    return this.scoped(auth, relationshipId, (scope) => this.readNotes(scope));
  }

  createNote(
    auth: AuthContext,
    relationshipId: string,
    input: CreateSupplierNote,
  ): Promise<SupplierNotes> {
    return this.scoped(auth, relationshipId, async (scope) => {
      if (!can(auth, 'eigene_sicht.bearbeiten')) throw forbidden();
      const { tx } = scope;
      const actor = await actorOf(tx, auth, scope.orgId);
      await auditedChange(tx, actor, supplierNoteAudit, async () => {
        const [row] = await tx
          .insert(schema.supplierNote)
          .values({
            relationshipId,
            authorUserId: auth.userId,
            authorName: actor.name,
            text: input.text,
            context: input.context,
            createdAt: currentTime(),
          })
          .returning({ id: schema.supplierNote.id });
        if (!row) throw new Error('Notiz nicht angelegt');
        return {
          objectId: row.id,
          relationshipId,
          action: 'created' as const,
          before: null,
          after: { text: input.text, context: input.context },
          result: undefined,
        };
      });
      return this.readNotes(scope);
    });
  }

  /** Eine eigene Notiz löschen; fremde Notizen gibt es für diesen Aufruf nicht (404). */
  deleteNote(auth: AuthContext, relationshipId: string, noteId: string): Promise<SupplierNotes> {
    return this.scoped(auth, relationshipId, async (scope) => {
      if (!can(auth, 'eigene_sicht.bearbeiten')) throw forbidden();
      const { tx } = scope;
      const own = and(
        eq(schema.supplierNote.id, noteId),
        eq(schema.supplierNote.relationshipId, relationshipId),
        eq(schema.supplierNote.authorUserId, auth.userId),
      );
      const [before] = await tx.select().from(schema.supplierNote).where(own);
      if (!before) throw notFound();
      const actor = await actorOf(tx, auth, scope.orgId);
      await auditedChange(tx, actor, supplierNoteAudit, async () => {
        await tx.delete(schema.supplierNote).where(own);
        return {
          objectId: noteId,
          relationshipId,
          // Der Verlauf kennt kein Löschen; wie bei den Zielen aus LIF-03 heißt es „ended“
          action: 'ended' as const,
          before: { text: before.text, context: before.context },
          after: { text: null, context: null },
          result: undefined,
        };
      });
      return this.readNotes(scope);
    });
  }
}
