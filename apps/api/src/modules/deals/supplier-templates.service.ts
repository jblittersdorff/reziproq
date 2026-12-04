import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { currentTime, sql } from '@reziproq/db';
import {
  type DraftSupplierTemplate,
  displayNameOf,
  type SaveSupplierTemplate,
  type SupplierTemplateDraft,
  type SupplierTemplates,
  supplierTemplateDraftSchema,
  supplierTemplatesSchema,
  templateFromProposal,
  templateProblems,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import { actorOf } from '../audit/actor.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CustomersService } from '../customers/customers.service.js';

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });

/**
 * LA-01 Vorlagen (K5-e.4, E-K5-5, E-K5-23): Vorlagen des Lieferanten für Vorschläge, je
 * Organisation. Speichern prüft, dass keine Zahlen, Daten, Teilenummern oder Namen der eigenen
 * Kunden darin stehen (T5-LA2); Löschen darf, wer sie angelegt hat, oder ein Admin. Einsetzen und
 * Senden geschehen je Akte einzeln im Vorschlag; einen Versand an mehrere Akten gibt es nicht.
 */
@Injectable()
export class SupplierTemplatesService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(CustomersService) private readonly customers: CustomersService,
  ) {}

  private supplierOrg(auth: AuthContext): string {
    const organization = auth.organization;
    if (!organization || organization.buyer || auth.supportOrganization) throw forbidden();
    return organization.id;
  }

  /** Namen aller eigenen Kunden, voll, als Anzeigename und das erste Wort (z. B. „Hollmann“) */
  private async customerNames(auth: AuthContext): Promise<string[]> {
    const names = new Set<string>();
    for (const customer of await this.customers.customersOf(auth)) {
      const display = displayNameOf(customer.name).name;
      for (const name of [customer.name, display, display.split(/\s+/u)[0] ?? '']) {
        if (name.trim().length >= 4) names.add(name.trim());
      }
    }
    return [...names];
  }

  list(auth: AuthContext): Promise<SupplierTemplates> {
    const orgId = this.supplierOrg(auth);
    return this.tenant.run(
      { userId: auth.userId, organizationId: orgId },
      async (tx) => {
        const rows = (
          await tx.execute<{
            id: string;
            title: string;
            terms: SupplierTemplates['templates'][number]['terms'];
            reason: string | null;
            created_by_name: string;
            created_at: Date | string;
          }>(sql`
            select id, title, terms, reason, created_by_name, created_at from supplier_template
            where org_id = ${orgId}
            order by created_at desc, id desc`)
        ).rows;
        return supplierTemplatesSchema.parse({
          templates: rows.map((row) => ({
            id: row.id,
            title: row.title,
            terms: row.terms,
            reason: row.reason,
            createdByName: row.created_by_name,
            createdAt: new Date(row.created_at).toISOString(),
          })),
          canEdit: true,
        });
      },
      { readOnly: true },
    );
  }

  /**
   * Vorlage aus dem Vorschlag im Formular vorbereiten, mit den Namen aller eigenen Kunden; der
   * Browser muss sie nicht kennen. Gespeichert wird erst, wenn der Mensch das Entfernte gesehen hat.
   */
  async draft(auth: AuthContext, input: DraftSupplierTemplate): Promise<SupplierTemplateDraft> {
    this.supplierOrg(auth);
    return supplierTemplateDraftSchema.parse(
      templateFromProposal(input, await this.customerNames(auth)),
    );
  }

  async save(auth: AuthContext, input: SaveSupplierTemplate): Promise<SupplierTemplates> {
    const orgId = this.supplierOrg(auth);
    const problems = templateProblems(input, await this.customerNames(auth));
    if (problems.length > 0) {
      throw new BadRequestException({ statusCode: 400, code: 'werte_in_vorlage', problems });
    }
    await this.tenant.run({ userId: auth.userId, organizationId: orgId }, async (tx) => {
      const actor = await actorOf(tx, auth, orgId);
      await tx.execute(sql`
        insert into supplier_template (org_id, title, terms, reason, created_by, created_by_name,
          created_at)
        values (${orgId}, ${input.title}, ${JSON.stringify(input.terms)}::jsonb, ${input.reason},
          ${auth.userId}, ${actor.name}, ${currentTime().toISOString()}::timestamptz)`);
    });
    return this.list(auth);
  }

  async remove(auth: AuthContext, id: string): Promise<SupplierTemplates> {
    const orgId = this.supplierOrg(auth);
    await this.tenant.run({ userId: auth.userId, organizationId: orgId }, async (tx) => {
      const deleted = await tx.execute<{ id: string }>(sql`
        delete from supplier_template
        where id = ${id} and org_id = ${orgId}
          and (created_by = ${auth.userId} or ${auth.orgRole === 'admin'})
        returning id`);
      if (deleted.rows.length === 0) throw notFound();
    });
    return this.list(auth);
  }
}
