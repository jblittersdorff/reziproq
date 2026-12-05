import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  type ChannelKey,
  type ChannelMineUpdate,
  type ChannelPolicy,
  type ChannelPolicyUpdate,
  type ChannelSettings,
  channelKeys,
  channelPolicyOf,
  channelSettingsSchema,
  channelToolCatalog,
  channelToolDenial,
  counterpartTools,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';

// KA-01 (K7-a, E-K7-6, E-K7-7): Grundlage der Kanäle. Die Richtlinie je Organisation ist die einzige
// Stelle, die festlegt, welche Werkzeuge ein Kanal aufrufen darf; ohne Zeile gilt der Standard aus
// KA-01. Jede Person kann einen Kanal für sich ausschalten, nie mehr erlauben als die Organisation.
// Jeder Aufruf aus einem Kanal geht durch `guard` und steht als `channel_action` fest (T7-08,
// T7-13); was gegenüber Lieferanten bindet, geht nie über einen Kanal (T7-KA4).

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });

export interface ChannelCall {
  channel: ChannelKey;
  tool: string;
  objectType?: string | null;
  objectId?: string | null;
  confirmTokenHash?: string | null;
  result: string;
  agentRunId?: string | null;
}

@Injectable()
export class ChannelsService {
  constructor(@Inject(TenantDatabase) private readonly tenant: TenantDatabase) {}

  private run<T>(auth: AuthContext, work: (tx: TenantTransaction, orgId: string) => Promise<T>) {
    const organization = auth.organization;
    // KA-01 Lieferanten: Benachrichtigungen per Mail, eigene Kanäle richten sie selbst ein (E-K7-5)
    if (!organization?.buyer) throw notFound();
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, (tx) =>
      work(tx, organization.id),
    );
  }

  private async policies(tx: TenantTransaction): Promise<ChannelPolicy[]> {
    return (
      await tx.execute<{ channel: ChannelKey; enabled: boolean; allowed_tools: string[] }>(sql`
        select channel, enabled, allowed_tools from channel_policy`)
    ).rows.map((row) => ({
      channel: row.channel,
      enabled: row.enabled,
      allowedTools: row.allowed_tools,
    }));
  }

  private async mine(tx: TenantTransaction, userId: string) {
    const rows = (
      await tx.execute<{ channel: ChannelKey; enabled: boolean }>(sql`
        select channel, enabled from channel_user_setting where user_id = ${userId}`)
    ).rows;
    return (channel: ChannelKey) => rows.find((row) => row.channel === channel)?.enabled ?? true;
  }

  private async load(auth: AuthContext, tx: TenantTransaction): Promise<ChannelSettings> {
    const stored = await this.policies(tx);
    const mine = await this.mine(tx, auth.userId);
    return channelSettingsSchema.parse({
      channels: channelKeys.map((channel) => ({
        ...channelPolicyOf(stored, channel),
        catalog: channelToolCatalog[channel],
        mine: mine(channel),
      })),
      canManage: can(auth, 'einstellungen.verwalten'),
      members: Number(
        (
          await tx.execute<{ n: number }>(sql`
            select count(*)::int as n from app_user
            where organization_id = ${auth.organization?.id ?? null}`)
        ).rows[0]?.n ?? 0,
      ),
    });
  }

  settings(auth: AuthContext): Promise<ChannelSettings> {
    return this.run(auth, (tx) => this.load(auth, tx));
  }

  /** Admin: Kanal an oder aus und erlaubte Werkzeuge, nur aus dem Katalog, nie gegenüber bindend */
  updatePolicy(
    auth: AuthContext,
    channel: ChannelKey,
    body: ChannelPolicyUpdate,
  ): Promise<ChannelSettings> {
    return this.run(auth, async (tx, orgId) => {
      if (!can(auth, 'einstellungen.verwalten')) throw forbidden();
      if (body.allowedTools.some((tool) => counterpartTools.includes(tool))) {
        throw new BadRequestException({ statusCode: 400, code: 'bindet_gegenueber' });
      }
      const catalog = channelToolCatalog[channel].map((tool) => tool.key);
      if (body.allowedTools.some((tool) => !catalog.includes(tool))) {
        throw new BadRequestException({ statusCode: 400, code: 'werkzeug_nicht_im_kanal' });
      }
      const tools = [...new Set(body.allowedTools)];
      await tx.execute(sql`
        insert into channel_policy (org_id, channel, enabled, allowed_tools, updated_by, updated_at)
        values (${orgId}, ${channel}, ${body.enabled},
          array(select jsonb_array_elements_text(${JSON.stringify(tools)}::jsonb)), ${auth.userId},
          ${currentTime().toISOString()})
        on conflict (org_id, channel) do update set enabled = excluded.enabled,
          allowed_tools = excluded.allowed_tools, updated_by = excluded.updated_by,
          updated_at = excluded.updated_at`);
      return this.load(auth, tx);
    });
  }

  /** Jede Person für sich: Kanal aus oder wieder an (nie mehr als die Organisation erlaubt) */
  updateMine(
    auth: AuthContext,
    channel: ChannelKey,
    body: ChannelMineUpdate,
  ): Promise<ChannelSettings> {
    return this.run(auth, async (tx, orgId) => {
      await tx.execute(sql`
        insert into channel_user_setting (org_id, user_id, channel, enabled, updated_at)
        values (${orgId}, ${auth.userId}, ${channel}, ${body.enabled}, ${currentTime().toISOString()})
        on conflict (org_id, user_id, channel) do update set enabled = excluded.enabled,
          updated_at = excluded.updated_at`);
      return this.load(auth, tx);
    });
  }

  /**
   * Prüfung jedes Aufrufs aus einem Kanal (T7-08, T7-13): Kanal der Organisation und der Person an,
   * Werkzeug im Katalog und erlaubt, nie gegenüber bindend. Sonst kommt nichts an.
   */
  async guard(
    tx: TenantTransaction,
    auth: AuthContext,
    channel: ChannelKey,
    tool: string,
  ): Promise<void> {
    const policy = channelPolicyOf(await this.policies(tx), channel);
    const mine = await this.mine(tx, auth.userId);
    const denial = channelToolDenial(policy, mine(channel), tool);
    if (denial) throw new ForbiddenException({ statusCode: 403, code: denial });
  }

  /** Ob ein Aufruf durchginge, ohne ihn festzuhalten (z. B. ob Karten für Freigaben erscheinen) */
  async allows(
    tx: TenantTransaction,
    auth: AuthContext,
    channel: ChannelKey,
    tool: string,
  ): Promise<boolean> {
    const policy = channelPolicyOf(await this.policies(tx), channel);
    const mine = await this.mine(tx, auth.userId);
    return channelToolDenial(policy, mine(channel), tool) === null;
  }

  /** Aufruf prüfen und festhalten; gibt die ID der Aktion für Erledigt zurück */
  async call(tx: TenantTransaction, auth: AuthContext, call: ChannelCall): Promise<string> {
    await this.guard(tx, auth, call.channel, call.tool);
    const orgId = auth.organization?.id;
    if (!orgId) throw forbidden();
    const [row] = (
      await tx.execute<{ id: string }>(sql`
        insert into channel_action (org_id, channel, user_id, tool, object_type, object_id,
          confirm_token_hash, result, agent_run_id)
        values (${orgId}, ${call.channel}, ${auth.userId}, ${call.tool}, ${call.objectType ?? null},
          ${call.objectId ?? null}, ${call.confirmTokenHash ?? null}, ${call.result},
          ${call.agentRunId ?? null})
        returning id`)
    ).rows;
    if (!row) throw forbidden();
    return row.id;
  }

  /** Verknüpfung eines fremden Objekts (z. B. Termin im Kalender) mit einem Objekt in Reziproq */
  async link(
    tx: TenantTransaction,
    auth: AuthContext,
    link: {
      channel: ChannelKey;
      externalId: string;
      objectType: string;
      objectId: string;
      relationshipId?: string | null;
    },
  ): Promise<void> {
    const orgId = auth.organization?.id;
    if (!orgId) throw forbidden();
    await tx.execute(sql`
      insert into channel_link (org_id, channel, external_id, object_type, object_id,
        relationship_id, created_by)
      values (${orgId}, ${link.channel}, ${link.externalId}, ${link.objectType}, ${link.objectId},
        ${link.relationshipId ?? null}, ${auth.userId})
      on conflict (org_id, channel, external_id, object_type) do update
        set object_id = excluded.object_id, relationship_id = excluded.relationship_id`);
  }

  /** Für Dienste, die einen Kanal bedienen: Aufruf in der Session der Person */
  inSession<T>(auth: AuthContext, work: (tx: TenantTransaction) => Promise<T>): Promise<T> {
    return this.run(auth, (tx) => work(tx));
  }
}
