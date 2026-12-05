import { describe, expect, it } from 'vitest';
import { voiceIntentOf } from './voice-channel.js';

// KA-01 Sprache (K7-e): Freigaben nie per Sprache, „Was steht heute an?“ aus Heute, sonst Frag

describe('Absicht einer Sprachanfrage', () => {
  it('Freigaben, Zusagen und Senden gehen nie per Sprache', () => {
    for (const text of [
      'Gib die Wirkung frei.',
      'Freigeben bitte',
      'Bestätige die Zusage',
      'Schick die Antwort an Rheintal',
      'Nimm den Deal an',
    ]) {
      expect(voiceIntentOf(text)).toBe('freigabe');
    }
  });

  it('„Was steht heute an?“ kommt aus Heute, alles andere aus Frag', () => {
    expect(voiceIntentOf('Was steht heute an?')).toBe('heute');
    expect(voiceIntentOf("What's on today?")).toBe('heute');
    expect(voiceIntentOf('Wie hoch ist der Spend mit Rheintal?')).toBe('frag');
  });
});
