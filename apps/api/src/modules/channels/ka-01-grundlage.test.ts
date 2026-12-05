import { randomUUID } from 'node:crypto';
import { type Database, schema, sql } from '@reziproq/db';
import { channelSettingsSchema, counterpartTools } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccountStore } from '../../common/database.module.js';
import { startTestApp } from '../../testing/test-app.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { ChannelsService } from './channels.service.js';

// KA-01 (K7-a, E-K7-6, E-K7-7): Grundlage der Kanäle. Richtlinie je Organisation mit Standard aus
// KA-01, Trigger gegen Werkzeuge, die gegenüber binden (T7-KA4), Prüfung jedes Aufrufs (T7-08,
// T7-13), eigene Einstellung je Person; Lieferanten haben keine Kanäle der Plattform.

describe('KA-01 Grundlage der Kanäle', () => {
  const run = randomUUID().slice(0, 8);
  const orgs = { buyer: randomUUID(), supplier: randomUUID() };
  const users = {
    admin: `ka01-adm-${run}`,
    anna: `ka01-anna-${run}`,
    bert: `ka01-bert-${run}`,
    supplier: `ka01-sup-${run}`,
  };
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let channels: ChannelsService;

  async function call(user: string, method: string, path: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject: user })}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }
  async function authOf(userId: string): Promise<AuthContext> {
    const membership = await app.app.get(AccountStore).membershipOf(userId);
    if (!membership) throw new Error(`Person ${userId} fehlt`);
    return {
      userId,
      organization: membership.organization,
      orgRole: membership.orgRole,
      isControlling: membership.isControlling,
      isOperator: false,
      accessToken: '',
      tokenRoles: [],
    };
  }
  const attempt = async (user: string, channel: 'chat' | 'sprache', tool: string) => {
    const auth = await authOf(user);
    try {
      await channels.inSession(auth, (tx) =>
        channels.call(tx, auth, { channel, tool, result: 'probe' }),
      );
      return 'ok';
    } catch (error) {
      return (error as { response?: { code?: string } }).response?.code ?? 'fehler';
    }
  };
  const actions = async () =>
    (
      await db.execute<{ n: number }>(sql`
        select count(*)::int as n from channel_action where org_id = ${orgs.buyer}`)
    ).rows[0]?.n ?? 0;

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    channels = app.app.get(ChannelsService);
    await db.insert(schema.organization).values([
      { id: orgs.buyer, name: `KA01 Kunde ${run}` },
      { id: orgs.supplier, name: `KA01 Lieferant ${run}` },
    ]);
    await db
      .insert(schema.organizationFeature)
      .values({ organizationId: orgs.buyer, feature: 'buyer' });
    await db.insert(schema.appUser).values([
      ...(['admin', 'anna', 'bert'] as const).map((key) => ({
        id: users[key],
        name: key,
        email: `${key}-${run}@kunde.example`,
        organizationId: orgs.buyer,
        orgRole: key === 'admin' ? ('admin' as const) : ('member' as const),
        rolesImportedAt: new Date(),
      })),
      {
        id: users.supplier,
        name: 'Lieferant',
        email: `kam-${run}@lieferant.example`,
        organizationId: orgs.supplier,
        orgRole: 'admin' as const,
        rolesImportedAt: new Date(),
      },
    ]);
  });

  afterAll(async () => {
    await db.execute(sql`delete from channel_action where org_id = ${orgs.buyer}`);
    await db.execute(sql`delete from channel_user_setting where org_id = ${orgs.buyer}`);
    await db.execute(sql`delete from channel_policy where org_id = ${orgs.buyer}`);
    await db.execute(
      sql`delete from app_user where organization_id in (${orgs.buyer}, ${orgs.supplier})`,
    );
    await db.execute(sql`delete from organization_feature where organization_id = ${orgs.buyer}`);
    await db.execute(sql`delete from organization where id in (${orgs.buyer}, ${orgs.supplier})`);
    await app.close();
  });

  it('ohne eigene Zeile: alle vier Kanäle an, Freigaben im Chat erlaubt (E-K7-2); Lieferanten nicht', async () => {
    const settings = channelSettingsSchema.parse((await call(users.anna, 'GET', '/kanaele')).body);
    expect(settings.channels.map((entry) => [entry.channel, entry.enabled, entry.mine])).toEqual([
      ['mail', true, true],
      ['kalender', true, true],
      ['chat', true, true],
      ['sprache', true, true],
    ]);
    expect(settings.channels[2]?.allowedTools).toContain('value.release');
    expect(settings.canManage).toBe(false);
    expect((await call(users.supplier, 'GET', '/kanaele')).status).toBe(404);
  });

  it('T7-KA4: keine Richtlinie mit einem Werkzeug, das gegenüber bindet; die Datenbank weist sie ab', async () => {
    expect(
      (
        await call(users.admin, 'PUT', '/kanaele/chat', {
          enabled: true,
          allowedTools: ['chat.card', 'deal.send'],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(users.admin, 'PUT', '/kanaele/chat', {
          enabled: true,
          allowedTools: ['mandate.confirm'],
        })
      ).status,
    ).toBe(400);
    await expect(
      db.execute(sql`
        insert into channel_policy (org_id, channel, enabled, allowed_tools)
        values (${orgs.buyer}, 'chat', true, array['chat.card', 'deal.confirm'])`),
    ).rejects.toMatchObject({ cause: { code: '23514' } });
    // Die Liste der Datenbank ist die der Registry
    const [row] = (
      await db.execute<{ tools: string[] }>(sql`select app_werkzeuge_gegenueber() as tools`)
    ).rows;
    expect([...(row?.tools ?? [])].sort()).toEqual([...counterpartTools].sort());
    // Mitglieder stellen die Organisation nicht ein
    expect(
      (await call(users.anna, 'PUT', '/kanaele/chat', { enabled: false, allowedTools: [] })).status,
    ).toBe(403);
  });

  it('T7-08 und T7-13: was gegenüber bindet, nie; ist ein Kanal aus, kommt dort nichts an', async () => {
    expect(await attempt(users.anna, 'chat', 'value.release')).toBe('ok');
    expect(await attempt(users.anna, 'chat', 'deal.send')).toBe('bindet_gegenueber');
    expect(await attempt(users.anna, 'chat', 'mail.assign')).toBe('werkzeug_nicht_im_kanal');
    const before = await actions();

    // Die Organisation schaltet den Chat aus
    const off = channelSettingsSchema.parse(
      (
        await call(users.admin, 'PUT', '/kanaele/chat', {
          enabled: false,
          allowedTools: ['chat.card'],
        })
      ).body,
    );
    expect(off.channels.find((entry) => entry.channel === 'chat')).toMatchObject({
      enabled: false,
      allowedTools: ['chat.card'],
    });
    expect(await attempt(users.anna, 'chat', 'chat.card')).toBe('kanal_aus');
    await call(users.admin, 'PUT', '/kanaele/chat', { enabled: true, allowedTools: ['chat.card'] });
    expect(await attempt(users.anna, 'chat', 'value.release')).toBe('werkzeug_nicht_erlaubt');

    // Anna schaltet Sprache für sich aus; Bert nicht
    const mine = channelSettingsSchema.parse(
      (await call(users.anna, 'PUT', '/kanaele/sprache/ich', { enabled: false })).body,
    );
    expect(mine.channels.find((entry) => entry.channel === 'sprache')?.mine).toBe(false);
    expect(await attempt(users.anna, 'sprache', 'voice.ask')).toBe('kanal_aus_person');
    expect(await attempt(users.bert, 'sprache', 'voice.ask')).toBe('ok');
    // Abgelehnte Aufrufe stehen nicht als Aktion fest, erlaubte schon
    expect(await actions()).toBe(before + 1);
  });
});
