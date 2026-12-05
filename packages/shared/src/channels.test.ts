import { describe, expect, it } from 'vitest';
import {
  channelKeys,
  channelPolicyOf,
  channelToolCatalog,
  channelToolDenial,
  counterpartTools,
  defaultChannelPolicy,
} from './channels.js';

// KA-01 (K7-a, E-K7-6): Katalog je Kanal, Standard-Richtlinie und die Prüfung eines Aufrufs

describe('Kanäle', () => {
  it('T7-08: kein Katalog enthält Werkzeuge, die gegenüber binden, oder Mandate', () => {
    const all = channelKeys.flatMap((channel) =>
      channelToolCatalog[channel].map((tool) => tool.key),
    );
    for (const tool of ['deal.send', 'deal.confirm', 'commitment.create_buyer', 'agenda.release']) {
      expect(counterpartTools).toContain(tool);
      expect(all).not.toContain(tool);
    }
    expect(all).not.toContain('mandate.confirm');
    expect(
      channelKeys
        .flatMap((channel) => channelToolCatalog[channel])
        .filter((tool) => tool.bindingScope === 'gegenueber'),
    ).toEqual([]);
  });

  it('ohne eigene Zeile: alle Kanäle an, Freigaben im Chat erlaubt (E-K7-2)', () => {
    expect(channelPolicyOf([], 'chat')).toEqual(defaultChannelPolicy('chat'));
    expect(defaultChannelPolicy('chat').allowedTools).toContain('value.release');
  });

  it('T7-13: aus heißt kein Aufruf; nie gegenüber bindend, nie außerhalb des Katalogs', () => {
    const chat = defaultChannelPolicy('chat');
    expect(channelToolDenial(chat, true, 'value.release')).toBeNull();
    expect(channelToolDenial({ ...chat, enabled: false }, true, 'value.release')).toBe('kanal_aus');
    expect(channelToolDenial(chat, false, 'chat.card')).toBe('kanal_aus_person');
    expect(channelToolDenial({ ...chat, allowedTools: ['chat.card'] }, true, 'value.release')).toBe(
      'werkzeug_nicht_erlaubt',
    );
    expect(channelToolDenial(chat, true, 'deal.send')).toBe('bindet_gegenueber');
    expect(channelToolDenial(chat, true, 'mail.assign')).toBe('werkzeug_nicht_im_kanal');
  });
});
