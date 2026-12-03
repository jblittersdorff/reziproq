import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { currentTime, schema, sql, type TenantTransaction } from '@reziproq/db';
import {
  type ControllingContact,
  type ControllingSetting,
  controllingContactSchema,
  controllingSettingSchema,
  type FrictionRates,
  frictionRatesSchema,
  type SetFrictionRate,
  type ValueReportSetting,
  valueReportSettingSchema,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import { actorOf } from '../audit/actor.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';

// WK-01 (K4-c.6, E-K4-12, E-K4-19): Empfänger Controlling in den Einstellungen. Er bekommt den Link
// „Wirkung bestätigen“, wenn eine Wirkung an das Controlling geht (Name und Mail, ohne Konto möglich).
// Ändern dürfen nur Admins; sehen darf, wer Wirkung sieht.

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });

@Injectable()
export class ValueSettingsService {
  constructor(@Inject(TenantDatabase) private readonly tenant: TenantDatabase) {}

  private orgOf(auth: AuthContext): string {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'wirkung.sehen')) throw forbidden();
    return organization.id;
  }

  /**
   * WB-01 (K4-f.2, E-K4-32): Empfänger des Wertberichts, eine Person der Organisation mit Mail.
   * Ändern dürfen Admins, wie beim Empfänger Controlling.
   */
  reportRecipient(auth: AuthContext): Promise<ValueReportSetting> {
    const orgId = this.orgOf(auth);
    return this.tenant.run(
      { userId: auth.userId, organizationId: orgId },
      (tx) => this.readReportRecipient(tx, auth, orgId),
      { readOnly: true },
    );
  }

  private async readReportRecipient(
    tx: TenantTransaction,
    auth: AuthContext,
    orgId: string,
  ): Promise<ValueReportSetting> {
    const people = (
      await tx.execute<{ id: string; name: string }>(sql`select id, name from app_user
        where organization_id = ${orgId} and email is not null and id not like 'system:%'
        order by name, id`)
    ).rows;
    const [row] = (
      await tx.execute<{ user_id: string | null }>(sql`select value->>'userId' as user_id
        from org_setting where org_id = ${orgId} and key = 'value_report_recipient'`)
    ).rows;
    const recipient = people.find((person) => person.id === row?.user_id);
    return valueReportSettingSchema.parse({
      recipient: recipient ? { userId: recipient.id, name: recipient.name } : null,
      people: people.map((person) => ({ userId: person.id, name: person.name })),
      canEdit: can(auth, 'einstellungen.verwalten'),
    });
  }

  async setReportRecipient(auth: AuthContext, userId: string | null): Promise<ValueReportSetting> {
    const orgId = this.orgOf(auth);
    if (!can(auth, 'einstellungen.verwalten')) throw forbidden();
    return this.tenant.run({ userId: auth.userId, organizationId: orgId }, async (tx) => {
      if (userId === null) {
        await tx.execute(sql`delete from org_setting
          where org_id = ${orgId} and key = 'value_report_recipient'`);
        return this.readReportRecipient(tx, auth, orgId);
      }
      const [person] = (
        await tx.execute<{ id: string }>(sql`select id from app_user
          where id = ${userId} and organization_id = ${orgId} and email is not null`)
      ).rows;
      if (!person) {
        throw new ForbiddenException({ statusCode: 403, code: 'person_unbekannt' });
      }
      await tx
        .insert(schema.orgSetting)
        .values({ orgId, key: 'value_report_recipient', value: { userId }, updatedBy: auth.userId })
        .onConflictDoUpdate({
          target: [schema.orgSetting.orgId, schema.orgSetting.key],
          set: { value: { userId }, updatedBy: auth.userId, updatedAt: currentTime() },
        });
      return this.readReportRecipient(tx, auth, orgId);
    });
  }

  controlling(auth: AuthContext): Promise<ControllingSetting> {
    const orgId = this.orgOf(auth);
    return this.tenant.run(
      { userId: auth.userId, organizationId: orgId },
      async (tx) => {
        const [row] = (
          await tx.execute<{ value: unknown }>(sql`select value from org_setting
            where org_id = ${orgId} and key = 'controlling_contact'`)
        ).rows;
        // Nur Name und Mail zählen; ältere Stände tragen mehr Angaben
        const value = (row?.value ?? {}) as { name?: unknown; email?: unknown };
        const parsed = controllingContactSchema.safeParse({ name: value.name, email: value.email });
        return controllingSettingSchema.parse({
          contact: parsed.success ? parsed.data : null,
          canEdit: can(auth, 'einstellungen.verwalten'),
        });
      },
      { readOnly: true },
    );
  }

  async setControlling(
    auth: AuthContext,
    contact: ControllingContact | null,
  ): Promise<ControllingSetting> {
    const orgId = this.orgOf(auth);
    if (!can(auth, 'einstellungen.verwalten')) throw forbidden();
    await this.tenant.run({ userId: auth.userId, organizationId: orgId }, async (tx) => {
      if (contact === null) {
        await tx.execute(sql`delete from org_setting
          where org_id = ${orgId} and key = 'controlling_contact'`);
        return;
      }
      await tx
        .insert(schema.orgSetting)
        .values({ orgId, key: 'controlling_contact', value: contact, updatedBy: auth.userId })
        .onConflictDoUpdate({
          target: [schema.orgSetting.orgId, schema.orgSetting.key],
          set: { value: contact, updatedBy: auth.userId, updatedAt: currentTime() },
        });
    });
    return this.controlling(auth);
  }

  /** Lead einer aktiven Warengruppe oder Admin (E-K4-3, wie das Jahresziel nach AW-01) */
  private async canEditRates(tx: TenantTransaction, auth: AuthContext) {
    if (auth.orgRole === 'admin') return true;
    const [row] = (
      await tx.execute<{ lead: boolean }>(sql`select exists (select 1 from material_group
        where lead_user_id = ${auth.userId} and active) as lead`)
    ).rows;
    return row?.lead === true;
  }

  /** K4-d.3a (E-K4-3): Kostensätze der Reibung, je Ereignisart die neueste Version */
  frictionRates(auth: AuthContext): Promise<FrictionRates> {
    const orgId = this.orgOf(auth);
    return this.tenant.run(
      { userId: auth.userId, organizationId: orgId },
      async (tx) => {
        const rows = (
          await tx.execute<{
            kind: FrictionRates['rates'][number]['kind'];
            version: number;
            low_cents: string | number;
            high_cents: string | number;
            source: string;
            changed_by_name: string;
            changed_at: Date | string;
          }>(sql`select distinct on (kind) kind, version, low_cents, high_cents, source,
              changed_by_name, changed_at
            from friction_rate where org_id = ${orgId}
            order by kind, version desc`)
        ).rows;
        const order = ['eilabruf', 'abrufaenderung', 'reklamation', 'wartezeit'];
        return frictionRatesSchema.parse({
          rates: rows
            .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
            .map((row) => ({
              kind: row.kind,
              version: row.version,
              lowCents: Number(row.low_cents),
              highCents: Number(row.high_cents),
              source: row.source,
              changedByName: row.changed_by_name,
              changedAt: new Date(row.changed_at).toISOString(),
            })),
          canEdit: await this.canEditRates(tx, auth),
        });
      },
      { readOnly: true },
    );
  }

  /** Neue Version eines Kostensatzes; Ereignisse behalten die Version, mit der sie gerechnet sind */
  async setFrictionRate(auth: AuthContext, input: SetFrictionRate): Promise<FrictionRates> {
    const orgId = this.orgOf(auth);
    await this.tenant.run({ userId: auth.userId, organizationId: orgId }, async (tx) => {
      if (!(await this.canEditRates(tx, auth))) throw forbidden();
      const actor = await actorOf(tx, auth, orgId);
      await tx.execute(sql`insert into friction_rate (org_id, kind, version, low_cents, high_cents,
          source, changed_by, changed_by_name)
        select ${orgId}, ${input.kind}, coalesce(max(version), 0) + 1, ${input.lowCents},
          ${input.highCents}, ${input.source}, ${auth.userId}, ${actor.name}
        from friction_rate where org_id = ${orgId} and kind = ${input.kind}`);
    });
    return this.frictionRates(auth);
  }
}
