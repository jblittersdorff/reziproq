import { z } from 'zod';
import { type BindingScope, shareTool, supplierWorkers, workers } from './workers.js';

// KA-01 (K7-a, E-K7-6 ff.): Grundlage der Kanäle. Ein Kanal ist eine Oberfläche, kein eigener
// Agent: Er ruft dieselben Werkzeuge auf wie die Plattform. Je Kanal gibt es einen festen Katalog
// (Tabelle „Werkzeuge“ in KA-01); die Richtlinie einer Organisation wählt daraus. Werkzeuge, die
// gegenüber Lieferanten binden, stehen in keinem Katalog und in keiner Richtlinie (T7-08, T7-KA4).

export const channelKeys = ['mail', 'kalender', 'chat', 'sprache'] as const;
export type ChannelKey = (typeof channelKeys)[number];

export interface ChannelTool {
  key: string;
  bindingScope: BindingScope;
}

const free = (key: string): ChannelTool => ({ key, bindingScope: 'keiner' });
const internal = (key: string): ChannelTool => ({ key, bindingScope: 'intern' });

/**
 * Was ein Kanal aufrufen darf (KA-01 Werkzeuge). Interne Freigaben im Chat laufen mit Anmeldung und
 * Token (E-K7-2). Die Agenda aktualisiert die Freigabe in Reziproq, nie der Kanal.
 */
export const channelToolCatalog: Record<ChannelKey, readonly ChannelTool[]> = {
  mail: [
    free('mail.assign'),
    free('mail.archive'),
    free('mail.check_offer'),
    free('mail.draft_reply'),
  ],
  kalender: [free('calendar.attach_briefing')],
  chat: [free('chat.card'), internal('value.release'), internal('plan.release_internal')],
  sprache: [free('voice.ask'), free('voice.remind'), free('voice.raise')],
};

/** Werkzeuge, die gegenüber der anderen Seite binden (Registry MA-01); die Datenbank kennt dieselben */
export const counterpartTools: readonly string[] = [
  ...new Set(
    [...workers, ...supplierWorkers]
      .flatMap((worker) => worker.tools)
      .concat(shareTool)
      .filter((tool) => tool.bindingScope === 'gegenueber')
      .map((tool) => tool.key),
  ),
].sort();

export const channelPolicySchema = z.object({
  channel: z.enum(channelKeys),
  enabled: z.boolean(),
  allowedTools: z.array(z.string()),
});
export type ChannelPolicy = z.infer<typeof channelPolicySchema>;

/** Ohne eigene Zeile: alle Kanäle an, alle Werkzeuge des Katalogs (KA-01, E-K7-2) */
export function defaultChannelPolicy(channel: ChannelKey): ChannelPolicy {
  return {
    channel,
    enabled: true,
    allowedTools: channelToolCatalog[channel].map((tool) => tool.key),
  };
}

/** Die Richtlinie der Organisation für einen Kanal: gespeicherte Zeile oder Standard */
export function channelPolicyOf(stored: ChannelPolicy[], channel: ChannelKey): ChannelPolicy {
  return stored.find((entry) => entry.channel === channel) ?? defaultChannelPolicy(channel);
}

export const channelDenials = [
  'kanal_aus',
  'kanal_aus_person',
  'werkzeug_nicht_im_kanal',
  'werkzeug_nicht_erlaubt',
  'bindet_gegenueber',
] as const;
export type ChannelDenial = (typeof channelDenials)[number];

/**
 * Darf ein Kanal das Werkzeug aufrufen? Nie, wenn es gegenüber bindet oder nicht im Katalog des
 * Kanals steht; sonst nur, wenn Organisation und Person den Kanal anhaben und die Richtlinie es
 * erlaubt (T7-08, T7-13)
 */
export function channelToolDenial(
  policy: ChannelPolicy,
  personEnabled: boolean,
  tool: string,
): ChannelDenial | null {
  if (counterpartTools.includes(tool)) return 'bindet_gegenueber';
  if (!channelToolCatalog[policy.channel].some((entry) => entry.key === tool)) {
    return 'werkzeug_nicht_im_kanal';
  }
  if (!policy.enabled) return 'kanal_aus';
  if (!personEnabled) return 'kanal_aus_person';
  if (!policy.allowedTools.includes(tool)) return 'werkzeug_nicht_erlaubt';
  return null;
}

/** GET /api/kanaele: Richtlinien der Organisation, eigene Einstellungen, Katalog je Kanal */
export const channelSettingsSchema = z.object({
  channels: z.array(
    z.object({
      channel: z.enum(channelKeys),
      enabled: z.boolean(),
      allowedTools: z.array(z.string()),
      catalog: z.array(
        z.object({ key: z.string(), bindingScope: z.enum(['keiner', 'intern', 'gegenueber']) }),
      ),
      /** Die Person hat den Kanal für sich an */
      mine: z.boolean(),
    }),
  ),
  canManage: z.boolean(),
  /** Personen der Organisation (Zeile „Mail- und Kalender-Add-in · … Nutzer · zentral verteilt“) */
  members: z.number().int().min(0).default(0),
});
export type ChannelSettings = z.infer<typeof channelSettingsSchema>;

/** PUT /api/kanaele/:kanal (Admin): an oder aus, erlaubte Werkzeuge aus dem Katalog */
export const channelPolicyUpdateSchema = z
  .object({ enabled: z.boolean(), allowedTools: z.array(z.string().min(1)).max(20) })
  .strict();
export type ChannelPolicyUpdate = z.infer<typeof channelPolicyUpdateSchema>;

/** PUT /api/kanaele/:kanal/ich: für sich an oder aus; mehr als die Organisation geht nicht */
export const channelMineUpdateSchema = z.object({ enabled: z.boolean() }).strict();
export type ChannelMineUpdate = z.infer<typeof channelMineUpdateSchema>;
